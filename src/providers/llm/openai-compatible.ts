import { env, requireEnv } from '../../config.js';
import type { LLMDefinition } from '../types.js';
import { createChatCompletionsLLM } from './openai.js';

/**
 * Любой OpenAI-совместимый endpoint:
 *   OpenRouter  LLM_BASE_URL=https://openrouter.ai/api/v1
 *   Groq        LLM_BASE_URL=https://api.groq.com/openai/v1
 *   Ollama      LLM_BASE_URL=http://localhost:11434/v1   (ключ не нужен)
 *   LM Studio, vLLM, DeepSeek, Together, Mistral и т.д.
 */
export const provider: LLMDefinition = {
  kind: 'llm',
  id: 'openai-compatible',
  description: 'Любой OpenAI-совместимый API по LLM_BASE_URL (OpenRouter, Groq, Ollama, LM Studio, vLLM...)',
  env: ['LLM_BASE_URL', 'LLM_API_KEY?'],
  create: ({ model }) => {
    const baseUrl = requireEnv('LLM_BASE_URL', 'например https://openrouter.ai/api/v1 или http://localhost:11434/v1');
    const extraHeaders: Record<string, string> = {};
    // OpenRouter рекомендует эти заголовки для атрибуции (необязательно)
    if (baseUrl.includes('openrouter.ai')) {
      extraHeaders['X-Title'] = 'Discord Voice AI Bot';
    }
    return createChatCompletionsLLM({
      name: 'openai-compatible',
      baseUrl,
      apiKey: env('LLM_API_KEY'),
      model: model ?? requireEnv('LLM_MODEL', 'для openai-compatible модель нужно указать явно'),
      maxTokensField: 'max_tokens',
      extraHeaders,
    });
  },
};
