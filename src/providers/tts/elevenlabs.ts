import { env, requireEnv } from '../../config.js';
import { bodyToReadable, request } from '../http.js';
import type { TTSDefinition } from '../types.js';

export const provider: TTSDefinition = {
  kind: 'tts',
  id: 'elevenlabs',
  description: 'ElevenLabs (eleven_flash_v2_5, eleven_multilingual_v2, ...) — mp3 через ffmpeg',
  env: ['ELEVENLABS_API_KEY', 'TTS_VOICE (voice_id)'],
  create: ({ model, voice }) => {
    const apiKey = requireEnv('ELEVENLABS_API_KEY', 'нужен для TTS_PROVIDER=elevenlabs');
    const m = model ?? 'eleven_flash_v2_5';
    // По умолчанию — стандартный голос «Rachel» из библиотеки ElevenLabs; лучше указать свой voice_id.
    const v = voice ?? '21m00Tcm4TlvDq8ikWAM';
    const outputFormat = env('ELEVENLABS_OUTPUT_FORMAT', 'mp3_44100_128')!;
    return {
      name: 'elevenlabs',
      model: m,
      voice: v,
      async synthesize(text, o = {}) {
        const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(v)}/stream?output_format=${encodeURIComponent(outputFormat)}`;
        const res = await request('elevenlabs', url, {
          method: 'POST',
          headers: { 'xi-api-key': apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({ text, model_id: m }),
          signal: o.signal,
        });
        return { stream: bodyToReadable('elevenlabs', res), format: 'arbitrary' };
      },
    };
  },
};
