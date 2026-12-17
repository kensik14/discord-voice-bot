import { Readable } from 'node:stream';
import type { ChatMessage } from './types.js';

export class ProviderError extends Error {
  constructor(
    public readonly provider: string,
    public readonly status: number | undefined,
    message: string,
  ) {
    super(`[${provider}] ${status ? `HTTP ${status}: ` : ''}${message}`);
    this.name = 'ProviderError';
  }
}

const DEFAULT_TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS ?? 30000);

/** fetch с таймаутом, пробросом AbortSignal и понятной ошибкой на не-2xx. */
export async function request(
  provider: string,
  url: string,
  init: RequestInit & { signal?: AbortSignal; timeoutMs?: number },
): Promise<Response> {
  const timeout = AbortSignal.timeout(init.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal });
  } catch (err) {
    if (init.signal?.aborted) throw err; // прерывание пользователем — пробрасываем как есть
    throw new ProviderError(provider, undefined, `сетевая ошибка: ${(err as Error).message}`);
  }
  if (!res.ok) {
    let body = '';
    try {
      body = (await res.text()).slice(0, 500);
    } catch {
      /* ignore */
    }
    throw new ProviderError(provider, res.status, body || res.statusText);
  }
  return res;
}

export async function requestJson<T = any>(
  provider: string,
  url: string,
  init: RequestInit & { signal?: AbortSignal; timeoutMs?: number },
): Promise<T> {
  const res = await request(provider, url, init);
  return (await res.json()) as T;
}

/** Тело ответа fetch → Node Readable (для плеера). */
export function bodyToReadable(provider: string, res: Response): Readable {
  if (!res.body) throw new ProviderError(provider, res.status, 'пустое тело ответа');
  return Readable.fromWeb(res.body as any);
}

/** WAV-буфер как файл для multipart/form-data. */
export function wavBlob(wav: Buffer): Blob {
  return new Blob([new Uint8Array(wav)], { type: 'audio/wav' });
}

/**
 * Склеивает подряд идущие сообщения одной роли и гарантирует, что история начинается с user.
 * Нужно Anthropic/Gemini, которые требуют чередования ролей.
 */
export function normalizeAlternation(messages: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of messages) {
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += `\n${m.content}`;
    else out.push({ ...m });
  }
  while (out.length && out[0]!.role !== 'user') out.shift();
  return out;
}
