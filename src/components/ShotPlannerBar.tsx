import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Play,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
} from 'lucide-react';
import type { AspectRatio, ProjectDetail, Shot, ShotCategory } from '../types';
import { ASPECT_RATIOS, SHOT_CATEGORIES } from '../constants';

interface ShotPlannerBarProps {
  project: ProjectDetail;
  onUpdateShot: (shotId: string, payload: Partial<Shot>) => Promise<void>;
  onDeleteShot: (shotId: string) => Promise<void>;
  onAddCustomShot: (payload: {
    title: string;
    category: ShotCategory;
    aspectRatio: AspectRatio;
    copyHeadline: string;
    prompt: string;
    autoGenerate: boolean;
  }) => Promise<void>;
  onGenerateBatch: (shotIds?: string[]) => Promise<void>;
}

export function ShotPlannerBar({
  project,
  onUpdateShot,
  onDeleteShot,
  onAddCustomShot,
  onGenerateBatch,
}: ShotPlannerBarProps) {
  const plannedShots = project.shots.filter((s) => s.status === 'planned');
  const [expanded, setExpanded] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Shot>>({});

  const [showAddModal, setShowAddModal] = useState(false);
  const [newShot, setNewShot] = useState({
    title: '',
    category: 'selling_point' as ShotCategory,
    aspectRatio: '1:1' as AspectRatio,
    copyHeadline: '',
    prompt: '',
    autoGenerate: true,
  });

  const ARCHETYPE_PRESETS: Array<{
    label: string;
    title: string;
    category: ShotCategory;
    aspectRatio: AspectRatio;
    prompt: string;
  }> = [
    {
      label: '🔥 BEFORE / AFTER 凌乱变整洁',
      title: '卖点图 · BEFORE / AFTER 空间蜕变对比',
      category: 'selling_point',
      aspectRatio: '1:1',
      prompt:
        'High-converting Amazon 50/50 side-by-side transformation graphic: LEFT cool desaturated chaotic messy space ("BEFORE: Cluttered & Disorganized" red badge) vs RIGHT bright sunlit spotless organized setup featuring this exact product ("AFTER: Neat & Effortless" emerald green badge). Keep exact product geometry and finish from the reference photo.',
    },
    {
      label: '⚔️ OURS vs OTHERS 痛点对比',
      title: '卖点图 · OURS vs OTHERS 品质耐用对比',
      category: 'selling_point',
      aspectRatio: '1:1',
      prompt:
        'High-converting Amazon 50/50 side-by-side comparison infographic: LEFT teal-green "OURS" card with green checkmarks (✓ Waterproof/Rustproof, Heavy-Duty & Stable) showing close-up of our exact product; RIGHT muted gray "OTHERS" card with red X marks (✗ Wobbly / Easily Damaged) showing an inferior generic competitor failing.',
    },
    {
      label: '🔎 深蓝杂志风 · 圆形放大拆解',
      title: '卖点图 · 深蓝杂志风圆形微距结构拆解',
      category: 'selling_point',
      aspectRatio: '3:4',
      prompt:
        'Luxury deep midnight-navy editorial anatomy infographic for this exact product: product cleanly presented in active/loaded state with 3 crisp circular macro zoom insets and thin champagne-gold leader lines pointing to real craftsmanship details, zero text typos, zero invented parts.',
    },
    {
      label: '🖤 暗调聚光灯 · 苹果风工艺特写',
      title: '细节图 · 黑曜炭灰暗调聚光灯工艺特写',
      category: 'detail',
      aspectRatio: '1:1',
      prompt:
        'Apple/Dyson-style dark obsidian charcoal studio 3-panel macro craftsmanship showcase with sculpted warm rim spotlight zooming strictly into the real visible materials, surface finish, joints, and hardware of the uploaded product, with ultra-thin white leader lines.',
    },
    {
      label: '🏠 三空间撞色联排 A+ 拼图',
      title: 'A+ 横幅 · 三风格撞色多空间联排拼图',
      category: 'usage',
      aspectRatio: '16:9',
      prompt:
        'Widescreen 16:9 Amazon A+ 3-panel vertical triptych collage separated by crisp thin white lines showing this exact product in THREE totally distinct high-contrast room color palettes suited to its category (e.g., Deep Emerald / Coastal Slate-Blue / Crisp Modern Gray), clean editorial headings, zero clutter.',
    },
    {
      label: '📐 真实参照物比例尺寸图',
      title: '尺寸图 · 真实日常参照物比例对照',
      category: 'dimension',
      aspectRatio: '1:1',
      prompt:
        'Clean cool-gray studio real-world scale comparison diagram placing this exact product beside universally recognizable everyday scale anchors (adult height or standard household items) with crisp navy scale lines and exact known dimensions only — ZERO blank underscores.',
    },
  ];

  const startEdit = (shot: Shot) => {
    setEditingId(shot.id);
    setDraft({
      title: shot.title,
      category: shot.category,
      aspectRatio: shot.aspectRatio,
      copyHeadline: shot.copyHeadline,
      copySubtext: shot.copySubtext,
      prompt: shot.prompt,
    });
  };

  const saveEdit = async (shotId: string) => {
    await onUpdateShot(shotId, draft);
    setEditingId(null);
  };

  const handleCreateCustom = async () => {
    if (!newShot.prompt.trim()) return;
    await onAddCustomShot({
      ...newShot,
      title: newShot.title.trim() || '自定义场景/卖点图',
    });
    setNewShot({
      title: '',
      category: 'scene',
      aspectRatio: '1:1',
      copyHeadline: '',
      prompt: '',
      autoGenerate: true,
    });
    setShowAddModal(false);
  };

  if (plannedShots.length === 0 && !showAddModal) {
    return (
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-300 hover:text-indigo-600 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          新增自定义单张图位
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-left cursor-pointer"
        >
          <span className="text-sm font-bold text-slate-900">
            待生成的策划方案 ({plannedShots.length} 张)
          </span>
          <span className="text-xs text-slate-400">
            可逐张修改比例、文案与提示词后一键批量生图
          </span>
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddModal((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            自定义图位
          </button>
          {plannedShots.length > 0 && (
            <button
              type="button"
              onClick={() => void onGenerateBatch(plannedShots.map((s) => s.id))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-700 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              批量生成这 {plannedShots.length} 张图
            </button>
          )}
        </div>
      </div>

      {/* Add Custom Shot Inline Form */}
      {showAddModal && (
        <div className="border-b border-indigo-100 bg-indigo-50/40 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-900">
              新增自定义出图卡片（可一键套用 Amazon 头部大卖版式）
            </span>
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {ARCHETYPE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  setNewShot((prev) => ({
                    ...prev,
                    title: preset.title,
                    category: preset.category,
                    aspectRatio: preset.aspectRatio,
                    prompt: preset.prompt,
                  }))
                }
                className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-600 hover:text-white cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={newShot.title}
              onChange={(e) => setNewShot({ ...newShot, title: e.target.value })}
              placeholder="图位标题（如：圣诞节礼盒场景图）"
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
            <select
              value={newShot.category}
              onChange={(e) =>
                setNewShot({
                  ...newShot,
                  category: e.target.value as ShotCategory,
                })
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {(Object.keys(SHOT_CATEGORIES) as ShotCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {SHOT_CATEGORIES[cat].label}
                </option>
              ))}
            </select>
            <select
              value={newShot.aspectRatio}
              onChange={(e) =>
                setNewShot({
                  ...newShot,
                  aspectRatio: e.target.value as AspectRatio,
                })
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              {ASPECT_RATIOS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label} ({r.desc})
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            value={newShot.prompt}
            onChange={(e) => setNewShot({ ...newShot, prompt: e.target.value })}
            placeholder="描述想要的画面场景、光线、背景材质或文案排版（支持中英文，会自动附带项目上传的白底图作为产品参考）..."
            className="mt-2.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
          />
          <div className="mt-2.5 flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={newShot.autoGenerate}
                onChange={(e) =>
                  setNewShot({ ...newShot, autoGenerate: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              创建后立即开始生成
            </label>
            <button
              type="button"
              onClick={() => void handleCreateCustom()}
              disabled={!newShot.prompt.trim()}
              className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              确认添加
            </button>
          </div>
        </div>
      )}

      {/* Planned Cards Grid */}
      {expanded && plannedShots.length > 0 && (
        <div className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
          {plannedShots.map((shot) => {
            const meta = SHOT_CATEGORIES[shot.category];
            const isEditing = editingId === shot.id;

            return (
              <div
                key={shot.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-slate-50/50 p-3.5 transition hover:border-indigo-200"
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={draft.title || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, title: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <select
                        value={draft.category || shot.category}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            category: e.target.value as ShotCategory,
                          })
                        }
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                      >
                        {(Object.keys(SHOT_CATEGORIES) as ShotCategory[]).map(
                          (cat) => (
                            <option key={cat} value={cat}>
                              {SHOT_CATEGORIES[cat].label}
                            </option>
                          )
                        )}
                      </select>
                      <select
                        value={draft.aspectRatio || shot.aspectRatio}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            aspectRatio: e.target.value as AspectRatio,
                          })
                        }
                        className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                      >
                        {ASPECT_RATIOS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.value}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="text"
                      value={draft.copyHeadline || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, copyHeadline: e.target.value })
                      }
                      placeholder="画面主标题文案（纯场景图可留空）"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <textarea
                      rows={4}
                      value={draft.prompt || ''}
                      onChange={(e) =>
                        setDraft({ ...draft, prompt: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white p-2 text-[11px] leading-relaxed text-slate-700 focus:border-indigo-500 focus:outline-none"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 cursor-pointer"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => void saveEdit(shot.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Check className="h-3 w-3" />
                        保存
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          <span className="rounded-md bg-slate-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                            {shot.aspectRatio}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(shot)}
                            title="编辑文案与提示词"
                            className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-indigo-600 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteShot(shot.id)}
                            title="删除此图位"
                            className="rounded-md p-1 text-slate-400 hover:bg-white hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <h4 className="mt-2 text-xs font-bold text-slate-800">
                        {shot.title}
                      </h4>

                      {shot.copyHeadline && (
                        <div className="mt-1.5 rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-slate-600 border border-slate-100">
                          <span className="font-semibold text-indigo-600">文案：</span>
                          {shot.copyHeadline}
                        </div>
                      )}

                      <p className="mt-2 line-clamp-3 text-[11px] leading-relaxed text-slate-500">
                        {shot.prompt}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-end border-t border-slate-200/60 pt-2.5">
                      <button
                        type="button"
                        onClick={() => void onGenerateBatch([shot.id])}
                        className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-600 border border-indigo-200 hover:bg-indigo-600 hover:text-white transition cursor-pointer"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        单张生成
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
