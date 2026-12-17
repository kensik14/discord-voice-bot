import { env, requireEnv } from '../../config.js';
import { requestJson, wavBlob } from '../http.js';
import type { AudioInput, STTDefinition, STTProvider, TranscribeOptions } from '../types.js';

/** Общая реализация для OpenAI-совместимого /audio/transcriptions (OpenAI, Groq и др.). */
export function createOpenAICompatibleSTT(opts: {
  name: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
}): STTProvider {
  return {
    name: opts.name,
    model: opts.model,
    async transcribe(audio: AudioInput, o: TranscribeOptions = {}) {
      const form = new FormData();
      form.append('file', wavBlob(audio.wav), 'audio.wav');
      form.append('model', opts.model);
      form.append('response_format', 'json');
      if (o.language) form.append('language', o.language);
      if (o.prompt) form.append('prompt', o.prompt);
      const data = await requestJson<{ text?: string }>(opts.name, `${opts.baseUrl.replace(/\/$/, '')}/audio/transcriptions`, {
        method: 'POST',
        headers: opts.apiKey ? { Authorization: `Bearer ${opts.apiKey}` } : {},
        body: form,
        signal: o.signal,
      });
      return (data.text ?? '').trim();
    },
  };
}

export const provider: STTDefinition = {
  kind: 'stt',
  id: 'openai',
  description: 'OpenAI Speech-to-Text (gpt-4o-mini-transcribe, gpt-4o-transcribe, whisper-1)',
  env: ['OPENAI_API_KEY', 'OPENAI_BASE_URL?'],
  create: ({ model }) =>
    createOpenAICompatibleSTT({
      name: 'openai',
      baseUrl: env('OPENAI_BASE_URL', 'https://api.openai.com/v1')!,
      apiKey: requireEnv('OPENAI_API_KEY', 'нужен для STT_PROVIDER=openai'),
      model: model ?? 'gpt-4o-mini-transcribe',
    }),
};
