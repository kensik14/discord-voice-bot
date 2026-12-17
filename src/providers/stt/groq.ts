import { requireEnv } from '../../config.js';
import type { STTDefinition } from '../types.js';
import { createOpenAICompatibleSTT } from './openai.js';

export const provider: STTDefinition = {
  kind: 'stt',
  id: 'groq',
  description: 'Groq Whisper (whisper-large-v3-turbo, whisper-large-v3) — очень быстро и дёшево',
  env: ['GROQ_API_KEY'],
  create: ({ model }) =>
    createOpenAICompatibleSTT({
      name: 'groq',
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: requireEnv('GROQ_API_KEY', 'нужен для STT_PROVIDER=groq'),
      model: model ?? 'whisper-large-v3-turbo',
    }),
};
