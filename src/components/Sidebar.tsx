import { useState } from 'react';
import {
  FolderPlus,
  Image as ImageIcon,
  Layers,
  Search,
  Settings,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { AppSettings, ProjectSummary } from '../types';
import { LANGUAGES } from '../constants';

interface SidebarProps {
  projects: ProjectSummary[];
  activeProjectId: string | null;
  settings: AppSettings | null;
  onSelectProject: (id: string) => void;
  onCreateProject: () => void;
  onDeleteProject: (id: string) => void;
  onOpenSettings: () => void;
}

export function Sidebar({
  projects,
  activeProjectId,
  settings,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onOpenSettings,
}: SidebarProps) {
  const [keyword, setKeyword] = useState('');

  const filtered = projects.filter((p) => {
    if (!keyword.trim()) return true;
    const kw = keyword.toLowerCase();
    return (
      p.name.toLowerCase().includes(kw) ||
      p.sku.toLowerCase().includes(kw) ||
      p.category.toLowerCase().includes(kw)
    );
  });

  const getLangShort = (code: string) =>
    LANGUAGES.find((l) => l.value === code)?.short || code.toUpperCase();

  return (
    <aside className="flex h-full w-72 shrink-0 flex-col border-r border-slate-200 bg-white">
      {/* Brand header */}
      <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-200">
          <Sparkles className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold tracking-tight text-slate-900">
            跨境视觉工坊
          </h1>
          <p className="truncate text-[11px] text-slate-500">
            CrossBorder AI Studio
          </p>
        </div>
      </div>

      {/* Create + Search */}
      <div className="space-y-2.5 p-3.5">
        <button
          onClick={onCreateProject}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-200 transition hover:bg-indigo-700 active:scale-[0.99] cursor-pointer"
        >
          <FolderPlus className="h-4 w-4" />
          新建商品出图项目
        </button>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索商品名称 / SKU..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pr-3 pl-8 text-xs text-slate-700 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Project list */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3">
        <div className="mb-1.5 flex items-center justify-between px-2 text-[11px] font-medium text-slate-400">
          <span>商品项目 ({filtered.length})</span>
          <Layers className="h-3 w-3" />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center">
            <p className="text-xs text-slate-400">
              {projects.length === 0 ? '暂无商品项目，点击上方新建' : '没有匹配的项目'}
            </p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {filtered.map((project) => {
              const active = project.id === activeProjectId;
              return (
                <div
                  key={project.id}
                  onClick={() => onSelectProject(project.id)}
                  className={`group relative flex items-center gap-3 rounded-xl border p-2.5 transition cursor-pointer ${
                    active
                      ? 'border-indigo-200 bg-indigo-50/70 shadow-xs'
                      : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {/* Thumbnail */}
                  <div className="bg-checkerboard flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200/80">
                    {project.coverUrl ? (
                      <img
                        src={project.coverUrl}
                        alt={project.name}
                        className="h-full w-full object-contain p-0.5"
                      />
                    ) : (
                      <ImageIcon className="h-4 w-4 text-slate-300" />
                    )}
                  </div>

                  {/* Meta */}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-800">
                      {project.name}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                        {project.platform}
                      </span>
                      <span className="rounded bg-indigo-100/70 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700">
                        {getLangShort(project.language)}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {project.completedCount}/{project.shotCount}图
                      </span>
                    </div>
                  </div>

                  {/* Delete action */}
                  <button
                    type="button"
                    title="删除项目"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`确定删除项目「${project.name}」及其所有图片？`)) {
                        onDeleteProject(project.id);
                      }
                    }}
                    className="rounded-lg p-1.5 text-slate-400 opacity-0 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Footer API settings */}
      <div className="border-t border-slate-100 p-3">
        <button
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40 cursor-pointer"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-slate-600 shadow-xs">
            <Settings className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <span>chatgpt2api 设置</span>
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </div>
            <div className="truncate text-[10px] text-slate-400">
              {settings ? `${settings.imageModel} · ${settings.baseUrl}` : '点击配置接口地址'}
            </div>
          </div>
        </button>
      </div>
    </aside>
  );
}
