import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import archiver from 'archiver';
import { v4 as uuidv4 } from 'uuid';
import {
  GENERATED_DIR,
  MASKS_DIR,
  UPLOADS_DIR,
  db,
  getProjectById,
  getProjectDetail,
  getSettings,
  getShotById,
  listProjects,
  saveSettings,
  touchProject,
} from '../db.js';
import { testApiConnection } from '../services/chatgpt2api.js';
import { ensureCompatibleImage } from '../services/imageConvert.js';
import { planProjectShots } from '../services/planner.js';
import { generationQueue } from '../services/queue.js';
import type {
  AspectRatio,
  PlanRequestConfig,
  ReferenceRole,
  ShotCategory,
} from '../types.js';

export const apiRouter = express.Router();

const uploadStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `${uuidv4()}${ext.toLowerCase()}`);
  },
});

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 20 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('仅支持上传图片文件 (PNG / JPG / WebP)'));
    }
  },
});

// ======================== Settings ========================

apiRouter.get('/settings', (_req, res) => {
  res.json(getSettings());
});

apiRouter.put('/settings', (req, res) => {
  const updated = saveSettings(req.body || {});
  res.json(updated);
});

apiRouter.post('/settings/test', async (req, res) => {
  const settings = { ...getSettings(), ...(req.body || {}) };
  const result = await testApiConnection(settings);
  res.json(result);
});

// ======================== Projects ========================

apiRouter.get('/projects', (_req, res) => {
  res.json(listProjects());
});

apiRouter.post('/projects', (req, res) => {
  const body = req.body || {};
  const id = uuidv4();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO projects
     (id, name, sku, category, platform, language, brandTone, targetAudience, sellingPointsJson, dimensionsJson, extraNotes, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    String(body.name || '未命名产品项目'),
    String(body.sku || ''),
    String(body.category || ''),
    String(body.platform || 'Amazon'),
    String(body.language || 'en'),
    String(body.brandTone || 'Clean Modern Commercial'),
    String(body.targetAudience || ''),
    JSON.stringify(Array.isArray(body.sellingPoints) ? body.sellingPoints : []),
    JSON.stringify(
      body.dimensions || {
        length: '',
        width: '',
        height: '',
        unit: 'cm',
        weight: '',
        extraSpecs: '',
      }
    ),
    String(body.extraNotes || ''),
    now,
    now
  );

  res.status(201).json(getProjectDetail(id));
});

apiRouter.get('/projects/:id', (req, res) => {
  const detail = getProjectDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '项目不存在' });
    return;
  }
  res.json(detail);
});

