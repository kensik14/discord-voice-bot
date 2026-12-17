import { env, requireEnv } from '../../config.js';
import { bodyToReadable, request } from '../http.js';
import type { TTSDefinition } from '../types.js';

/**
 * Любой OpenAI-совместимый TTS-сервер (POST {TTS_BASE_URL}/audio/speech), в т.ч. локальный:
 *   openedai-speech (Piper / XTTS)  TTS_BASE_URL=http://localhost:8000/v1
 *   Kokoro-FastAPI                  TTS_BASE_URL=http://localhost:8880/v1
 *   AllTalk, LocalAI и др.
 * Ключ (TTS_API_KEY) необязателен — локальным серверам он обычно не нужен.
 * TTS_RESPONSE_FORMAT: mp3 (деф., понимают все) | wav | opus. opus играется без ffmpeg.
 */
export const provider: TTSDefinition = {
  kind: 'tts',
  id: 'openai-compatible',
  description: 'Любой OpenAI-совместимый TTS по TTS_BASE_URL (локальные: openedai-speech/Piper, Kokoro-FastAPI, LocalAI...)',
  env: ['TTS_BASE_URL', 'TTS_API_KEY?', 'TTS_RESPONSE_FORMAT?', 'TTS_SPEED?'],
  create: ({ model, voice }) => {
    const baseUrl = requireEnv('TTS_BASE_URL', 'например http://localhost:8000/v1').replace(/\/$/, '');
    const apiKey = env('TTS_API_KEY');
    const m = model ?? 'tts-1';
    const v = voice ?? 'alloy';
    const fmt = (env('TTS_RESPONSE_FORMAT', 'mp3') ?? 'mp3').toLowerCase();
    const speed = env('TTS_SPEED');
    return {
      name: 'openai-compatible',
      model: m,
      voice: v,
      async synthesize(text, o = {}) {
        const body: Record<string, unknown> = { model: m, voice: v, input: text, response_format: fmt };
        if (speed) body.speed = Number(speed);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        const res = await request('openai-compatible-tts', `${baseUrl}/audio/speech`, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: o.signal,
        });
        return { stream: bodyToReadable('openai-compatible-tts', res), format: fmt === 'opus' ? 'ogg_opus' : 'arbitrary' };
      },
    };
  },
};
