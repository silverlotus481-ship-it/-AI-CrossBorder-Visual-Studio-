import { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FolderPlus,
  Layers,
  Settings,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { api } from './api';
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
import { Sidebar } from './components/Sidebar';
import { SettingsModal } from './components/SettingsModal';
import { ProductSetupPanel } from './components/ProductSetupPanel';
import { ShotPlannerBar } from './components/ShotPlannerBar';
import { WaterfallGallery } from './components/WaterfallGallery';
import { LocalEditModal } from './components/LocalEditModal';

interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'success' | 'error';
}

export default function App() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [activeProject, setActiveProject] = useState<ProjectDetail | null>(null);

  const [setupExpanded, setSetupExpanded] = useState(true);
  const [planning, setPlanning] = useState(false);
  const [editingShotId, setEditingShotId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const pushToast = useCallback(
    (text: string, tone: Toast['tone'] = 'info') => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const refreshProjectsList = useCallback(async () => {
    const list = await api.listProjects();
    setProjects(list);
    return list;
  }, []);

  const refreshActiveProject = useCallback(async (id: string) => {
    const detail = await api.getProject(id);
    setActiveProject(detail);
    return detail;
  }, []);

  // Initial load
  useEffect(() => {
    void (async () => {
      try {
        const [s, list] = await Promise.all([
          api.getSettings(),
          api.listProjects(),
        ]);
        setSettings(s);
        setProjects(list);
        if (list.length > 0) {
          setActiveProjectId(list[0].id);
        }
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : '初始化加载失败',
          'error'
        );
      }
    })();
  }, [pushToast]);

  // Load active project details
  useEffect(() => {
    if (!activeProjectId) {
      setActiveProject(null);
      return;
    }
    void refreshActiveProject(activeProjectId).catch((err) => {
      pushToast(err instanceof Error ? err.message : '加载项目失败', 'error');
    });
  }, [activeProjectId, refreshActiveProject, pushToast]);

  // Poll automatically while any shot is queued or generating
  const hasActiveJobs = Boolean(
    activeProject?.shots.some(
      (s) => s.status === 'queued' || s.status === 'generating'
    )
  );

  useEffect(() => {
    if (!activeProjectId || !hasActiveJobs) return;
    const timer = setInterval(() => {
      void Promise.all([
        refreshActiveProject(activeProjectId),
        refreshProjectsList(),
      ]).catch(() => {
        // Ignore transient poll errors
      });
    }, 2500);
    return () => clearInterval(timer);
  }, [activeProjectId, hasActiveJobs, refreshActiveProject, refreshProjectsList]);

  const handleCreateProject = async (prefillSample = false) => {
    try {
      const payload = prefillSample
        ? {
            name: 'Portable Espresso Coffee Maker',
            sku: 'CM-PRO-01',
            category: '小家电 / 户外咖啡机',
            platform: 'Amazon',
            language: 'en',
            brandTone: 'Clean Modern Commercial（现代欧美极简商业风）',
            targetAudience: '欧美户外露营爱好者、自驾旅行者与上班族',
            sellingPoints: [
              '20 Bar High-Pressure Extraction for Rich Crema',
              'USB-C Self-Heating in 3 Minutes, No Hot Water Needed',
              'Compatible with Both Ground Coffee & NS Capsules',
              'IPX6 Washable & Ultra-Compact Travel Size',
            ],
            dimensions: {
              length: '7.5',
              width: '7.5',
              height: '21.5',
              unit: 'cm' as const,
              weight: '620g',
              extraSpecs: '7500mAh Battery / 80ml Water Tank',
            },
            extraNotes: '保持机身哑光黑质感与按钮位置完全不变',
          }
        : {
            name: '新跨境商品项目',
            platform: 'Amazon',
            language: 'en',
          };

      const created = await api.createProject(payload);
      await refreshProjectsList();
      setActiveProjectId(created.id);
      setActiveProject(created);
      setSetupExpanded(true);
      pushToast(
        prefillSample ? '已创建示例商品项目，上传白底图即可体验出图' : '已创建新商品项目',
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '创建项目失败', 'error');
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await api.deleteProject(id);
      const list = await refreshProjectsList();
      if (activeProjectId === id) {
        setActiveProjectId(list[0]?.id || null);
      }
      pushToast('项目已删除', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  const handleSaveProject = async (payload: Partial<ProjectDetail>) => {
    if (!activeProject) return;
    try {
      const updated = await api.updateProject(activeProject.id, payload);
      setActiveProject(updated);
      await refreshProjectsList();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '保存失败', 'error');
    }
  };

  const handleUploadReferences = async (files: File[]) => {
    if (!activeProject) return;
    try {
      const updated = await api.uploadReferences(activeProject.id, files);
      setActiveProject(updated);
      await refreshProjectsList();
      pushToast(`已上传 ${files.length} 张产品白底图`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '上传失败', 'error');
    }
  };

  const handleUpdateReferenceRole = async (refId: string, role: ReferenceRole) => {
    try {
      const updated = await api.updateReferenceRole(refId, role);
      setActiveProject(updated);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '更新视角标签失败', 'error');
    }
  };

  const handleDeleteReference = async (refId: string) => {
    try {
      const updated = await api.deleteReference(refId);
      setActiveProject(updated);
      await refreshProjectsList();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '删除参考图失败', 'error');
    }
  };

  const handlePlanShots = async (opts: {
    counts: PlanCounts;
    ratioMode: 'mixed' | AspectRatio;
    diversityMode: 'high_contrast' | 'brand_unified';
    replacePlanned: boolean;
    autoGenerate: boolean;
  }) => {
    if (!activeProject) return;
    setPlanning(true);
    try {
      const res = await api.planShots(activeProject.id, opts);
      setActiveProject(res.project);
      await refreshProjectsList();
      const plannerLabel = res.source === 'ai' ? 'AI 视觉总监' : '专业电商模板';
      if (opts.autoGenerate) {
        setSetupExpanded(false);
        pushToast(
          `${plannerLabel}已策划并提交 ${res.createdIds.length} 张差异化图片进入生成队列`,
          'success'
        );
      } else {
        pushToast(
          `${plannerLabel}已生成 ${res.createdIds.length} 张差异化出图方案，可微调后批量出图`,
          'success'
        );
      }
      if (res.note) {
        pushToast(res.note, 'info');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '策划方案失败', 'error');
    } finally {
      setPlanning(false);
    }
  };

  const handleAddCustomShot = async (payload: {
    title: string;
    category: ShotCategory;
    aspectRatio: AspectRatio;
    copyHeadline: string;
    prompt: string;
    autoGenerate: boolean;
  }) => {
    if (!activeProject) return;
    try {
      const updated = await api.createCustomShot(activeProject.id, payload);
      setActiveProject(updated);
      await refreshProjectsList();
      pushToast(
        payload.autoGenerate ? '已添加并开始生成自定义图位' : '已添加自定义图位',
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '添加失败', 'error');
    }
  };

  const handleUpdateShot = async (shotId: string, payload: Partial<Shot>) => {
    if (!activeProject) return;
    try {
      const updatedShot = await api.updateShot(shotId, payload);
      setActiveProject((prev) =>
        prev
          ? {
              ...prev,
              shots: prev.shots.map((s) => (s.id === shotId ? updatedShot : s)),
            }
          : prev
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '更新图位失败', 'error');
    }
  };

  const handleDeleteShot = async (shotId: string) => {
    if (!activeProject) return;
    try {
      await api.deleteShot(shotId);
      setActiveProject((prev) =>
        prev
          ? { ...prev, shots: prev.shots.filter((s) => s.id !== shotId) }
          : prev
      );
      if (editingShotId === shotId) setEditingShotId(null);
      await refreshProjectsList();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '删除图位失败', 'error');
    }
  };

  const handleClearAllShots = async () => {
    if (!activeProject) return;
    try {
      const updated = await api.clearProjectShots(activeProject.id);
      setActiveProject(updated);
      setEditingShotId(null);
      setSetupExpanded(true);
      await refreshProjectsList();
      pushToast('已清空本批次图片，可直接重新策划出图', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '清空失败', 'error');
    }
  };

  const handleGenerateBatch = async (shotIds?: string[]) => {
    if (!activeProject) return;
    try {
      const res = await api.generateBatch(activeProject.id, shotIds);
      setActiveProject(res.project);
      setSetupExpanded(false);
      pushToast(`已提交 ${res.enqueuedCount} 张图进入后台生成队列`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '启动生成失败', 'error');
    }
  };

  const handleRegenerateShot = async (shotId: string, prompt?: string) => {
    try {
      const updated = await api.regenerateShot(
        shotId,
        prompt ? { prompt } : undefined
      );
      setActiveProject((prev) =>
        prev
          ? {
              ...prev,
              shots: prev.shots.map((s) => (s.id === shotId ? updated : s)),
            }
          : prev
      );
      pushToast('已提交一键重新生成，保留历史版本方便对比', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '重新生成失败', 'error');
    }
  };

  const handleSubmitLocalEdit = async (
    shotId: string,
    payload: {
      suggestion: string;
      baseVersionId: string;
      maskDataUrl: string | null;
      maskRegionHint?: string;
      keepProductReference: boolean;
    }
  ) => {
    try {
      const updated = await api.editShot(shotId, payload);
      setActiveProject((prev) =>
        prev
          ? {
              ...prev,
              shots: prev.shots.map((s) => (s.id === shotId ? updated : s)),
            }
          : prev
      );
      pushToast(
        payload.maskDataUrl
          ? '已提交画笔蒙版局部重绘任务'
          : '已提交文字建议局部调整任务',
        'success'
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : '提交局部修改失败', 'error');
    }
  };

  const editingShot =
    activeProject?.shots.find((s) => s.id === editingShotId) || null;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50">
      {/* Left Sidebar */}
      <Sidebar
        projects={projects}
        activeProjectId={activeProjectId}
        settings={settings}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          setEditingShotId(null);
        }}
        onCreateProject={() => void handleCreateProject(false)}
        onDeleteProject={(id) => void handleDeleteProject(id)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="min-w-0">
            {activeProject ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="truncate text-base font-bold text-slate-900">
                  {activeProject.name}
                </h2>
                {activeProject.sku && (
                  <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {activeProject.sku}
                  </span>
                )}
                <span className="rounded-lg bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                  {activeProject.platform}
                </span>
              </div>
            ) : (
              <h2 className="text-base font-bold text-slate-900">
                跨境电商 AI 商品出图工作台
              </h2>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            {activeProject && (
              <button
                type="button"
                onClick={() => setSetupExpanded((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 cursor-pointer"
              >
                <Layers className="h-3.5 w-3.5" />
                {setupExpanded ? '收起商品素材区（专注瀑布流）' : '展开白底图与卖点配置'}
                {setupExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
              API 配置
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Body */}
        <main className="flex-1 overflow-y-auto px-6 py-5">
          {settings && !settings.apiKey.trim() && (
            <div className="mx-auto mb-4 flex max-w-[1680px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
              <span>
                检测到尚未填写 <strong>chatgpt2api 密钥</strong>（已默认对接{' '}
                <code className="rounded bg-white/80 px-1.5 py-0.5 text-amber-950">
                  {settings.baseUrl}
                </code>
                ），粘贴一次密钥即可开始批量出图。
              </span>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer"
              >
                去粘贴密钥（10秒完成）
              </button>
            </div>
          )}
          {!activeProject ? (
            /* Empty Welcome State */
            <div className="mx-auto flex max-w-2xl flex-col items-center justify-center rounded-3xl border border-slate-200/90 bg-white px-8 py-16 text-center shadow-xs mt-8">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-200">
                <Sparkles className="h-8 w-8" />
              </div>
              <h3 className="mt-5 text-xl font-bold text-slate-900">
                欢迎使用跨境电商 AI 视觉工坊
              </h3>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-500">
                上传产品白底图，填入核心卖点与尺寸规格，系统将直连你的{' '}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-indigo-700">
                  chatgpt2api / gpt-image-2
                </code>{' '}
                批量产出多语言场景图、卖点介绍图与尺寸标注图，支持瀑布流审图、一键重绘与局部精修。
              </p>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleCreateProject(false)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-md shadow-indigo-200 transition hover:bg-indigo-700 cursor-pointer"
                >
                  <FolderPlus className="h-4 w-4" />
                  创建空白商品项目
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateProject(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-5 py-3 text-sm font-bold text-indigo-700 transition hover:bg-indigo-100 cursor-pointer"
                >
                  <Wand2 className="h-4 w-4" />
                  导入亚马逊咖啡机示例模板
                </button>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-[1680px] space-y-5">
              {/* Collapsible Product Setup Panel */}
              {setupExpanded && (
                <ProductSetupPanel
                  project={activeProject}
                  onSaveProject={handleSaveProject}
                  onUploadReferences={handleUploadReferences}
                  onUpdateReferenceRole={handleUpdateReferenceRole}
                  onDeleteReference={handleDeleteReference}
                  onPlanShots={handlePlanShots}
                  planning={planning}
                />
              )}

              {/* Planned Shots Editor Bar */}
              <ShotPlannerBar
                project={activeProject}
                onUpdateShot={handleUpdateShot}
                onDeleteShot={handleDeleteShot}
                onAddCustomShot={handleAddCustomShot}
                onGenerateBatch={handleGenerateBatch}
              />

              {/* Masonry Waterfall Gallery */}
              <WaterfallGallery
                project={activeProject}
                onRegenerate={(shotId) => void handleRegenerateShot(shotId)}
                onRetryFailed={(ids) => void handleGenerateBatch(ids)}
                onOpenEdit={(shot) => setEditingShotId(shot.id)}
                onToggleFavorite={(shot) =>
                  void handleUpdateShot(shot.id, {
                    isFavorite: !shot.isFavorite,
                  })
                }
                onSelectVersion={(shotId, versionId) =>
                  void handleUpdateShot(shotId, { activeVersionId: versionId })
                }
                onDeleteShot={(shotId) => void handleDeleteShot(shotId)}
                onClearAllShots={() => void handleClearAllShots()}
              />
            </div>
          )}
        </main>
      </div>

      {/* Settings Modal */}
      {settings && (
        <SettingsModal
          open={settingsOpen}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSaved={(next) => {
            setSettings(next);
            pushToast('API 配置已保存', 'success');
          }}
        />
      )}

      {/* Dual-Mode Local Edit Studio Modal */}
      <LocalEditModal
        shot={editingShot}
        onClose={() => setEditingShotId(null)}
        onSubmitEdit={handleSubmitLocalEdit}
        onRegenerate={handleRegenerateShot}
        onSelectActiveVersion={(shotId, versionId) =>
          handleUpdateShot(shotId, { activeVersionId: versionId })
        }
      />

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed right-5 bottom-5 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto max-w-sm rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg ${
                t.tone === 'error'
                  ? 'bg-rose-600 text-white'
                  : t.tone === 'success'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 text-white'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
