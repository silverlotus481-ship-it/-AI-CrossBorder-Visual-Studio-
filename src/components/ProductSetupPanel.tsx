import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  Plus,
  Ruler,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
  Zap,
} from 'lucide-react';
import type {
  AspectRatio,
  DimensionsSpec,
  PlanCounts,
  ProjectDetail,
  ReferenceRole,
  ShotCategory,
} from '../types';
import {
  ASPECT_RATIOS,
  BRAND_TONES,
  LANGUAGES,
  PLATFORMS,
  REFERENCE_ROLES,
  SHOT_CATEGORIES,
} from '../constants';

interface ProductSetupPanelProps {
  project: ProjectDetail;
  onSaveProject: (payload: Partial<ProjectDetail>) => Promise<void>;
  onUploadReferences: (files: File[]) => Promise<void>;
  onUpdateReferenceRole: (refId: string, role: ReferenceRole) => Promise<void>;
  onDeleteReference: (refId: string) => Promise<void>;
  onPlanShots: (opts: {
    counts: PlanCounts;
    ratioMode: 'mixed' | AspectRatio;
    diversityMode: 'high_contrast' | 'brand_unified';
    replacePlanned: boolean;
    autoGenerate: boolean;
  }) => Promise<void>;
  planning: boolean;
}