apiRouter.put('/projects/:id', (req, res) => {
  const existing = getProjectById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: '项目不存在' });
    return;
  }

  const body = req.body || {};
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE projects
     SET name = ?, sku = ?, category = ?, platform = ?, language = ?,
         brandTone = ?, targetAudience = ?, sellingPointsJson = ?,
         dimensionsJson = ?, extraNotes = ?, updatedAt = ?
     WHERE id = ?`
  ).run(
    body.name !== undefined ? String(body.name) : existing.name,
    body.sku !== undefined ? String(body.sku) : existing.sku,
    body.category !== undefined ? String(body.category) : existing.category,
    body.platform !== undefined ? String(body.platform) : existing.platform,
    body.language !== undefined ? String(body.language) : existing.language,
    body.brandTone !== undefined ? String(body.brandTone) : existing.brandTone,
    body.targetAudience !== undefined
      ? String(body.targetAudience)
      : existing.targetAudience,
    JSON.stringify(
      Array.isArray(body.sellingPoints)
        ? body.sellingPoints
        : existing.sellingPoints
    ),
    JSON.stringify(body.dimensions ? body.dimensions : existing.dimensions),
    body.extraNotes !== undefined ? String(body.extraNotes) : existing.extraNotes,
    now,
    existing.id
  );

  res.json(getProjectDetail(existing.id));
});

apiRouter.delete('/projects/:id', (req, res) => {
  const detail = getProjectDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '项目不存在' });
    return;
  }

  // Clean up local image files
  for (const ref of detail.referenceImages) {
    fs.rmSync(path.join(UPLOADS_DIR, ref.filename), { force: true });
  }
  for (const shot of detail.shots) {
    for (const ver of shot.versions) {
      fs.rmSync(path.join(GENERATED_DIR, ver.imageFilename), { force: true });
      if (ver.maskFilename) {
        fs.rmSync(path.join(MASKS_DIR, ver.maskFilename), { force: true });
      }
    }
  }

  db.prepare('DELETE FROM projects WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// ======================== Reference Images ========================

apiRouter.post(
  '/projects/:id/references',
  upload.array('files', 10),
  async (req, res, next) => {
    try {
      const project = getProjectById(String(req.params.id));
      if (!project) {
        res.status(404).json({ error: '项目不存在' });
        return;
      }

      const files = (req.files as Express.Multer.File[]) || [];
      if (!files.length) {
        res.status(400).json({ error: '请选择至少一张产品白底图' });
        return;
      }

      const maxOrderRow = db
        .prepare(
          'SELECT COALESCE(MAX(sortOrder), -1) as maxOrd FROM reference_images WHERE projectId = ?'
        )
        .get(project.id) as { maxOrd: number };
      let order = Number(maxOrderRow?.maxOrd ?? -1) + 1;
      const now = new Date().toISOString();

      const defaultRoles: ReferenceRole[] = [
        'front',
        'side',
        'back',
        'detail',
        'accessory',
        'other',
      ];

      const insert = db.prepare(
        `INSERT INTO reference_images (id, projectId, filename, originalName, mimeType, role, sortOrder, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const file of files) {
        const originalPath = path.join(UPLOADS_DIR, file.filename);
        const origBuf = fs.readFileSync(originalPath);
        const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
        const compatible = await ensureCompatibleImage(origBuf, originalName, file.mimetype);

        let storedFilename = file.filename;
        if (compatible.buffer !== origBuf) {
          storedFilename = `${uuidv4()}.png`;
          fs.writeFileSync(path.join(UPLOADS_DIR, storedFilename), compatible.buffer);
          fs.rmSync(originalPath, { force: true });
        }

        const role = defaultRoles[Math.min(order, defaultRoles.length - 1)];
        insert.run(
          uuidv4(),
          project.id,
          storedFilename,
          compatible.filename,
          compatible.mimeType,
          role,
          order,
          now
        );
        order += 1;
      }

      touchProject(project.id);
      res.status(201).json(getProjectDetail(project.id));
    } catch (err) {
      next(err);
    }
  }
);

apiRouter.patch('/references/:refId', (req, res) => {
  const row = db
    .prepare('SELECT * FROM reference_images WHERE id = ?')
    .get(req.params.refId) as { id: string; projectId: string } | undefined;
  if (!row) {
    res.status(404).json({ error: '参考图不存在' });
    return;
  }

  if (req.body?.role) {
    db.prepare('UPDATE reference_images SET role = ? WHERE id = ?').run(
      String(req.body.role),
      row.id
    );
  }
  touchProject(row.projectId);
  res.json(getProjectDetail(row.projectId));
});

apiRouter.delete('/references/:refId', (req, res) => {
  const row = db
    .prepare('SELECT * FROM reference_images WHERE id = ?')
    .get(req.params.refId) as
    | { id: string; projectId: string; filename: string }
    | undefined;
  if (!row) {
    res.status(404).json({ error: '参考图不存在' });
    return;
  }

  fs.rmSync(path.join(UPLOADS_DIR, row.filename), { force: true });
  db.prepare('DELETE FROM reference_images WHERE id = ?').run(row.id);
  touchProject(row.projectId);
  res.json(getProjectDetail(row.projectId));
});

// ======================== Planning & Shots ========================

