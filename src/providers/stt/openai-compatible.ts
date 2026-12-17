import { env, requireEnv } from '../../config.js';
import type { STTDefinition } from '../types.js';
import { createOpenAICompatibleSTT } from './openai.js';

/**
 * Любой OpenAI-совместимый /audio/transcriptions по STT_BASE_URL, в т.ч. локальный Whisper:
 *   faster-whisper-server / speaches  STT_BASE_URL=http://localhost:8000/v1
 *   LocalAI                           STT_BASE_URL=http://localhost:8080/v1
 * Ключ (STT_API_KEY) необязателен. Модель (STT_MODEL) указывается явно.
 */
export const provider: STTDefinition = {
  kind: 'stt',
  id: 'openai-compatible',
  description: 'Любой OpenAI-совместимый STT по STT_BASE_URL (локальный faster-whisper / speaches, LocalAI...)',
  env: ['STT_BASE_URL', 'STT_API_KEY?'],
  create: ({ model }) =>
    createOpenAICompatibleSTT({
      name: 'openai-compatible',
      baseUrl: requireEnv('STT_BASE_URL', 'например http://localhost:8000/v1'),
      apiKey: env('STT_API_KEY'),
      model: model ?? requireEnv('STT_MODEL', 'для openai-compatible модель нужно указать явно'),
    }),
};