export function ProductSetupPanel({
  project,
  onSaveProject,
  onUploadReferences,
  onUpdateReferenceRole,
  onDeleteReference,
  onPlanShots,
  planning,
}: ProductSetupPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const [name, setName] = useState(project.name);
  const [sku, setSku] = useState(project.sku);
  const [category, setCategory] = useState(project.category);
  const [platform, setPlatform] = useState(project.platform);
  const [language, setLanguage] = useState(project.language);
  const [brandTone, setBrandTone] = useState(project.brandTone);
  const [targetAudience, setTargetAudience] = useState(project.targetAudience);
  const [sellingPoints, setSellingPoints] = useState<string[]>(
    project.sellingPoints.length ? project.sellingPoints : ['']
  );
  const [dimensions, setDimensions] = useState<DimensionsSpec>(project.dimensions);
  const [extraNotes, setExtraNotes] = useState(project.extraNotes);

  const [counts, setCounts] = useState<PlanCounts>({
    scene: 3,
    selling_point: 2,
    dimension: 1,
    detail: 1,
    usage: 1,
  });
  const [ratioMode, setRatioMode] = useState<'mixed' | AspectRatio>('mixed');
  const [diversityMode, setDiversityMode] = useState<
    'high_contrast' | 'brand_unified'
  >('high_contrast');

  useEffect(() => {
    setName(project.name);
    setSku(project.sku);
    setCategory(project.category);
    setPlatform(project.platform);
    setLanguage(project.language);
    setBrandTone(project.brandTone);
    setTargetAudience(project.targetAudience);
    setSellingPoints(project.sellingPoints.length ? project.sellingPoints : ['']);
    setDimensions(project.dimensions);
    setExtraNotes(project.extraNotes);
  }, [project.id]);

  const buildPayload = (): Partial<ProjectDetail> => ({
    name: name.trim() || '未命名产品项目',
    sku: sku.trim(),
    category: category.trim(),
    platform,
    language,
    brandTone,
    targetAudience: targetAudience.trim(),
    sellingPoints: sellingPoints.map((s) => s.trim()).filter(Boolean),
    dimensions,
    extraNotes: extraNotes.trim(),
  });

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveProject(buildPayload());
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 1800);
    } finally {
      setSaving(false);
    }
  };

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (!files.length) return;
    setUploading(true);
    try {
      await onUploadReferences(files);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleTriggerPlan = async (autoGenerate: boolean) => {
    await onSaveProject(buildPayload());
    await onPlanShots({
      counts,
      ratioMode,
      diversityMode,
      replacePlanned: true,
      autoGenerate,
    });
  };

  const totalPlanCount =
    counts.scene +
    counts.selling_point +
    counts.dimension +
    counts.detail +
    counts.usage;

  const updateCount = (key: ShotCategory, delta: number) => {
    setCounts((prev) => ({
      ...prev,
      [key]: Math.max(0, Math.min(8, prev[key] + delta)),
    }));
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Multi-image White-bg Upload */}
        <div className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                1. 产品白底图 / 多角度参考图
              </h3>
              <p className="text-xs text-slate-500">
                上传 1~6 张清晰白底图（正面、侧面、细节、配件），确保产品造型高度还原
              </p>
            </div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              已上传 {project.referenceImages.length} 张
            </span>
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              void handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
              dragOver
                ? 'border-indigo-500 bg-indigo-50/70'
                : 'border-slate-200 bg-slate-50/60 hover:border-indigo-300 hover:bg-indigo-50/30'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => void handleFiles(e.target.files)}
            />
            {uploading ? (
              <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
            ) : (
              <UploadCloud className="h-7 w-7 text-indigo-500" />
            )}
            <p className="mt-2 text-xs font-semibold text-slate-700">
              {uploading ? '正在上传白底图...' : '点击选择或拖拽多张产品白底图到这里'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              支持 PNG / JPG / WebP，单张最大 20MB
            </p>
          </div>

          {/* Uploaded grid */}
          {project.referenceImages.length > 0 && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {project.referenceImages.map((ref) => (
                <div
                  key={ref.id}
                  className="group relative overflow-hidden rounded-xl border border-slate-200 bg-white"
                >
                  <div className="bg-checkerboard aspect-square w-full overflow-hidden p-2">
                    <img
                      src={ref.url}
                      alt={ref.originalName}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 border-t border-slate-100 bg-white px-2 py-1.5">
                    <select
                      value={ref.role}
                      onChange={(e) =>
                        void onUpdateReferenceRole(
                          ref.id,
                          e.target.value as ReferenceRole
                        )
                      }
                      className="w-full truncate bg-transparent text-[11px] font-medium text-slate-600 focus:outline-none cursor-pointer"
                    >
                      {Object.entries(REFERENCE_ROLES).map(([val, label]) => (
                        <option key={val} value={val}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void onDeleteReference(ref.id)}
                      title="移除此白底图"
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Product Metadata, Selling Points & Dimensions */}
        <div className="flex flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs xl:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                2. 产品卖点、尺寸规格与目标市场
              </h3>
              <p className="text-xs text-slate-500">
                信息越具体，生成的场景比例、卖点文案与尺寸标注越准确
              </p>
            </div>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-600 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : savedFlag ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : null}
              {savedFlag ? '已保存' : '保存信息'}
            </button>
          </div>

          <div className="space-y-4">
            {/* Row 1: Name / SKU / Category */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  产品名称 / Listing 标题关键词 *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="例如：Portable Espresso Maker 便携意式咖啡机"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  SKU 编号
                </label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="CM-2026-BLK"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  产品类目
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="小家电 / 家居 / 户外"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Row 2: Platform / Language / Brand Tone */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  目标电商平台
                </label>
                <select
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  {PLATFORMS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  图片卖点文案语言
                </label>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  视觉风格调性
                </label>
                <select
                  value={brandTone}
                  onChange={(e) => setBrandTone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  {BRAND_TONES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 3: Selling Points */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  核心产品卖点（建议填写 3~5 条，用于卖点图与场景构图）
                </label>
                <button
                  type="button"
                  onClick={() => setSellingPoints((prev) => [...prev, ''])}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  添加卖点
                </button>
              </div>
              <div className="space-y-2">
                {sellingPoints.map((sp, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[11px] font-bold text-indigo-600">
                      {idx + 1}
                    </span>
                    <input
                      type="text"
                      value={sp}
                      onChange={(e) => {
                        const next = [...sellingPoints];
                        next[idx] = e.target.value;
                        setSellingPoints(next);
                      }}
                      placeholder={
                        idx === 0
                          ? '例如：20 Bar 高压萃取，3 分钟快速出浓厚油脂'
                          : idx === 1
                            ? '例如：Type-C 无线自加热，支持车载/露营/办公随时冲泡'
                            : '输入核心差异化卖点...'
                      }
                      className="flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    {sellingPoints.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSellingPoints((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Row 4: Dimensions & Specs */}
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <Ruler className="h-3.5 w-3.5" />
                产品尺寸与规格参数（自动注入尺寸图 + 保持场景图真实大小比例）
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-6">
                <input
                  type="text"
                  value={dimensions.length}
                  onChange={(e) =>
                    setDimensions({ ...dimensions, length: e.target.value })
                  }
                  placeholder="长 L"
                  className="rounded-lg border border-emerald-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={dimensions.width}
                  onChange={(e) =>
                    setDimensions({ ...dimensions, width: e.target.value })
                  }
                  placeholder="宽 W"
                  className="rounded-lg border border-emerald-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={dimensions.height}
                  onChange={(e) =>
                    setDimensions({ ...dimensions, height: e.target.value })
                  }
                  placeholder="高 H"
                  className="rounded-lg border border-emerald-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                />
                <select
                  value={dimensions.unit}
                  onChange={(e) =>
                    setDimensions({
                      ...dimensions,
                      unit: e.target.value as DimensionsSpec['unit'],
                    })
                  }
                  className="rounded-lg border border-emerald-200/80 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none"
                >
                  <option value="cm">cm (厘米)</option>
                  <option value="in">in (英寸)</option>
                  <option value="mm">mm (毫米)</option>
                </select>
                <input
                  type="text"
                  value={dimensions.weight}
                  onChange={(e) =>
                    setDimensions({ ...dimensions, weight: e.target.value })
                  }
                  placeholder="重量如 620g"
                  className="rounded-lg border border-emerald-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={dimensions.extraSpecs}
                  onChange={(e) =>
                    setDimensions({ ...dimensions, extraSpecs: e.target.value })
                  }
                  placeholder="容量/材质等"
                  className="rounded-lg border border-emerald-200/80 bg-white px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Row 5: Target Audience + Extra notes */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="目标人群（选填，如：欧美露营爱好者、都市白领）"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <input
                type="text"
                value={extraNotes}
                onChange={(e) => setExtraNotes(e.target.value)}
                placeholder="补充画面要求（选填，如：严禁修改产品 Logo、避免出现人手）"
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Step 3: Shot Mix & Launch Bar */}
      <div className="rounded-2xl border border-indigo-100 bg-gradient-to-r from-white via-indigo-50/30 to-violet-50/40 p-5 shadow-xs">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                3. 选择本批出图类型与比例
              </h3>
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                共 {totalPlanCount} 张
              </span>
            </div>

            {/* Category Counters */}
            <div className="flex flex-wrap gap-2">
              {(Object.keys(SHOT_CATEGORIES) as ShotCategory[]).map((cat) => {
                const meta = SHOT_CATEGORIES[cat];
                return (
                  <div
                    key={cat}
                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-2xs"
                  >
                    <span className="text-xs font-semibold text-slate-700">
                      {meta.label}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => updateCount(cat, -1)}
                        className="flex h-5 w-5 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-4 text-center text-xs font-bold text-indigo-700">
                        {counts[cat]}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCount(cat, 1)}
                        className="flex h-5 w-5 items-center justify-center rounded-md bg-slate-100 text-xs font-bold text-slate-600 hover:bg-slate-200 cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Diversity mode selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-slate-500">
                画面差异度：
              </span>
              <button
                type="button"
                onClick={() => setDiversityMode('high_contrast')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  diversityMode === 'high_contrast'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-violet-300'
                }`}
              >
                强差异化 · 跨色系跨风格（打破同质化）
              </button>
              <button
                type="button"
                onClick={() => setDiversityMode('brand_unified')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  diversityMode === 'brand_unified'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-violet-300'
                }`}
              >
                统一品牌视觉色调
              </button>
            </div>

            {/* Ratio selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-medium text-slate-500">
                出图比例：
              </span>
              <button
                type="button"
                onClick={() => setRatioMode('mixed')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  ratioMode === 'mixed'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                }`}
              >
                智能混排（瀑布流最佳）
              </button>
              {ASPECT_RATIOS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRatioMode(r.value)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                    ratioMode === r.value
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          {/* CTA Buttons */}
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={planning || totalPlanCount === 0}
              onClick={() => void handleTriggerPlan(false)}
              className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-3 text-xs font-bold text-indigo-700 shadow-xs transition hover:bg-indigo-50 disabled:opacity-50 cursor-pointer"
            >
              {planning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              先策划方案（可微调文案）
            </button>

            <button
              type="button"
              disabled={planning || totalPlanCount === 0}
              onClick={() => void handleTriggerPlan(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-3 text-xs font-bold text-white shadow-md shadow-indigo-200 transition hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50 cursor-pointer"
            >
              {planning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Zap className="h-4 w-4" />
              )}
              一键策划并批量生图
            </button>
          </div>
        </div>

        {project.referenceImages.length === 0 && (
          <div className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
            <Sparkles className="h-3.5 w-3.5" />
            提示：建议先上传至少 1 张产品白底图再开始生成，确保商品外观 100% 还原。
          </div>
        )}
      </div>
    </div>
  );
}
