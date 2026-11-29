import type { AppSettings, AspectRatio } from '../types.js';

export interface ImageInputFile {
  buffer: Buffer;
  filename: string;
  mimeType: string;
}

export interface GenerateImageParams {
  settings: AppSettings;
  prompt: string;
  aspectRatio: AspectRatio;
  referenceImages?: ImageInputFile[];
  mask?: ImageInputFile | null;
}

export interface GenerateImageResult {
  buffer: Buffer;
  mimeType: string;
  ext: string;
}

export interface DiscoveredModel {
  id: string;
  type?: string;
}

export function normalizeApiKey(rawKey: string): string {
  return rawKey.trim().replace(/^Bearer\s+/i, '').trim();
}

export function normalizeApiBase(rawBaseUrl: string): string {
  const cleaned = rawBaseUrl.trim().replace(/\/+$/, '');
  if (!cleaned) return 'http://localhost:3000/v1';
  if (cleaned.endsWith('/v1')) return cleaned;
  return `${cleaned}/v1`;
}

export function aspectRatioToSize(ratio: AspectRatio): string {
  switch (ratio) {
    case '1:1':
      return '1024x1024';
    case '3:4':
      return '1024x1536';
    case '4:3':
      return '1536x1024';
    case '16:9':
      return '1536x1024';
    default:
      return '1024x1024';
  }
}

function guessExtFromMime(mime: string): string {
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('webp')) return 'webp';
  return 'png';
}

function extractReadableError(rawText: string, status: number): string {
  try {
    const parsed = JSON.parse(rawText) as {
      detail?: { error?: string } | string;
      error?: { message?: string } | string;
      message?: string;
    };
    if (typeof parsed.detail === 'object' && parsed.detail?.error) {
      return `${parsed.detail.error} (HTTP ${status})`;
    }
    if (typeof parsed.detail === 'string') {
      return `${parsed.detail} (HTTP ${status})`;
    }
    if (typeof parsed.error === 'object' && parsed.error?.message) {
      return `${parsed.error.message} (HTTP ${status})`;
    }
    if (typeof parsed.error === 'string') {
      return `${parsed.error} (HTTP ${status})`;
    }
    if (parsed.message) {
      return `${parsed.message} (HTTP ${status})`;
    }
  } catch {
    // fallback to plain text
  }
  return `API 请求失败 (HTTP ${status}): ${rawText.slice(0, 300)}`;
}

async function parseImageResponse(
  res: Response,
  fallbackFormat: string
): Promise<GenerateImageResult> {
  const rawText = await res.text();
  if (!res.ok) {
    throw new Error(extractReadableError(rawText, res.status));
  }

  let json: Record<string, unknown>;
  try {
    json = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    throw new Error(`API 返回了非 JSON 响应: ${rawText.slice(0, 300)}`);
  }

  const data = json.data as Array<Record<string, unknown>> | undefined;
  const first = data?.[0];
  if (!first) {
    throw new Error(`API 返回结果缺少图片数据: ${rawText.slice(0, 400)}`);
  }

  if (typeof first.b64_json === 'string' && first.b64_json.length > 0) {
    let b64 = first.b64_json;
    let mimeType = `image/${fallbackFormat === 'jpeg' ? 'jpeg' : fallbackFormat}`;
    const dataUriMatch = b64.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/s);
    if (dataUriMatch) {
      mimeType = dataUriMatch[1];
      b64 = dataUriMatch[2];
    }
    const buffer = Buffer.from(b64, 'base64');
    return {
      buffer,
      mimeType,
      ext: guessExtFromMime(mimeType),
    };
  }

  if (typeof first.url === 'string' && first.url.length > 0) {
    const imgRes = await fetch(first.url);
    if (!imgRes.ok) {
      throw new Error(`拉取生成图片 URL 失败 (${imgRes.status}): ${first.url}`);
    }
    const arrayBuf = await imgRes.arrayBuffer();
    const mimeType = imgRes.headers.get('content-type') || 'image/png';
    return {
      buffer: Buffer.from(arrayBuf),
      mimeType,
      ext: guessExtFromMime(mimeType),
    };
  }

  throw new Error(`未在响应中找到 b64_json 或 url 字段: ${rawText.slice(0, 400)}`);
}

function buildEditFormData(
  params: GenerateImageParams,
  multiImageMode: 'repeated_image' | 'image_brackets' | 'single_image'
): FormData {
  const form = new FormData();
  const refs = params.referenceImages || [];

  if (refs.length === 1 || multiImageMode === 'single_image') {
    const file = refs[0];
    if (file) {
      form.append(
        'image',
        new Blob([new Uint8Array(file.buffer)], { type: file.mimeType }),
        file.filename
      );
    }
  } else if (refs.length > 1) {
    const fieldName = multiImageMode === 'image_brackets' ? 'image[]' : 'image';
    for (const file of refs) {
      form.append(
        fieldName,
        new Blob([new Uint8Array(file.buffer)], { type: file.mimeType }),
        file.filename
      );
    }
  }

  if (params.mask) {
    form.append(
      'mask',
      new Blob([new Uint8Array(params.mask.buffer)], { type: 'image/png' }),
      params.mask.filename || 'mask.png'
    );
  }

  form.append('model', params.settings.imageModel || 'gpt-image-2.6');
  form.append('prompt', params.prompt);
  form.append('n', '1');
  form.append('size', aspectRatioToSize(params.aspectRatio));
  form.append('quality', 'auto');
  form.append('response_format', 'b64_json');
  if (params.settings.outputFormat) {
    form.append('output_format', params.settings.outputFormat);
  }

  return form;
}

