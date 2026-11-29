export type AspectRatio = '1:1' | '3:4' | '4:3' | '16:9';

export type ShotCategory =
  | 'scene'
  | 'selling_point'
  | 'dimension'
  | 'detail'
  | 'usage';

export type ShotStatus =
  | 'planned'
  | 'queued'
  | 'generating'
  | 'completed'
  | 'failed';

export type ReferenceRole =
  | 'front'
  | 'side'
  | 'back'
  | 'detail'
  | 'accessory'
  | 'other';

export interface AppSettings {
  baseUrl: string;
  apiKey: string;
  imageModel: string;
  textModel: string;
  textBaseUrl: string;
  textApiKey: string;
  useAiPlanner: boolean;
  maxConcurrency: number;
  outputFormat: 'png' | 'jpeg' | 'webp';
}

export interface DimensionsSpec {
  length: string;
  width: string;
  height: string;
  unit: 'cm' | 'mm' | 'in';
  weight: string;
  extraSpecs: string;
}

export interface ProjectSummary {
  id: string;
  name: string;
  sku: string;
  category: string;
  platform: string;
  language: string;
  brandTone: string;
  targetAudience: string;
  sellingPoints: string[];
  dimensions: DimensionsSpec;
  extraNotes: string;
  createdAt: string;
  updatedAt: string;
  referenceCount: number;
  shotCount: number;
  completedCount: number;
  coverUrl: string | null;
}

export interface ReferenceImage {
  id: string;
  projectId: string;
  filename: string;
  originalName: string;
  mimeType: string;
  url: string;
  role: ReferenceRole;
  sortOrder: number;
  createdAt: string;
}

export interface ShotVersion {
  id: string;
  shotId: string;
  versionNumber: number;
  imageFilename: string;
  imageUrl: string;
  promptUsed: string;
  editInstruction: string;
  hasMask: boolean;
  maskFilename: string | null;
  parentVersionId: string | null;
  createdAt: string;
}

export interface Shot {
  id: string;
  projectId: string;
  title: string;
  category: ShotCategory;
  aspectRatio: AspectRatio;
  copyHeadline: string;
  copySubtext: string;
  prompt: string;
  referenceImageIds: string[];
  status: ShotStatus;
  errorMessage: string | null;
  isFavorite: boolean;
  activeVersionId: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  versions: ShotVersion[];
}

export interface ProjectDetail {
  id: string;
  name: string;
  sku: string;
  category: string;
  platform: string;
  language: string;
  brandTone: string;
  targetAudience: string;
  sellingPoints: string[];
  dimensions: DimensionsSpec;
  extraNotes: string;
  createdAt: string;
  updatedAt: string;
  referenceImages: ReferenceImage[];
  shots: Shot[];
}

export interface PlanCounts {
  scene: number;
  selling_point: number;
  dimension: number;
  detail: number;
  usage: number;
}
