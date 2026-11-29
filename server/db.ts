import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AppSettings,
  DimensionsSpec,
  Project,
  ProjectDetail,
  ReferenceImage,
  Shot,
  ShotVersion,
} from './types.js';

export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
export const GENERATED_DIR = path.join(DATA_DIR, 'generated');
export const MASKS_DIR = path.join(DATA_DIR, 'masks');
const DB_PATH = path.join(DATA_DIR, 'studio.db');

for (const dir of [DATA_DIR, UPLOADS_DIR, GENERATED_DIR, MASKS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sku TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '',
    platform TEXT NOT NULL DEFAULT 'Amazon',
    language TEXT NOT NULL DEFAULT 'en',
    brandTone TEXT NOT NULL DEFAULT 'Clean Modern Commercial',
    targetAudience TEXT NOT NULL DEFAULT '',
    sellingPointsJson TEXT NOT NULL DEFAULT '[]',
    dimensionsJson TEXT NOT NULL DEFAULT '{}',
    extraNotes TEXT NOT NULL DEFAULT '',
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reference_images (
    id TEXT PRIMARY KEY,
    projectId TEXT NOT NULL,
    filename TEXT NOT NULL,
    originalName TEXT NOT NULL,
    mimeType TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'front',
    sortOrder INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    FOREIGN KEY (projectId) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS shots (
    id TEXT PRIMARY KEY,
    projectId TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    aspectRatio TEXT NOT NULL DEFAULT '1:1',
    copyHeadline TEXT NOT NULL DEFAULT '',
    copySubtext TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL,
    referenceImageIdsJson TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'planned',
    errorMessage TEXT,
    isFavorite INTEGER NOT NULL DEFAULT 0,
    activeVersionId TEXT,
    sortOrder INTEGER NOT NULL DEFAULT 0,
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL,
    FOREIGN KEY (projectId) REFERENCES projects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS shot_versions (
    id TEXT PRIMARY KEY,
    shotId TEXT NOT NULL,
    versionNumber INTEGER NOT NULL,
    imageFilename TEXT NOT NULL,
    promptUsed TEXT NOT NULL,
    editInstruction TEXT NOT NULL DEFAULT '',
    hasMask INTEGER NOT NULL DEFAULT 0,
    maskFilename TEXT,
    parentVersionId TEXT,
    createdAt TEXT NOT NULL,
    FOREIGN KEY (shotId) REFERENCES shots(id) ON DELETE CASCADE
  );
`);

// Recover interrupted tasks on restart
db.prepare(
  `UPDATE shots
   SET status = 'failed',
       errorMessage = '服务重启导致任务中断，请点击一键重新生成'
   WHERE status IN ('queued', 'generating')`
).run();

const DEFAULT_SETTINGS: AppSettings = {
  baseUrl: process.env.CHATGPT2API_BASE_URL || 'http://localhost:3000',
  apiKey: process.env.CHATGPT2API_API_KEY || '',
  imageModel: process.env.CHATGPT2API_IMAGE_MODEL || 'gpt-image-2.6',
  textModel: process.env.CHATGPT2API_TEXT_MODEL || 'auto',
  textBaseUrl: '',
  textApiKey: '',
  useAiPlanner: true,
  maxConcurrency: Number(process.env.MAX_CONCURRENCY || 2),
  outputFormat: 'png',
};

const DEFAULT_DIMENSIONS: DimensionsSpec = {
  length: '',
  width: '',
  height: '',
  unit: 'cm',
  weight: '',
  extraSpecs: '',
};

export function getSettings(): AppSettings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{
    key: string;
    value: string;
  }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    baseUrl: map.get('baseUrl') ?? DEFAULT_SETTINGS.baseUrl,
    apiKey: map.get('apiKey') ?? DEFAULT_SETTINGS.apiKey,
    imageModel: map.get('imageModel') ?? DEFAULT_SETTINGS.imageModel,
    textModel: map.get('textModel') ?? DEFAULT_SETTINGS.textModel,
    textBaseUrl: map.get('textBaseUrl') ?? DEFAULT_SETTINGS.textBaseUrl,
    textApiKey: map.get('textApiKey') ?? DEFAULT_SETTINGS.textApiKey,
    useAiPlanner:
      map.has('useAiPlanner')
        ? map.get('useAiPlanner') === 'true'
        : DEFAULT_SETTINGS.useAiPlanner,
    maxConcurrency: Math.max(
      1,
      Math.min(6, Number(map.get('maxConcurrency') ?? DEFAULT_SETTINGS.maxConcurrency) || 2)
    ),
    outputFormat:
      (map.get('outputFormat') as AppSettings['outputFormat']) ||
      DEFAULT_SETTINGS.outputFormat,
  };
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const current = getSettings();
  const merged: AppSettings = {
    ...current,
    ...partial,
    maxConcurrency: Math.max(
      1,
      Math.min(6, Number(partial.maxConcurrency ?? current.maxConcurrency) || 2)
    ),
  };

  const upsert = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );

  for (const [k, v] of Object.entries(merged)) {
    upsert.run(k, String(v));
  }
  return merged;
}

function parseJsonSafe<T>(str: string | null | undefined, fallback: T): T {
  if (!str) return fallback;
  try {
    return JSON.parse(str) as T;
  } catch {
    return fallback;
  }
}

function rowToProject(row: Record<string, unknown>): Project {
  return {
    id: String(row.id),
    name: String(row.name),
    sku: String(row.sku || ''),
    category: String(row.category || ''),
    platform: String(row.platform || 'Amazon'),
    language: String(row.language || 'en'),
    brandTone: String(row.brandTone || 'Clean Modern Commercial'),
    targetAudience: String(row.targetAudience || ''),
    sellingPoints: parseJsonSafe<string[]>(String(row.sellingPointsJson || '[]'), []),
    dimensions: {
      ...DEFAULT_DIMENSIONS,
      ...parseJsonSafe<Partial<DimensionsSpec>>(String(row.dimensionsJson || '{}'), {}),
    },
    extraNotes: String(row.extraNotes || ''),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
  };
}

function rowToReference(row: Record<string, unknown>): ReferenceImage {
  const filename = String(row.filename);
  return {
    id: String(row.id),
    projectId: String(row.projectId),
    filename,
    originalName: String(row.originalName),
    mimeType: String(row.mimeType),
    url: `/storage/uploads/${encodeURIComponent(filename)}`,
    role: String(row.role) as ReferenceImage['role'],
    sortOrder: Number(row.sortOrder || 0),
    createdAt: String(row.createdAt),
  };
}

function rowToVersion(row: Record<string, unknown>): ShotVersion {
  const imageFilename = String(row.imageFilename);
  return {
    id: String(row.id),
    shotId: String(row.shotId),
    versionNumber: Number(row.versionNumber),
    imageFilename,
    imageUrl: `/storage/generated/${encodeURIComponent(imageFilename)}`,
    promptUsed: String(row.promptUsed || ''),
    editInstruction: String(row.editInstruction || ''),
    hasMask: Boolean(row.hasMask),
    maskFilename: row.maskFilename ? String(row.maskFilename) : null,
    parentVersionId: row.parentVersionId ? String(row.parentVersionId) : null,
    createdAt: String(row.createdAt),
  };
}

export function listProjects(): Array<
  Project & {
    referenceCount: number;
    shotCount: number;
    completedCount: number;
    coverUrl: string | null;
  }
> {
  const rows = db
    .prepare('SELECT * FROM projects ORDER BY updatedAt DESC')
    .all() as Array<Record<string, unknown>>;

  return rows.map((row) => {
    const project = rowToProject(row);
    const refStats = db
      .prepare('SELECT COUNT(*) as cnt, filename FROM reference_images WHERE projectId = ? ORDER BY sortOrder ASC LIMIT 1')
      .get(project.id) as { cnt: number; filename?: string } | undefined;
    const shotStats = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as done
         FROM shots WHERE projectId = ?`
      )
      .get(project.id) as { total: number; done: number | null } | undefined;

    return {
      ...project,
      referenceCount: Number(refStats?.cnt || 0),
      shotCount: Number(shotStats?.total || 0),
      completedCount: Number(shotStats?.done || 0),
      coverUrl: refStats?.filename
        ? `/storage/uploads/${encodeURIComponent(refStats.filename)}`
        : null,
    };
  });
}

