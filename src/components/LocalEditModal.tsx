import { useEffect, useRef, useState } from 'react';
import {
  Brush,
  Check,
  Columns2,
  Eraser,
  Eye,
  EyeOff,
  Loader2,
  MessageSquareText,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { Shot } from '../types';
import { QUICK_EDIT_SUGGESTIONS, SHOT_CATEGORIES } from '../constants';

interface LocalEditModalProps {
  shot: Shot | null;
  onClose: () => void;
  onSubmitEdit: (
    shotId: string,
    payload: {
      suggestion: string;
      baseVersionId: string;
      maskDataUrl: string | null;
      maskRegionHint?: string;
      keepProductReference: boolean;
    }
  ) => Promise<void>;
  onRegenerate: (shotId: string, prompt?: string) => Promise<void>;
  onSelectActiveVersion: (shotId: string, versionId: string) => Promise<void>;
}

type EditMode = 'text' | 'mask';

interface Stroke {
  tool: 'brush' | 'eraser';
  size: number; // in natural image pixels
  points: Array<{ x: number; y: number }>;
}

export function LocalEditModal({
  shot,
  onClose,
  onSubmitEdit,
  onRegenerate,
  onSelectActiveVersion,
}: LocalEditModalProps) {
  const [mode, setMode] = useState<EditMode>('text');
  const [selectedVersionId, setSelectedVersionId] = useState<string>('');
  const [suggestion, setSuggestion] = useState('');
  const [keepProductReference, setKeepProductReference] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Compare mode
  const [comparePrev, setComparePrev] = useState(false);

  // Brush mask state
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgNaturalSize, setImgNaturalSize] = useState({ w: 0, h: 0 });
  const [tool, setTool] = useState<'brush' | 'eraser'>('brush');
  const [brushSize, setBrushSize] = useState(48);
  const [showMask, setShowMask] = useState(true);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const isDrawingRef = useRef(false);
  const currentStrokeRef = useRef<Stroke | null>(null);

  // Sync selected version when shot opens or new version arrives
  const latestVersionId =
    shot?.activeVersionId ||
    shot?.versions[shot.versions.length - 1]?.id ||
    '';

  useEffect(() => {
    if (shot) {
      setSelectedVersionId(latestVersionId);
      setStrokes([]);
      setComparePrev(false);
    }
  }, [shot?.id, latestVersionId]);

  const currentVersion =
    shot?.versions.find((v) => v.id === selectedVersionId) ||
    shot?.versions[shot.versions.length - 1] ||
    null;

  const previousVersion = (() => {
    if (!shot || !currentVersion) return null;
    if (currentVersion.parentVersionId) {
      return (
        shot.versions.find((v) => v.id === currentVersion.parentVersionId) ||
        null
      );
    }
    const idx = shot.versions.findIndex((v) => v.id === currentVersion.id);
    return idx > 0 ? shot.versions[idx - 1] : null;
  })();

  // Redraw visual mask canvas whenever strokes / image size / visibility changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !imgNaturalSize.w || !imgNaturalSize.h) return;
    canvas.width = imgNaturalSize.w;
    canvas.height = imgNaturalSize.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!showMask) return;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const stroke of strokes) {
      if (!stroke.points.length) continue;
      ctx.save();
      ctx.globalCompositeOperation =
        stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
      ctx.strokeStyle = 'rgba(99, 102, 241, 0.58)';
      ctx.fillStyle = 'rgba(99, 102, 241, 0.58)';
      ctx.lineWidth = stroke.size;

      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        ctx.beginPath();
        ctx.arc(p.x, p.y, stroke.size / 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length; i++) {
          ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [strokes, imgNaturalSize, showMask, mode]);

  if (!shot || !currentVersion) return null;

  const isBusy = shot.status === 'queued' || shot.status === 'generating';
  const meta = SHOT_CATEGORIES[shot.category];

  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'mask' || isBusy) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isDrawingRef.current = true;
    const pt = getCanvasCoords(e);
    // Scale brush size relative to natural resolution (~1024px baseline)
    const resolutionFactor = Math.max(imgNaturalSize.w, imgNaturalSize.h) / 1024 || 1;
    const stroke: Stroke = {
      tool,
      size: brushSize * resolutionFactor,
      points: [pt],
    };
    currentStrokeRef.current = stroke;
    setStrokes((prev) => [...prev, stroke]);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !currentStrokeRef.current) return;
    const pt = getCanvasCoords(e);
    currentStrokeRef.current.points.push(pt);
    setStrokes((prev) => [...prev.slice(0, -1), { ...currentStrokeRef.current! }]);
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    currentStrokeRef.current = null;
  };

  // Export OpenAI-standard RGBA PNG mask:
  // Opaque black everywhere EXCEPT transparent (alpha=0) where the user painted!
  const exportInpaintingMaskDataUrl = (): string | null => {
    if (mode !== 'mask' || strokes.length === 0) return null;
    if (!imgNaturalSize.w || !imgNaturalSize.h) return null;

    // Step 1: Render painted alpha shape on offscreen canvas
    const paintCanvas = document.createElement('canvas');
    paintCanvas.width = imgNaturalSize.w;
    paintCanvas.height = imgNaturalSize.h;
    const pCtx = paintCanvas.getContext('2d');
    if (!pCtx) return null;

    pCtx.lineCap = 'round';
    pCtx.lineJoin = 'round';
    for (const stroke of strokes) {
      if (!stroke.points.length) continue;
      pCtx.save();
      pCtx.globalCompositeOperation =
        stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
      pCtx.strokeStyle = 'rgba(255,255,255,1)';
      pCtx.fillStyle = 'rgba(255,255,255,1)';
      pCtx.lineWidth = stroke.size;
      if (stroke.points.length === 1) {
        const p = stroke.points[0];
        pCtx.beginPath();
        pCtx.arc(p.x, p.y, stroke.size / 2, 0, Math.PI * 2);
        pCtx.fill();
      } else {
        pCtx.beginPath();
        pCtx.moveTo(stroke.points[0].x, stroke.points[0].y);
        for (let i = 1; i < stroke.points.length; i++) {
          pCtx.lineTo(stroke.points[i].x, stroke.points[i].y);
        }
        pCtx.stroke();
      }
      pCtx.restore();
    }

    // Step 2: Punch painted region out of an opaque black canvas
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = imgNaturalSize.w;
    maskCanvas.height = imgNaturalSize.h;
    const mCtx = maskCanvas.getContext('2d');
    if (!mCtx) return null;

    mCtx.fillStyle = 'rgba(0, 0, 0, 1)';
    mCtx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
    mCtx.globalCompositeOperation = 'destination-out';
    mCtx.drawImage(paintCanvas, 0, 0);

    return maskCanvas.toDataURL('image/png');
  };

  const computeMaskRegionHint = (): string | undefined => {
    if (mode !== 'mask' || strokes.length === 0 || !imgNaturalSize.w || !imgNaturalSize.h) {
      return undefined;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of strokes) {
      if (s.tool !== 'brush') continue;
      const r = s.size / 2;
      for (const p of s.points) {
        minX = Math.min(minX, p.x - r);
        maxX = Math.max(maxX, p.x + r);
        minY = Math.min(minY, p.y - r);
        maxY = Math.max(maxY, p.y + r);
      }
    }
    if (!Number.isFinite(minX)) return undefined;
    const x1 = Math.max(0, Math.round((minX / imgNaturalSize.w) * 100));
    const x2 = Math.min(100, Math.round((maxX / imgNaturalSize.w) * 100));
    const y1 = Math.max(0, Math.round((minY / imgNaturalSize.h) * 100));
    const y2 = Math.min(100, Math.round((maxY / imgNaturalSize.h) * 100));
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const hPos = cx < 33 ? 'left' : cx > 67 ? 'right' : 'center';
    const vPos = cy < 33 ? 'top' : cy > 67 ? 'bottom' : 'middle';
    return `${vPos}-${hPos} area, x: ${x1}%-${x2}%, y: ${y1}%-${y2}% of the frame`;
  };

  const handleSubmit = async () => {
    if (!suggestion.trim()) return;
    setSubmitting(true);
    try {
      const maskDataUrl = exportInpaintingMaskDataUrl();
      const maskRegionHint = computeMaskRegionHint();
      await onSubmitEdit(shot.id, {
        suggestion: suggestion.trim(),
        baseVersionId: currentVersion.id,
        maskDataUrl,
        maskRegionHint,
        keepProductReference,
      });
      setSuggestion('');
      setStrokes([]);
    } finally {
      setSubmitting(false);
    }
  };

  const hasPaintedMask = mode === 'mask' && strokes.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs sm:p-5">
      <div className="flex h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl lg:flex-row">
        {/* Left: Dark Studio Canvas Area */}
        <div className="relative flex min-h-0 flex-1 flex-col bg-slate-900">
          {/* Top Bar on Canvas */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
            {/* Mode switcher */}
            <div className="flex items-center rounded-xl bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'text'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                文字建议改图
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('mask');
                  setComparePrev(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  mode === 'mask'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Brush className="h-3.5 w-3.5" />
                画笔涂抹局部重绘 (Mask)
              </button>
            </div>

            {/* Compare toggle */}
            <div className="flex items-center gap-2">
              {previousVersion && mode === 'text' && (
                <button
                  type="button"
                  onClick={() => setComparePrev((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    comparePrev
                      ? 'bg-amber-500 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  {comparePrev ? '退出对比' : `对比 v${previousVersion.versionNumber}`}
                </button>
              )}
            </div>
          </div>

          {/* Brush Toolbar (visible in Mask Mode) */}
          {mode === 'mask' && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-800/70 px-4 py-2 text-xs text-slate-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTool('brush')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                    tool === 'brush'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}
                >
                  <Brush className="h-3.5 w-3.5" />
                  涂抹区域
                </button>
                <button
                  type="button"
                  onClick={() => setTool('eraser')}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                    tool === 'eraser'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                  }`}
                >
                  <Eraser className="h-3.5 w-3.5" />
                  橡皮擦
                </button>
                <div className="ml-2 flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">画笔大小</span>
                  <input
                    type="range"
                    min={12}
                    max={120}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="w-24 accent-indigo-500"
                  />
                  <span className="w-7 text-[11px] text-slate-300">{brushSize}</span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowMask((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-700 px-2 py-1 text-[11px] hover:bg-slate-600 cursor-pointer"
                >
                  {showMask ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5" />
                  )}
                  {showMask ? '隐藏蒙版' : '显示蒙版'}
                </button>
                <button
                  type="button"
                  disabled={strokes.length === 0}
                  onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-700 px-2 py-1 text-[11px] hover:bg-slate-600 disabled:opacity-40 cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  撤销
                </button>
                <button
                  type="button"
                  disabled={strokes.length === 0}
                  onClick={() => setStrokes([])}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-700 px-2 py-1 text-[11px] hover:bg-rose-600 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  清空
                </button>
              </div>
            </div>
          )}

          {/* Main Image / Interactive Canvas Viewport */}
          <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-5">
            {comparePrev && previousVersion ? (
              <div className="grid max-h-full w-full grid-cols-2 gap-4">
                <div className="flex flex-col items-center">
                  <span className="mb-2 rounded-full bg-slate-800 px-3 py-0.5 text-xs font-semibold text-slate-300">
                    修改前 · v{previousVersion.versionNumber}
                  </span>
                  <img
                    src={previousVersion.imageUrl}
                    alt="Previous version"
                    className="max-h-[68vh] rounded-xl object-contain shadow-lg"
                  />
                </div>
                <div className="flex flex-col items-center">
                  <span className="mb-2 rounded-full bg-indigo-600 px-3 py-0.5 text-xs font-semibold text-white">
                    当前版本 · v{currentVersion.versionNumber}
                  </span>
                  <img
                    src={currentVersion.imageUrl}
                    alt="Current version"
                    className="max-h-[68vh] rounded-xl object-contain shadow-lg"
                  />
                </div>
              </div>
            ) : (
              <div className="relative inline-block max-h-full max-w-full select-none">
                <img
                  ref={imgRef}
                  src={currentVersion.imageUrl}
                  alt={shot.title}
                  onLoad={(e) => {
                    const img = e.currentTarget;
                    setImgNaturalSize({
                      w: img.naturalWidth,
                      h: img.naturalHeight,
                    });
                  }}
                  draggable={false}
                  className="block max-h-[70vh] max-w-full rounded-xl object-contain shadow-2xl"
                />

                {mode === 'mask' && (
                  <canvas
                    ref={canvasRef}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="absolute inset-0 h-full w-full touch-none rounded-xl cursor-crosshair"
                  />
                )}

                {isBusy && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl bg-slate-950/65 text-white backdrop-blur-xs">
                    <Loader2 className="h-10 w-10 animate-spin text-indigo-400" />
                    <p className="mt-3 text-sm font-bold">
                      正在生成新版本，请稍候...
                    </p>
                    <p className="mt-1 text-xs text-slate-300">
                      完成后会自动切换到最新成果，可随时对比历史版本
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Canvas Bottom Tip */}
          <div className="border-t border-slate-800 px-4 py-2 text-center text-[11px] text-slate-400">
            {mode === 'mask'
              ? '提示：用画笔涂抹需要修改的局部区域（如背景、文字或多余装饰），再在右侧输入修改建议即可精准重绘'
              : '提示：文字建议改图无需涂抹，直接描述你想修改的局部细节即可；需要精确框选位置时可切换到「画笔涂抹局部重绘」'}
          </div>
        </div>

        {/* Right: Controls & Version History Panel */}
        <div className="flex w-full shrink-0 flex-col border-t border-slate-200 bg-white lg:w-96 lg:border-t-0 lg:border-l">
          {/* Header */}
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                >
                  {meta.label}
                </span>
                <span className="text-[11px] font-medium text-slate-400">
                  {shot.aspectRatio}
                </span>
              </div>
              <h3 className="mt-1 truncate text-sm font-bold text-slate-900">
                {shot.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            {/* Version Timeline */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700">
                  迭代版本 ({shot.versions.length})
                </span>
                {currentVersion.id !== shot.activeVersionId && (
                  <button
                    type="button"
                    onClick={() =>
                      void onSelectActiveVersion(shot.id, currentVersion.id)
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                  >
                    <Check className="h-3 w-3" />
                    设为画廊展示图
                  </button>
                )}
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {shot.versions.map((ver) => {
                  const selected = ver.id === currentVersion.id;
                  const isActiveInGallery = ver.id === shot.activeVersionId;
                  return (
                    <button
                      key={ver.id}
                      type="button"
                      onClick={() => {
                        setSelectedVersionId(ver.id);
                        setStrokes([]);
                      }}
                      className={`group relative shrink-0 overflow-hidden rounded-xl border-2 transition cursor-pointer ${
                        selected
                          ? 'border-indigo-600 shadow-xs'
                          : 'border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      <img
                        src={ver.imageUrl}
                        alt={`v${ver.versionNumber}`}
                        className="h-16 w-16 object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-slate-900/75 px-1 py-0.5 text-center text-[10px] font-semibold text-white">
                        v{ver.versionNumber}
                        {isActiveInGallery ? ' ★' : ''}
                      </div>
                    </button>
                  );
                })}
              </div>

              {currentVersion.editInstruction && (
                <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  <span className="font-semibold text-slate-700">
                    本版修改记录：
                  </span>
                  {currentVersion.editInstruction}
                </div>
              )}
            </div>

            {/* Suggestion Box */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-bold text-slate-800">
                  提出局部修改建议
                </label>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    hasPaintedMask
                      ? 'bg-indigo-100 text-indigo-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {hasPaintedMask ? '蒙版精准重绘模式' : '纯文字建议改图模式'}
                </span>
              </div>
              <textarea
                rows={4}
                value={suggestion}
                onChange={(e) => setSuggestion(e.target.value)}
                placeholder={
                  mode === 'mask'
                    ? '描述你想把左侧紫蓝色涂抹区域改成什么内容，例如：把涂抹区域的绿植换成一杯拿铁咖啡，保持自然光影一致...'
                    : '直接用自然语言说明你想微调的局部，例如：把桌面材质换成浅色橡木、右上角英文标题字体加大加粗、整体光线更明亮...'
                }
                className="w-full rounded-xl border border-slate-200 p-3 text-xs leading-relaxed text-slate-800 focus:border-indigo-500 focus:outline-none"
              />

              {/* Quick chips */}
              <div className="mt-2.5">
                <div className="mb-1.5 text-[11px] font-medium text-slate-400">
                  常用电商精修指令（点击填入）：
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_EDIT_SUGGESTIONS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() =>
                        setSuggestion((prev) =>
                          prev.trim() ? `${prev.trim()}；${chip}` : chip
                        )
                      }
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-left text-[11px] text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                    >
                      + {chip.slice(0, 18)}
                      {chip.length > 18 ? '...' : ''}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Product Fidelity Option */}
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={keepProductReference}
                onChange={(e) => setKeepProductReference(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  锁定产品原貌一致性
                </div>
                <div className="text-[11px] text-slate-500">
                  改图时自动附加原始白底图参考，防止修改背景或光影时商品外观变形。
                </div>
              </div>
            </label>

            {shot.status === 'failed' && shot.errorMessage && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
                上次任务失败：{shot.errorMessage}
              </div>
            )}
          </div>

          {/* Footer Buttons */}
          <div className="space-y-2 border-t border-slate-100 bg-slate-50/60 p-4">
            <button
              type="button"
              disabled={isBusy || submitting || !suggestion.trim()}
              onClick={() => void handleSubmit()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:from-indigo-700 hover:to-violet-700 disabled:opacity-45 cursor-pointer"
            >
              {submitting || isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              {hasPaintedMask
                ? '提交蒙版局部重绘（生成新版本）'
                : '提交局部修改建议（生成新版本）'}
            </button>

            <button
              type="button"
              disabled={isBusy || submitting}
              onClick={() => void onRegenerate(shot.id)}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-45 cursor-pointer"
            >
              {isBusy ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              放弃当前构图，按原策划一键重绘一版
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