apiRouter.post('/projects/:id/plan', async (req, res) => {
  const detail = getProjectDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '项目不存在' });
    return;
  }

  const body = req.body || {};
  const counts = {
    scene: Math.max(0, Math.min(8, Number(body.counts?.scene ?? 3))),
    selling_point: Math.max(0, Math.min(8, Number(body.counts?.selling_point ?? 2))),
    dimension: Math.max(0, Math.min(4, Number(body.counts?.dimension ?? 1))),
    detail: Math.max(0, Math.min(4, Number(body.counts?.detail ?? 1))),
    usage: Math.max(0, Math.min(4, Number(body.counts?.usage ?? 1))),
  };
  const config: PlanRequestConfig = {
    counts,
    ratioMode: (body.ratioMode || 'mixed') as PlanRequestConfig['ratioMode'],
    diversityMode:
      body.diversityMode === 'brand_unified' ? 'brand_unified' : 'high_contrast',
    replacePlanned: Boolean(body.replacePlanned),
  };

  const settings = getSettings();
  const existingGalleryTitles = detail.shots
    .filter((s) => s.status !== 'planned')
    .map((s) => `${s.category}: ${s.title}`);
  const planned = await planProjectShots(
    detail,
    detail.referenceImages,
    config,
    settings,
    existingGalleryTitles
  );

  if (config.replacePlanned) {
    db.prepare(
      `DELETE FROM shots WHERE projectId = ? AND status = 'planned'`
    ).run(detail.id);
  }

  const maxOrderRow = db
    .prepare(
      'SELECT COALESCE(MAX(sortOrder), -1) as maxOrd FROM shots WHERE projectId = ?'
    )
    .get(detail.id) as { maxOrd: number };
  let order = Number(maxOrderRow?.maxOrd ?? -1) + 1;
  const now = new Date().toISOString();

  const insertShot = db.prepare(
    `INSERT INTO shots
     (id, projectId, title, category, aspectRatio, copyHeadline, copySubtext, prompt, referenceImageIdsJson, status, sortOrder, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'planned', ?, ?, ?)`
  );

  const createdIds: string[] = [];
  for (const draft of planned.drafts) {
    const shotId = uuidv4();
    createdIds.push(shotId);
    insertShot.run(
      shotId,
      detail.id,
      draft.title,
      draft.category,
      draft.aspectRatio,
      draft.copyHeadline,
      draft.copySubtext,
      draft.prompt,
      JSON.stringify(draft.referenceImageIds),
      order,
      now,
      now
    );
    order += 1;
  }

  if (body.autoGenerate) {
    for (const shotId of createdIds) {
      generationQueue.enqueueGenerate(shotId);
    }
  }

  touchProject(detail.id);
  res.status(201).json({
    project: getProjectDetail(detail.id),
    source: planned.source,
    note: planned.note,
    createdIds,
  });
});

apiRouter.post('/projects/:id/shots', (req, res) => {
  const detail = getProjectDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '项目不存在' });
    return;
  }

  const body = req.body || {};
  const maxOrderRow = db
    .prepare(
      'SELECT COALESCE(MAX(sortOrder), -1) as maxOrd FROM shots WHERE projectId = ?'
    )
    .get(detail.id) as { maxOrd: number };
  const order = Number(maxOrderRow?.maxOrd ?? -1) + 1;
  const now = new Date().toISOString();
  const shotId = uuidv4();
  const refIds = Array.isArray(body.referenceImageIds)
    ? body.referenceImageIds
    : detail.referenceImages.map((r) => r.id);

  db.prepare(
    `INSERT INTO shots
     (id, projectId, title, category, aspectRatio, copyHeadline, copySubtext, prompt, referenceImageIdsJson, status, sortOrder, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'planned', ?, ?, ?)`
  ).run(
    shotId,
    detail.id,
    String(body.title || '自定义出图卡片'),
    (body.category as ShotCategory) || 'scene',
    (body.aspectRatio as AspectRatio) || '1:1',
    String(body.copyHeadline || ''),
    String(body.copySubtext || ''),
    String(body.prompt || ''),
    JSON.stringify(refIds),
    order,
    now,
    now
  );

  if (body.autoGenerate) {
    generationQueue.enqueueGenerate(shotId);
  }

  touchProject(detail.id);
  res.status(201).json(getProjectDetail(detail.id));
});