export function getProjectById(projectId: string): Project | null {
  const row = db
    .prepare('SELECT * FROM projects WHERE id = ?')
    .get(projectId) as Record<string, unknown> | undefined;
  return row ? rowToProject(row) : null;
}

export function getProjectDetail(projectId: string): ProjectDetail | null {
  const project = getProjectById(projectId);
  if (!project) return null;

  const refRows = db
    .prepare('SELECT * FROM reference_images WHERE projectId = ? ORDER BY sortOrder ASC, createdAt ASC')
    .all(projectId) as Array<Record<string, unknown>>;
  const referenceImages = refRows.map(rowToReference);

  const shotRows = db
    .prepare('SELECT * FROM shots WHERE projectId = ? ORDER BY sortOrder ASC, createdAt ASC')
    .all(projectId) as Array<Record<string, unknown>>;

  const versionStmt = db.prepare(
    'SELECT * FROM shot_versions WHERE shotId = ? ORDER BY versionNumber ASC'
  );

  const shots: Shot[] = shotRows.map((row) => {
    const shotId = String(row.id);
    const verRows = versionStmt.all(shotId) as Array<Record<string, unknown>>;
    return {
      id: shotId,
      projectId: String(row.projectId),
      title: String(row.title),
      category: String(row.category) as Shot['category'],
      aspectRatio: String(row.aspectRatio) as Shot['aspectRatio'],
      copyHeadline: String(row.copyHeadline || ''),
      copySubtext: String(row.copySubtext || ''),
      prompt: String(row.prompt || ''),
      referenceImageIds: parseJsonSafe<string[]>(String(row.referenceImageIdsJson || '[]'), []),
      status: String(row.status) as Shot['status'],
      errorMessage: row.errorMessage ? String(row.errorMessage) : null,
      isFavorite: Boolean(row.isFavorite),
      activeVersionId: row.activeVersionId ? String(row.activeVersionId) : null,
      sortOrder: Number(row.sortOrder || 0),
      createdAt: String(row.createdAt),
      updatedAt: String(row.updatedAt),
      versions: verRows.map(rowToVersion),
    };
  });

  return {
    ...project,
    referenceImages,
    shots,
  };
}

