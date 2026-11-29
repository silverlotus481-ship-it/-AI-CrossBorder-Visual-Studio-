import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Grid,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { ProjectDetail, Shot, ShotCategory } from '../types';
import { SHOT_CATEGORIES } from '../constants';
import { api } from '../api';
import { ShotCard } from './ShotCard';

interface WaterfallGalleryProps {
  project: ProjectDetail;
  onRegenerate: (shotId: string) => void;
  onRetryFailed: (shotIds: string[]) => void;
  onOpenEdit: (shot: Shot) => void;
  onToggleFavorite: (shot: Shot) => void;
  onSelectVersion: (shotId: string, versionId: string) => void;
  onDeleteShot: (shotId: string) => void;
  onClearAllShots: () => void;
}

type FilterKey = 'all' | 'favorite' | ShotCategory;

function useColumnCount(preferredCols: 3 | 4): number {
  const [width, setWidth] = useState(
    typeof window !== 'undefined' ? window.innerWidth : 1440
  );

  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (width < 640) return 1;
  if (width < 1024) return 2;
  if (width < 1400) return 3;
  return preferredCols;
}

export function WaterfallGallery({
  project,
  onRegenerate,
  onRetryFailed,
  onOpenEdit,
  onToggleFavorite,
  onSelectVersion,
  onDeleteShot,
  onClearAllShots,
}: WaterfallGalleryProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [preferredCols, setPreferredCols] = useState<3 | 4>(4);
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(
    null
  );

  const colCount = useColumnCount(preferredCols);

  // Show all non-planned shots (queued, generating, completed, failed)
  const galleryShots = useMemo(
    () => project.shots.filter((s) => s.status !== 'planned'),
    [project.shots]
  );

  const filteredShots = useMemo(() => {
    if (filter === 'all') return galleryShots;
    if (filter === 'favorite') return galleryShots.filter((s) => s.isFavorite);
    return galleryShots.filter((s) => s.category === filter);
  }, [galleryShots, filter]);

  // Balanced masonry distribution using estimated aspect height weights
  const columns = useMemo(() => {
    const cols: Shot[][] = Array.from({ length: colCount }, () => []);
    const heights = new Array<number>(colCount).fill(0);

    const ratioWeight = (ratio: Shot['aspectRatio']) => {
      switch (ratio) {
        case '3:4':
          return 1.33;
        case '1:1':
          return 1.0;
        case '4:3':
          return 0.75;
        case '16:9':
          return 0.56;
        default:
          return 1.0;
      }
    };

    for (const shot of filteredShots) {
      let shortestIdx = 0;
      for (let i = 1; i < colCount; i++) {
        if (heights[i] < heights[shortestIdx]) shortestIdx = i;
      }
      cols[shortestIdx].push(shot);
      heights[shortestIdx] += ratioWeight(shot.aspectRatio) + 0.38;
    }
    return cols;
  }, [filteredShots, colCount]);

  const busyCount = galleryShots.filter(
    (s) => s.status === 'queued' || s.status === 'generating'
  ).length;
  const completedCount = galleryShots.filter(
    (s) => s.versions.length > 0
  ).length;
  const favoriteCount = galleryShots.filter(
    (s) => s.isFavorite && s.versions.length > 0
  ).length;
  const failedShots = galleryShots.filter((s) => s.status === 'failed');

  return (
    <div className="space-y-4">
      {/* Gallery Header & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              filter === 'all'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            全部 ({galleryShots.length})
          </button>

          {(Object.keys(SHOT_CATEGORIES) as ShotCategory[]).map((cat) => {
            const count = galleryShots.filter((s) => s.category === cat).length;
            if (count === 0) return null;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  filter === cat
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {SHOT_CATEGORIES[cat].label} ({count})
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setFilter('favorite')}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              filter === 'favorite'
                ? 'bg-amber-500 text-white'
                : 'text-amber-700 hover:bg-amber-50'
            }`}
          >
            <Star className="h-3 w-3 fill-current" />
            已选上架 ({favoriteCount})
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {busyCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              正在生成 {busyCount} 张...
            </span>
          )}

          {failedShots.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryFailed(failedShots.map((s) => s.id))}
              className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重试失败 ({failedShots.length})
            </button>
          )}

          {/* Density switcher */}
          <div className="hidden items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 2xl:flex">
            <button
              type="button"
              onClick={() => setPreferredCols(3)}
              className={`rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                preferredCols === 3
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500'
              }`}
            >
              3列
            </button>
            <button
              type="button"
              onClick={() => setPreferredCols(4)}
              className={`rounded-lg px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                preferredCols === 4
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-500'
              }`}
            >
              4列
            </button>
          </div>

          {favoriteCount > 0 && (
            <a
              href={api.getExportUrl(project.id, { onlyFavorites: true })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              <Download className="h-3.5 w-3.5" />
              打包已选 ({favoriteCount})
            </a>
          )}

          {completedCount > 0 && (
            <a
              href={api.getExportUrl(project.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
            >
              <Download className="h-3.5 w-3.5" />
              一键打包 ZIP ({completedCount})
            </a>
          )}

          {galleryShots.length > 0 && busyCount === 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('确定清空当前项目的所有已生成图位？清空后可重新一键策划生成。')) {
                  onClearAllShots();
                }
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空重来
            </button>
          )}
        </div>
      </div>

      {/* Masonry Columns */}
      {filteredShots.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white/70 px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500">
            {galleryShots.length === 0 ? (
              <Grid className="h-7 w-7" />
            ) : (
              <ImageIcon className="h-7 w-7" />
            )}
          </div>
          <h4 className="mt-4 text-sm font-bold text-slate-800">
            {galleryShots.length === 0
              ? '瀑布流成图画廊已就绪'
              : '当前筛选分类下暂无图片'}
          </h4>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            {galleryShots.length === 0
              ? '在上方上传白底图、填写卖点与尺寸后，点击「一键策划并批量生图」，生成的场景图、卖点图与尺寸图将在这里以瀑布流方式实时呈现。'
              : '切换回「全部」查看本项目已生成的所有电商上架图片。'}
          </p>
        </div>
      ) : (
        <div className="flex items-start gap-4">
          {columns.map((col, colIdx) => (
            <div key={colIdx} className="flex min-w-0 flex-1 flex-col gap-4">
              {col.map((shot) => (
                <ShotCard
                  key={shot.id}
                  shot={shot}
                  onRegenerate={onRegenerate}
                  onOpenEdit={onOpenEdit}
                  onToggleFavorite={onToggleFavorite}
                  onSelectVersion={onSelectVersion}
                  onDeleteShot={onDeleteShot}
                  onPreviewImage={(url, title) => setPreview({ url, title })}
                />
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Lightbox Fullscreen Preview */}
      {preview && (
        <div
          onClick={() => setPreview(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-6 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-h-[92vh] max-w-[92vw] flex-col items-center"
          >
            <div className="mb-3 flex w-full items-center justify-between text-white">
              <span className="text-sm font-semibold">{preview.title}</span>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={preview.url}
              alt={preview.title}
              className="max-h-[84vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}