apiRouter.patch('/shots/:shotId', (req, res) => {
  const shot = getShotById(req.params.shotId);
  if (!shot) {
    res.status(404).json({ error: '图位不存在' });
    return;
  }

  const body = req.body || {};
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE shots
     SET title = ?, category = ?, aspectRatio = ?, copyHeadline = ?, copySubtext = ?,
         prompt = ?, referenceImageIdsJson = ?, isFavorite = ?, activeVersionId = ?, updatedAt = ?
     WHERE id = ?`
  ).run(
    body.title !== undefined ? String(body.title) : shot.title,
    body.category !== undefined ? String(body.category) : shot.category,
    body.aspectRatio !== undefined ? String(body.aspectRatio) : shot.aspectRatio,
    body.copyHeadline !== undefined ? String(body.copyHeadline) : shot.copyHeadline,
    body.copySubtext !== undefined ? String(body.copySubtext) : shot.copySubtext,
    body.prompt !== undefined ? String(body.prompt) : shot.prompt,
    JSON.stringify(
      Array.isArray(body.referenceImageIds)
        ? body.referenceImageIds
        : shot.referenceImageIds
    ),
    body.isFavorite !== undefined ? (body.isFavorite ? 1 : 0) : shot.isFavorite ? 1 : 0,
    body.activeVersionId !== undefined
      ? body.activeVersionId
      : shot.activeVersionId,
    now,
    shot.id
  );

  touchProject(shot.projectId);
  res.json(getShotById(shot.id));
});

apiRouter.delete('/projects/:id/shots', (req, res) => {
  const detail = getProjectDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '项目不存在' });
    return;
  }

  for (const shot of detail.shots) {
    for (const ver of shot.versions) {
      fs.rmSync(path.join(GENERATED_DIR, ver.imageFilename), { force: true });
      if (ver.maskFilename) {
        fs.rmSync(path.join(MASKS_DIR, ver.maskFilename), { force: true });
      }
    }
  }

  db.prepare('DELETE FROM shots WHERE projectId = ?').run(detail.id);
  touchProject(detail.id);
  res.json(getProjectDetail(detail.id));
});

apiRouter.delete('/shots/:shotId', (req, res) => {
  const shot = getShotById(req.params.shotId);
  if (!shot) {
    res.status(404).json({ error: '图位不存在' });
    return;
  }

  for (const ver of shot.versions) {
    fs.rmSync(path.join(GENERATED_DIR, ver.imageFilename), { force: true });
    if (ver.maskFilename) {
      fs.rmSync(path.join(MASKS_DIR, ver.maskFilename), { force: true });
    }
  }

  db.prepare('DELETE FROM shots WHERE id = ?').run(shot.id);
  touchProject(shot.projectId);
  res.json({ ok: true });
});

// ======================== Generation, Regenerate & Local Edit ========================

apiRouter.post('/projects/:id/generate', (req, res) => {
  const detail = getProjectDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '项目不存在' });
    return;
  }

  const requestedIds: string[] | undefined = Array.isArray(req.body?.shotIds)
    ? req.body.shotIds
    : undefined;

  const targets = requestedIds
    ? detail.shots.filter((s) => requestedIds.includes(s.id))
    : detail.shots.filter((s) => s.status === 'planned' || s.status === 'failed');

  for (const shot of targets) {
    generationQueue.enqueueGenerate(shot.id);
  }

  res.json({
    enqueuedCount: targets.length,
    project: getProjectDetail(detail.id),
  });
});

apiRouter.post('/shots/:shotId/regenerate', (req, res) => {
  const shot = getShotById(req.params.shotId);
  if (!shot) {
    res.status(404).json({ error: '图位不存在' });
    return;
  }

  const promptOverride =
    typeof req.body?.prompt === 'string' && req.body.prompt.trim()
      ? req.body.prompt.trim()
      : undefined;

  if (req.body?.aspectRatio) {
    db.prepare('UPDATE shots SET aspectRatio = ? WHERE id = ?').run(
      String(req.body.aspectRatio),
      shot.id
    );
  }

  generationQueue.enqueueGenerate(shot.id, promptOverride);
  res.json(getShotById(shot.id));
});

apiRouter.post('/shots/:shotId/edit', (req, res) => {
  const shot = getShotById(req.params.shotId);
  if (!shot) {
    res.status(404).json({ error: '图位不存在' });
    return;
  }

  const suggestion = String(req.body?.suggestion || '').trim();
  if (!suggestion) {
    res.status(400).json({ error: '请输入局部修改建议' });
    return;
  }

  const baseVersionId =
    String(req.body?.baseVersionId || '') ||
    shot.activeVersionId ||
    shot.versions[shot.versions.length - 1]?.id;

  if (!baseVersionId) {
    res.status(400).json({ error: '当前图位还没有已生成的版本，请先生成图片' });
    return;
  }

  let maskBuffer: Buffer | null = null;
  if (typeof req.body?.maskDataUrl === 'string' && req.body.maskDataUrl.startsWith('data:image/')) {
    const base64Part = req.body.maskDataUrl.split(',')[1];
    if (base64Part) {
      maskBuffer = Buffer.from(base64Part, 'base64');
    }
  }

  generationQueue.enqueueEdit({
    shotId: shot.id,
    baseVersionId,
    suggestion,
    maskBuffer,
    maskRegionHint:
      typeof req.body?.maskRegionHint === 'string'
        ? req.body.maskRegionHint.trim()
        : undefined,
    keepProductReference: req.body?.keepProductReference !== false,
  });

  res.json(getShotById(shot.id));
});

// ======================== Batch Export ZIP ========================

apiRouter.get('/projects/:id/export', (req, res) => {
  const detail = getProjectDetail(req.params.id);
  if (!detail) {
    res.status(404).json({ error: '项目不存在' });
    return;
  }

  const onlyFavorites = req.query.onlyFavorites === 'true';
  const idsParam = typeof req.query.shotIds === 'string' ? req.query.shotIds : '';
  const selectedIds = idsParam ? new Set(idsParam.split(',').filter(Boolean)) : null;

  const exportable = detail.shots
    .filter((s) => {
      if (selectedIds && !selectedIds.has(s.id)) return false;
      if (onlyFavorites && !s.isFavorite) return false;
      return s.versions.length > 0;
    })
    .map((s) => {
      const ver =
        s.versions.find((v) => v.id === s.activeVersionId) ||
        s.versions[s.versions.length - 1];
      return { shot: s, ver };
    })
    .filter((item) => Boolean(item.ver));

  if (!exportable.length) {
    res.status(400).json({ error: '没有可导出的已生成图片' });
    return;
  }

  const safeProjectName = (detail.sku || detail.name || 'listing-images')
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    .slice(0, 40);

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(`${safeProjectName}_images.zip`)}`
  );

  const archive = archiver('zip', { zlib: { level: 6 } });
  archive.on('error', (err) => {
    console.error('ZIP archive error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: '打包导出失败' });
    }
  });

  archive.pipe(res);

  exportable.forEach(({ shot, ver }, idx) => {
    const filePath = path.join(GENERATED_DIR, ver.imageFilename);
    if (!fs.existsSync(filePath)) return;
    const ext = path.extname(ver.imageFilename) || '.png';
    const safeTitle = shot.title
      .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
      .slice(0, 32);
    const entryName = `${String(idx + 1).padStart(2, '0')}_${shot.category}_${safeTitle}_v${ver.versionNumber}${ext}`;
    archive.file(filePath, { name: entryName });
  });

  void archive.finalize();
});