export function getShotById(shotId: string): Shot | null {
  const row = db
    .prepare('SELECT * FROM shots WHERE id = ?')
    .get(shotId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const verRows = db
    .prepare('SELECT * FROM shot_versions WHERE shotId = ? ORDER BY versionNumber ASC')
    .all(shotId) as Array<Record<string, unknown>>;

  return {
    id: String(row.id),
    projectId: String(row.projectId),
    title: String(row.title),
    category: String(row.category) as Shot['category'],
    aspectRatio: String(row.aspectRatio) as Shot['aspectRatio'],
    copyHeadline: String(row.copyHeadline || ''),
    copySubtext: String(row.copySubtext || ''),
    prompt: String(row.prompt || ''),
    referenceImageIds: parseJsonSafe<string[]>(String(row.referenceImageIdsJson || '[]'), []),
    status: String(row.status) as Shot['status'],
    errorMessage: row.errorMessage ? String(row.errorMessage) : null,
    isFavorite: Boolean(row.isFavorite),
    activeVersionId: row.activeVersionId ? String(row.activeVersionId) : null,
    sortOrder: Number(row.sortOrder || 0),
    createdAt: String(row.createdAt),
    updatedAt: String(row.updatedAt),
    versions: verRows.map(rowToVersion),
  };
}

export function getReferenceImagesByIds(projectId: string, ids: string[]): ReferenceImage[] {
  const allRows = db
    .prepare('SELECT * FROM reference_images WHERE projectId = ? ORDER BY sortOrder ASC, createdAt ASC')
    .all(projectId) as Array<Record<string, unknown>>;
  const all = allRows.map(rowToReference);
  if (!ids.length) return all;
  const idSet = new Set(ids);
  const filtered = all.filter((r) => idSet.has(r.id));
  return filtered.length ? filtered : all;
}

export function touchProject(projectId: string): void {
  db.prepare('UPDATE projects SET updatedAt = ? WHERE id = ?').run(
    new Date().toISOString(),
    projectId
  );
}
