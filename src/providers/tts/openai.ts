import { env, requireEnv } from '../../config.js';
import { bodyToReadable, request } from '../http.js';
import type { TTSDefinition } from '../types.js';

export const provider: TTSDefinition = {
  kind: 'tts',
  id: 'openai',
  description: 'OpenAI TTS (gpt-4o-mini-tts, tts-1, tts-1-hd) — отдаёт Ogg/Opus, ffmpeg не нужен',
  env: ['OPENAI_API_KEY', 'TTS_INSTRUCTIONS?', 'TTS_SPEED?'],
  create: ({ model, voice }) => {
    const apiKey = requireEnv('OPENAI_API_KEY', 'нужен для TTS_PROVIDER=openai');
    const baseUrl = env('OPENAI_BASE_URL', 'https://api.openai.com/v1')!.replace(/\/$/, '');
    const m = model ?? 'gpt-4o-mini-tts';
    const v = voice ?? 'alloy';
    const instructions = env('TTS_INSTRUCTIONS');
    const speed = env('TTS_SPEED');
    return {
      name: 'openai',
      model: m,
      voice: v,
      async synthesize(text, o = {}) {
        const body: Record<string, unknown> = { model: m, voice: v, input: text, response_format: 'opus' };
        // instructions поддерживают только модели gpt-4o-*-tts
        if (instructions && m.startsWith('gpt-')) body.instructions = instructions;
        if (speed) body.speed = Number(speed);
        const res = await request('openai-tts', `${baseUrl}/audio/speech`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: o.signal,
        });
        return { stream: bodyToReadable('openai-tts', res), format: 'ogg_opus' };
      },
    };
  },
};
