import { useState } from 'react';
import {
  AlertTriangle,
  Download,
  Loader2,
  Maximize2,
  Paintbrush,
  RefreshCw,
  Star,
  Trash2,
  Clock,
  FileText,
} from 'lucide-react';
import type { Shot } from '../types';
import { ASPECT_RATIOS, SHOT_CATEGORIES } from '../constants';

interface ShotCardProps {
  shot: Shot;
  onRegenerate: (shotId: string) => void;
  onOpenEdit: (shot: Shot) => void;
  onToggleFavorite: (shot: Shot) => void;
  onSelectVersion: (shotId: string, versionId: string) => void;
  onDeleteShot: (shotId: string) => void;
  onPreviewImage: (url: string, title: string) => void;
}

export function ShotCard({
  shot,
  onRegenerate,
  onOpenEdit,
  onToggleFavorite,
  onSelectVersion,
  onDeleteShot,
  onPreviewImage,
}: ShotCardProps) {
  const [showPrompt, setShowPrompt] = useState(false);

  const meta = SHOT_CATEGORIES[shot.category];
  const ratioMeta =
    ASPECT_RATIOS.find((r) => r.value === shot.aspectRatio) || ASPECT_RATIOS[0];

  const activeVersion =
    shot.versions.find((v) => v.id === shot.activeVersionId) ||
    shot.versions[shot.versions.length - 1] ||
    null;

  const isBusy = shot.status === 'queued' || shot.status === 'generating';

  const handleDownload = () => {
    if (!activeVersion) return;
    const link = document.createElement('a');
    link.href = activeVersion.imageUrl;
    link.download = `${shot.title}_v${activeVersion.versionNumber}.${activeVersion.imageFilename.split('.').pop() || 'png'}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs transition duration-200 hover:border-indigo-200 hover:shadow-md">
      {/* Image / Skeleton Area */}
      <div className="relative overflow-hidden bg-slate-100">
        {activeVersion ? (
          <div className="relative">
            <img
              src={activeVersion.imageUrl}
              alt={shot.title}
              loading="lazy"
              onClick={() => onOpenEdit(shot)}
              className="block w-full cursor-pointer object-cover transition duration-300 group-hover:scale-[1.015]"
            />

            {/* Busy overlay when regenerating or locally editing an existing image */}
            {isBusy && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/55 text-white backdrop-blur-[2px]">
                <Loader2 className="h-8 w-8 animate-spin text-indigo-300" />
                <span className="mt-2.5 text-xs font-bold tracking-wide">
                  {shot.status === 'queued' ? '排队等待生成新版本...' : 'AI 正在绘制新版本...'}
                </span>
              </div>
            )}
          </div>
        ) : (
          <div
            style={{ aspectRatio: ratioMeta.cssRatio }}
            className={`flex w-full flex-col items-center justify-center p-5 text-center ${
              isBusy ? 'animate-shimmer' : 'bg-slate-50'
            }`}
          >
            {shot.status === 'generating' ? (
              <>
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/90 text-indigo-600 shadow-sm">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
                <p className="mt-3 text-xs font-bold text-slate-700">
                  正在调用 gpt-image-2 生成中...
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  通常需要 20~60 秒，完成后自动展示
                </p>
              </>
            ) : shot.status === 'queued' ? (
              <>
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/90 text-amber-500 shadow-sm">
                  <Clock className="h-5 w-5" />
                </div>
                <p className="mt-2.5 text-xs font-semibold text-slate-700">
                  排队中，即将开始生成...
                </p>
              </>
            ) : shot.status === 'failed' ? (
              <div className="space-y-2.5">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <p className="text-xs font-bold text-rose-700">生成失败</p>
                <p className="line-clamp-4 text-[11px] leading-relaxed text-rose-600/90">
                  {shot.errorMessage || '请检查 chatgpt2api 配置或号池状态'}
                </p>
                <button
                  type="button"
                  onClick={() => onRegenerate(shot.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  一键重试
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-400">待生成</p>
            )}
          </div>
        )}

        {/* Top-left Badges */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold shadow-2xs backdrop-blur-md ${meta.badgeClass}`}
          >
            {meta.label}
          </span>
          <span className="rounded-lg bg-slate-900/65 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
            {shot.aspectRatio}
          </span>
        </div>

        {/* Top-right Floating Actions */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <button
            type="button"
            title={shot.isFavorite ? '取消上架精选' : '标记为上架精选'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite(shot);
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-lg backdrop-blur-md transition cursor-pointer ${
              shot.isFavorite
                ? 'bg-amber-400 text-white shadow-xs'
                : 'bg-slate-900/50 text-white/90 opacity-0 hover:bg-slate-900/75 group-hover:opacity-100'
            }`}
          >
            <Star
              className={`h-3.5 w-3.5 ${shot.isFavorite ? 'fill-current' : ''}`}
            />
          </button>

          {activeVersion && (
            <button
              type="button"
              title="查看大图"
              onClick={(e) => {
                e.stopPropagation();
                onPreviewImage(activeVersion.imageUrl, shot.title);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/50 text-white/90 opacity-0 backdrop-blur-md transition hover:bg-slate-900/75 group-hover:opacity-100 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Card Footer */}
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="truncate text-xs font-bold text-slate-800">
              {shot.title}
            </h4>
            {activeVersion?.editInstruction && (
              <p className="mt-0.5 truncate text-[11px] text-indigo-600">
                已局部优化：{activeVersion.editInstruction}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              title="查看生成提示词"
              onClick={() => setShowPrompt((v) => !v)}
              className={`rounded-md p-1 transition cursor-pointer ${
                showPrompt
                  ? 'bg-indigo-50 text-indigo-600'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-slate-600'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="删除此卡片"
              onClick={() => {
                if (window.confirm(`确定删除「${shot.title}」吗？`)) {
                  onDeleteShot(shot.id);
                }
              }}
              className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Error banner when image exists from earlier version but latest regeneration/edit failed */}
        {activeVersion && shot.status === 'failed' && shot.errorMessage && (
          <div className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-600">
            最近一次生成失败：{shot.errorMessage}
          </div>
        )}

        {/* Version switcher pills when > 1 version */}
        {shot.versions.length > 1 && (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] text-slate-400">版本:</span>
            {shot.versions.map((ver) => {
              const isSelected = activeVersion?.id === ver.id;
              return (
                <button
                  key={ver.id}
                  type="button"
                  onClick={() => onSelectVersion(shot.id, ver.id)}
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold transition cursor-pointer ${
                    isSelected
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  v{ver.versionNumber}
                  {ver.hasMask ? '·蒙版' : ver.editInstruction ? '·微调' : ''}
                </button>
              );
            })}
          </div>
        )}

        {/* Prompt inspector */}
        {showPrompt && (
          <div className="rounded-xl bg-slate-50 p-2.5 text-[11px] leading-relaxed text-slate-600 border border-slate-100 max-h-32 overflow-y-auto">
            {activeVersion?.promptUsed || shot.prompt}
          </div>
        )}

        {/* Primary Action Buttons */}
        <div className="flex items-center gap-1.5 pt-0.5">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onRegenerate(shot.id)}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
            一键重绘
          </button>

          <button
            type="button"
            disabled={isBusy || !activeVersion}
            onClick={() => onOpenEdit(shot)}
            className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-45 cursor-pointer"
          >
            <Paintbrush className="h-3 w-3" />
            局部调整
          </button>

          {activeVersion && (
            <button
              type="button"
              title="下载原图"
              onClick={handleDownload}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
