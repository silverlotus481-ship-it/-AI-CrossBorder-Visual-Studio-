import type {
  AppSettings,
  AspectRatio,
  PlanCounts,
  ProjectDetail,
  ProjectSummary,
  ReferenceRole,
  Shot,
  ShotCategory,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `请求失败 (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) msg = data.error;
    } catch {
      const txt = await res.text();
      if (txt) msg = txt.slice(0, 200);
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  // Settings
  getSettings: () => request<AppSettings>('/api/settings'),
  saveSettings: (payload: Partial<AppSettings>) =>
    request<AppSettings>('/api/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  testSettings: (payload: Partial<AppSettings>) =>
    request<{
      ok: boolean;
      latencyMs: number;
      models: string[];
      imageModels: string[];
      textModels: string[];
      message: string;
    }>('/api/settings/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  // Projects
  listProjects: () => request<ProjectSummary[]>('/api/projects'),
  createProject: (payload: Partial<ProjectDetail>) =>
    request<ProjectDetail>('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  getProject: (id: string) => request<ProjectDetail>(`/api/projects/${id}`),
  updateProject: (id: string, payload: Partial<ProjectDetail>) =>
    request<ProjectDetail>(`/api/projects/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: string) =>
    request<{ ok: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),

  // References
  uploadReferences: (projectId: string, files: File[]) => {
    const form = new FormData();
    for (const file of files) {
      form.append('files', file);
    }
    return request<ProjectDetail>(`/api/projects/${projectId}/references`, {
      method: 'POST',
      body: form,
    });
  },
  updateReferenceRole: (refId: string, role: ReferenceRole) =>
    request<ProjectDetail>(`/api/references/${refId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    }),
  deleteReference: (refId: string) =>
    request<ProjectDetail>(`/api/references/${refId}`, { method: 'DELETE' }),

  // Planning & Shots
  planShots: (
    projectId: string,
    payload: {
      counts: PlanCounts;
      ratioMode: 'mixed' | AspectRatio;
      diversityMode?: 'high_contrast' | 'brand_unified';
      replacePlanned?: boolean;
      autoGenerate?: boolean;
    }
  ) =>
    request<{
      project: ProjectDetail;
      source: 'ai' | 'template';
      note?: string;
      createdIds: string[];
    }>(`/api/projects/${projectId}/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  createCustomShot: (
    projectId: string,
    payload: {
      title: string;
      category: ShotCategory;
      aspectRatio: AspectRatio;
      copyHeadline?: string;
      copySubtext?: string;
      prompt: string;
      referenceImageIds?: string[];
      autoGenerate?: boolean;
    }
  ) =>
    request<ProjectDetail>(`/api/projects/${projectId}/shots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  updateShot: (shotId: string, payload: Partial<Shot>) =>
    request<Shot>(`/api/shots/${shotId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteShot: (shotId: string) =>
    request<{ ok: boolean }>(`/api/shots/${shotId}`, { method: 'DELETE' }),

  clearProjectShots: (projectId: string) =>
    request<ProjectDetail>(`/api/projects/${projectId}/shots`, {
      method: 'DELETE',
    }),

  // Generation & Local Editing
  generateBatch: (projectId: string, shotIds?: string[]) =>
    request<{ enqueuedCount: number; project: ProjectDetail }>(
      `/api/projects/${projectId}/generate`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(shotIds ? { shotIds } : {}),
      }
    ),

  regenerateShot: (
    shotId: string,
    payload?: { prompt?: string; aspectRatio?: AspectRatio }
  ) =>
    request<Shot>(`/api/shots/${shotId}/regenerate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}),
    }),

  editShot: (
    shotId: string,
    payload: {
      suggestion: string;
      baseVersionId?: string;
      maskDataUrl?: string | null;
      maskRegionHint?: string;
      keepProductReference?: boolean;
    }
  ) =>
    request<Shot>(`/api/shots/${shotId}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getExportUrl: (
    projectId: string,
    opts?: { onlyFavorites?: boolean; shotIds?: string[] }
  ) => {
    const params = new URLSearchParams();
    if (opts?.onlyFavorites) params.set('onlyFavorites', 'true');
    if (opts?.shotIds?.length) params.set('shotIds', opts.shotIds.join(','));
    const qs = params.toString();
    return `/api/projects/${projectId}/export${qs ? `?${qs}` : ''}`;
  },
};
