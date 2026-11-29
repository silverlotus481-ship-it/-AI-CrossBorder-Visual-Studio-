import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Loader2,
  PlugZap,
  Server,
  X,
} from 'lucide-react';
import type { AppSettings } from '../types';
import { api } from '../api';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSaved: (next: AppSettings) => void;
}

const IMAGE_MODEL_PRESETS = ['gpt-image-2.6', 'gpt-image-2', 'auto'];

export function SettingsModal({
  open,
  settings,
  onClose,
  onSaved,
}: SettingsModalProps) {
  const [form, setForm] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showAdvancedText, setShowAdvancedText] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    imageModels: string[];
    textModels: string[];
  } | null>(null);

  useEffect(() => {
    if (open) {
      setForm(settings);
      setTestResult(null);
      setShowAdvancedText(Boolean(settings.textBaseUrl || settings.textApiKey));
    }
  }, [open, settings]);

  if (!open) return null;

  const cleanHostBase = (form.baseUrl || 'http://localhost:3000')
    .trim()
    .replace(/\/v1\/?$/, '')
    .replace(/\/+$/, '');

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testSettings(form);
      setTestResult({
        ok: res.ok,
        message: res.message,
        imageModels: res.imageModels || [],
        textModels: res.textModels || [],
      });
      // Auto-select detected image model if current one isn't in the list
      if (res.ok && res.imageModels?.length > 0 && !res.imageModels.includes(form.imageModel)) {
        setForm((prev) => ({ ...prev, imageModel: res.imageModels[0] }));
      }
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : '测试失败',
        imageModels: [],
        textModels: [],
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await api.saveSettings(form);
      onSaved(saved);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                chatgpt2api 接口配置
              </h2>
              <p className="text-xs text-slate-500">
                已默认对齐你本地的 http://localhost:3000，只需粘贴一个密钥即可使用
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Quick 1-minute guide */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3.5 text-xs text-indigo-950">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold text-indigo-800">
                <KeyRound className="h-3.5 w-3.5" />
                3 步快速连通（无需改代码）
              </span>
              <a
                href={`${cleanHostBase}/keys`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-700 shadow-2xs hover:bg-indigo-100"
              >
                打开 chatgpt2api 密钥页
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] text-indigo-900/85">
              <li>
                点击右上角按钮打开 <code className="rounded bg-white/80 px-1">{cleanHostBase}/keys</code>，复制一个已启用的密钥（或新建一个密钥）。
              </li>
              <li>把密钥粘贴到下方「API Key」输入框，点击「测试服务连接」。</li>
              <li>看到绿色「连接成功」并自动识别到模型后，点右下角「保存配置」即可开始批量出图！</li>
            </ol>
          </div>

          {/* Base URL + Key */}
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                chatgpt2api 服务地址 (Base URL)
              </label>
              <input
                type="text"
                value={form.baseUrl}
                onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
                placeholder="http://localhost:3000"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-slate-400">
                本机运行默认填 <code className="rounded bg-slate-100 px-1">http://localhost:3000</code>（自动拼接 <code className="rounded bg-slate-100 px-1">/v1</code>）。
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                API Key（从 chatgpt2api「密钥」页面复制，或管理员访问密钥）
              </label>
              <input
                type="password"
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                placeholder="粘贴你的 chatgpt2api 密钥..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleTest}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 cursor-pointer"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <PlugZap className="h-3.5 w-3.5" />
                )}
                测试服务连接并拉取模型
              </button>
              {testResult && (
                <div
                  className={`flex items-center gap-1.5 text-xs font-medium ${
                    testResult.ok ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {testResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span className="line-clamp-2">{testResult.message}</span>
                </div>
              )}
            </div>

            {testResult?.ok &&
              (testResult.imageModels.length > 0 ||
                testResult.textModels.length > 0) && (
                <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                  {testResult.imageModels.length > 0 && (
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-slate-600">
                        检测到生图模型（点击选用）：
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {testResult.imageModels.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setForm({ ...form, imageModel: m })}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                              form.imageModel === m
                                ? 'border-indigo-500 bg-indigo-600 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {testResult.textModels.length > 0 && (
                    <div>
                      <div className="mb-1 text-[11px] font-semibold text-slate-600">
                        检测到文本策划模型（点击选用）：
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {['auto', ...testResult.textModels.slice(0, 10)].map(
                          (m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setForm({ ...form, textModel: m })}
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                                form.textModel === m
                                  ? 'border-indigo-500 bg-indigo-600 text-white'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-400'
                              }`}
                            >
                              {m}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
          </div>

          <hr className="border-slate-100" />

          {/* Image model & concurrency */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                生图 / 改图模型
              </label>
              <input
                type="text"
                value={form.imageModel}
                onChange={(e) => setForm({ ...form, imageModel: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap gap-1">
                {IMAGE_MODEL_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setForm({ ...form, imageModel: preset })}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition cursor-pointer ${
                      form.imageModel === preset
                        ? 'bg-indigo-100 text-indigo-700'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                输出格式 & 并发数
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={form.outputFormat}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      outputFormat: e.target.value as AppSettings['outputFormat'],
                    })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="png">PNG (推荐无损)</option>
                  <option value="jpeg">JPEG (体积小)</option>
                  <option value="webp">WebP</option>
                </select>
                <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2">
                  <span className="text-xs text-slate-500">并发</span>
                  <input
                    type="number"
                    min={1}
                    max={6}
                    value={form.maxConcurrency}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        maxConcurrency: Math.max(
                          1,
                          Math.min(6, Number(e.target.value) || 1)
                        ),
                      })
                    }
                    className="w-12 text-center text-sm font-semibold text-slate-800 focus:outline-none"
                  />
                </div>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                建议按号池规模设为 2~3，避免触发高频限流
              </p>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* AI Planner Settings */}
          <div className="space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.useAiPlanner}
                onChange={(e) =>
                  setForm({ ...form, useAiPlanner: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <div>
                <div className="text-xs font-semibold text-slate-800">
                  启用 AI 智能策划出图方案（推荐）
                </div>
                <div className="text-[11px] text-slate-500">
                  自动根据卖点与尺寸生成本地化目标语言文案与高转化提示词；若文本接口不可用，会自动降级为内置跨境电商专业模板。
                </div>
              </div>
            </label>

            {form.useAiPlanner && (
              <div className="space-y-3 rounded-xl bg-slate-50 p-3.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    策划用文本模型（填 auto 或 chatgpt2api 中的模型如 gpt-6-mini）
                  </label>
                  <input
                    type="text"
                    value={form.textModel}
                    onChange={(e) =>
                      setForm({ ...form, textModel: e.target.value })
                    }
                    placeholder="auto"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowAdvancedText((v) => !v)}
                  className="text-[11px] font-medium text-indigo-600 hover:underline cursor-pointer"
                >
                  {showAdvancedText
                    ? '收起独立文本 API 配置'
                    : '+ 为文本策划单独指定 API 地址 / Key（可选）'}
                </button>

                {showAdvancedText && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      value={form.textBaseUrl}
                      onChange={(e) =>
                        setForm({ ...form, textBaseUrl: e.target.value })
                      }
                      placeholder="留空则复用上方 Base URL"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                    <input
                      type="password"
                      value={form.textApiKey}
                      onChange={(e) =>
                        setForm({ ...form, textApiKey: e.target.value })
                      }
                      placeholder="留空则复用上方 API Key"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/60 px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
}
