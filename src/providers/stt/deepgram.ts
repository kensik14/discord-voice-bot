import { requireEnv } from '../../config.js';
import { requestJson } from '../http.js';
import type { STTDefinition } from '../types.js';

interface DeepgramResponse {
  results?: { channels?: Array<{ alternatives?: Array<{ transcript?: string }> }> };
}

export const provider: STTDefinition = {
  kind: 'stt',
  id: 'deepgram',
  description: 'Deepgram pre-recorded API (nova-3, nova-2)',
  env: ['DEEPGRAM_API_KEY'],
  create: ({ model }) => {
    const apiKey = requireEnv('DEEPGRAM_API_KEY', 'нужен для STT_PROVIDER=deepgram');
    const m = model ?? 'nova-3';
    return {
      name: 'deepgram',
      model: m,
      async transcribe(audio, o = {}) {
        const qs = new URLSearchParams({ model: m, smart_format: 'true', punctuate: 'true' });
        if (o.language) qs.set('language', o.language);
        else qs.set('detect_language', 'true');
        const data = await requestJson<DeepgramResponse>('deepgram', `https://api.deepgram.com/v1/listen?${qs}`, {
          method: 'POST',
          headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'audio/wav' },
          body: new Uint8Array(audio.wav),
          signal: o.signal,
        });
        return (data.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? '').trim();
      },
    };
  },
};