export async function generateOrEditImage(
  params: GenerateImageParams
): Promise<GenerateImageResult> {
  const apiBase = normalizeApiBase(params.settings.baseUrl);
  const headers: Record<string, string> = {};
  const cleanKey = normalizeApiKey(params.settings.apiKey);
  if (cleanKey) {
    headers['Authorization'] = `Bearer ${cleanKey}`;
  }

  const refs = params.referenceImages || [];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 240_000);

  try {
    if (refs.length > 0) {
      const endpoint = `${apiBase}/images/edits`;
      // basketikun/chatgpt2api docs specify `image: file | file[]`, so try repeated `image` first
      const modes: Array<'repeated_image' | 'image_brackets' | 'single_image'> =
        refs.length > 1
          ? ['repeated_image', 'image_brackets', 'single_image']
          : ['single_image'];

      let lastRes: Response | null = null;
      for (const mode of modes) {
        const form = buildEditFormData(params, mode);
        const res = await fetch(endpoint, {
          method: 'POST',
          headers,
          body: form,
          signal: controller.signal,
        });
        lastRes = res;
        if (res.ok || (res.status !== 400 && res.status !== 422)) {
          return await parseImageResponse(
            res,
            params.settings.outputFormat || 'png'
          );
        }
      }

      return await parseImageResponse(
        lastRes!,
        params.settings.outputFormat || 'png'
      );
    }

    // Pure text-to-image fallback when no reference images are uploaded
    const endpoint = `${apiBase}/images/generations`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: params.settings.imageModel || 'gpt-image-2.6',
        prompt: params.prompt,
        n: 1,
        size: aspectRatioToSize(params.aspectRatio),
        quality: 'auto',
        response_format: 'b64_json',
        output_format: params.settings.outputFormat || 'png',
      }),
      signal: controller.signal,
    });

    return await parseImageResponse(res, params.settings.outputFormat || 'png');
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('生图请求超时（超过 240 秒），请检查 chatgpt2api 号池状态或稍后重试');
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export async function callTextCompletion(
  settings: AppSettings,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const baseUrl = settings.textBaseUrl.trim() || settings.baseUrl;
  const apiKey = normalizeApiKey(settings.textApiKey.trim() || settings.apiKey);
  const apiBase = normalizeApiBase(baseUrl);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120_000);

  try {
    const res = await fetch(`${apiBase}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: settings.textModel || 'auto',
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(extractReadableError(rawText, res.status));
    }

    const json = JSON.parse(rawText) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = json.choices?.[0]?.message?.content;
    if (!rawContent) {
      throw new Error('文本策划接口返回内容为空');
    }
    // Strip chatgpt2api wrapper tags like <escape>...</escape>
    const content = rawContent
      .replace(/<\/?escape>/gi, '')
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    return content;
  } finally {
    clearTimeout(timeout);
  }
}

export async function testApiConnection(settings: AppSettings): Promise<{
  ok: boolean;
  latencyMs: number;
  models: string[];
  imageModels: string[];
  textModels: string[];
  message: string;
}> {
  const apiBase = normalizeApiBase(settings.baseUrl);
  const start = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const cleanKey = normalizeApiKey(settings.apiKey);
    const res = await fetch(`${apiBase}/models`, {
      method: 'GET',
      headers: cleanKey
        ? { Authorization: `Bearer ${cleanKey}` }
        : {},
      signal: controller.signal,
    });

    const latencyMs = Date.now() - start;
    const text = await res.text();

    if (!res.ok) {
      return {
        ok: false,
        latencyMs,
        models: [],
        imageModels: [],
        textModels: [],
        message: extractReadableError(text, res.status),
      };
    }

    let items: DiscoveredModel[] = [];
    try {
      const parsed = JSON.parse(text) as { data?: DiscoveredModel[] };
      items = (parsed.data || []).filter((m) => Boolean(m?.id));
    } catch {
      // Some proxies return non-standard text
    }

    const models = items.map((m) => m.id);
    const imageModels = items
      .filter((m) => m.type === 'image' || m.id.toLowerCase().includes('image'))
      .map((m) => m.id);
    const textModels = items
      .filter((m) => m.type !== 'image' && !m.id.toLowerCase().includes('image'))
      .map((m) => m.id);

    return {
      ok: true,
      latencyMs,
      models,
      imageModels,
      textModels,
      message:
        models.length > 0
          ? `连接成功（${latencyMs}ms），检测到 ${imageModels.length} 个生图模型、${textModels.length} 个对话模型`
          : `连接成功（${latencyMs}ms）`,
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const msg =
      err instanceof Error ? err.message : '无法连接到 chatgpt2api 服务';
    return {
      ok: false,
      latencyMs,
      models: [],
      imageModels: [],
      textModels: [],
      message: `无法连接 ${apiBase}: ${msg}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}
