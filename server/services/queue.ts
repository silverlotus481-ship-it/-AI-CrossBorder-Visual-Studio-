import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import {
  GENERATED_DIR,
  MASKS_DIR,
  UPLOADS_DIR,
  db,
  getProjectById,
  getReferenceImagesByIds,
  getSettings,
  getShotById,
  touchProject,
} from '../db.js';
import {
  generateOrEditImage,
  type ImageInputFile,
} from './chatgpt2api.js';
import { ensureCompatibleImage } from './imageConvert.js';
import { buildLocalEditPrompt } from './planner.js';

interface GenerateJob {
  kind: 'generate';
  shotId: string;
  promptOverride?: string;
}

interface EditJob {
  kind: 'edit';
  shotId: string;
  baseVersionId: string;
  suggestion: string;
  maskBuffer?: Buffer | null;
  maskRegionHint?: string;
  keepProductReference: boolean;
}

type QueueJob = GenerateJob | EditJob;

class GenerationQueue {
  private pending: QueueJob[] = [];
  private activeCount = 0;

  enqueueGenerate(shotId: string, promptOverride?: string): void {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE shots SET status = 'queued', errorMessage = NULL, updatedAt = ? WHERE id = ?`
    ).run(now, shotId);

    this.pending.push({ kind: 'generate', shotId, promptOverride });
    this.drain();
  }

  enqueueEdit(job: Omit<EditJob, 'kind'>): void {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE shots SET status = 'queued', errorMessage = NULL, updatedAt = ? WHERE id = ?`
    ).run(now, job.shotId);

    this.pending.push({ kind: 'edit', ...job });
    this.drain();
  }

  private drain(): void {
    const settings = getSettings();
    const limit = Math.max(1, settings.maxConcurrency || 2);

    while (this.activeCount < limit && this.pending.length > 0) {
      const job = this.pending.shift()!;
      this.activeCount += 1;
      void this.runJob(job).finally(() => {
        this.activeCount -= 1;
        this.drain();
      });
    }
  }

  private async runJob(job: QueueJob): Promise<void> {
    const shot = getShotById(job.shotId);
    if (!shot) return;

    const project = getProjectById(shot.projectId);
    if (!project) return;

    const settings = getSettings();
    db.prepare(
      `UPDATE shots SET status = 'generating', errorMessage = NULL, updatedAt = ? WHERE id = ?`
    ).run(new Date().toISOString(), shot.id);

    try {
      let referenceFiles: ImageInputFile[] = [];
      let promptUsed = '';
      let editInstruction = '';
      let hasMask = false;
      let maskFilename: string | null = null;
      let parentVersionId: string | null = null;
      let maskInput: ImageInputFile | null = null;

      if (job.kind === 'generate') {
        promptUsed = (job.promptOverride ?? shot.prompt).trim();
        const refs = getReferenceImagesByIds(project.id, shot.referenceImageIds);
        for (const ref of refs) {
          const fullPath = path.join(UPLOADS_DIR, ref.filename);
          if (!fs.existsSync(fullPath)) continue;
          const compatible = await ensureCompatibleImage(
            fs.readFileSync(fullPath),
            ref.originalName || ref.filename,
            ref.mimeType || 'image/png'
          );
          referenceFiles.push(compatible);
        }
      } else {
        const baseVersion =
          shot.versions.find((v) => v.id === job.baseVersionId) ||
          shot.versions[shot.versions.length - 1];
        if (!baseVersion) {
          throw new Error('找不到可供局部调整的基准图片版本');
        }
        parentVersionId = baseVersion.id;
        editInstruction = job.suggestion.trim();

        const baseImgPath = path.join(GENERATED_DIR, baseVersion.imageFilename);
        if (!fs.existsSync(baseImgPath)) {
          throw new Error('基准图片文件不存在，无法编辑');
        }
        const ext = path.extname(baseVersion.imageFilename).toLowerCase();
        const baseMime =
          ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/png';

        const compatibleBase = await ensureCompatibleImage(
          fs.readFileSync(baseImgPath),
          baseVersion.imageFilename,
          baseMime
        );
        referenceFiles.push(compatibleBase);

        // When no mask is used and user opted to keep product reference, also attach primary white-bg photo
        if (job.keepProductReference && !job.maskBuffer) {
          const refs = getReferenceImagesByIds(project.id, shot.referenceImageIds);
          const primaryRef = refs[0];
          if (primaryRef) {
            const refPath = path.join(UPLOADS_DIR, primaryRef.filename);
            if (fs.existsSync(refPath)) {
              const compatibleRef = await ensureCompatibleImage(
                fs.readFileSync(refPath),
                primaryRef.originalName || primaryRef.filename,
                primaryRef.mimeType || 'image/png'
              );
              referenceFiles.push(compatibleRef);
            }
          }
        }

        if (job.maskBuffer && job.maskBuffer.length > 0) {
          hasMask = true;
          maskFilename = `${uuidv4()}.png`;
          fs.writeFileSync(path.join(MASKS_DIR, maskFilename), job.maskBuffer);
          maskInput = {
            buffer: job.maskBuffer,
            filename: 'mask.png',
            mimeType: 'image/png',
          };
        }

        promptUsed = buildLocalEditPrompt({
          project,
          originalPrompt: shot.prompt,
          suggestion: editInstruction,
          hasMask,
          maskRegionHint: job.maskRegionHint,
          keepProductReference: job.keepProductReference,
        });
      }

      const result = await generateOrEditImage({
        settings,
        prompt: promptUsed,
        aspectRatio: shot.aspectRatio,
        referenceImages: referenceFiles,
        mask: maskInput,
      });

      const imageFilename = `${uuidv4()}.${result.ext}`;
      fs.writeFileSync(path.join(GENERATED_DIR, imageFilename), result.buffer);

      const maxRow = db
        .prepare(
          'SELECT COALESCE(MAX(versionNumber), 0) as maxVer FROM shot_versions WHERE shotId = ?'
        )
        .get(shot.id) as { maxVer: number };
      const nextVersion = Number(maxRow?.maxVer || 0) + 1;
      const versionId = uuidv4();
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO shot_versions
         (id, shotId, versionNumber, imageFilename, promptUsed, editInstruction, hasMask, maskFilename, parentVersionId, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        versionId,
        shot.id,
        nextVersion,
        imageFilename,
        promptUsed,
        editInstruction,
        hasMask ? 1 : 0,
        maskFilename,
        parentVersionId,
        now
      );

      db.prepare(
        `UPDATE shots
         SET status = 'completed',
             errorMessage = NULL,
             activeVersionId = ?,
             prompt = CASE WHEN ? != '' AND ? = 'generate' THEN ? ELSE prompt END,
             updatedAt = ?
         WHERE id = ?`
      ).run(
        versionId,
        job.kind === 'generate' && job.promptOverride ? job.promptOverride : '',
        job.kind,
        job.kind === 'generate' && job.promptOverride ? job.promptOverride : shot.prompt,
        now,
        shot.id
      );

      touchProject(project.id);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[Queue] Shot ${shot.id} failed:`, message);
      db.prepare(
        `UPDATE shots SET status = 'failed', errorMessage = ?, updatedAt = ? WHERE id = ?`
      ).run(message, new Date().toISOString(), shot.id);
    }
  }
}

export const generationQueue = new GenerationQueue();
