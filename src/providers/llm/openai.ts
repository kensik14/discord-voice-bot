import { env, requireEnv } from '../../config.js';
import { requestJson } from '../http.js';
import type { ChatMessage, ChatOptions, LLMDefinition, LLMProvider } from '../types.js';

interface ChatCompletion {
  choices?: Array<{ message?: { content?: string | null } }>;
}

/** Общая реализация Chat Completions — подходит для OpenAI и всех совместимых API. */
export function createChatCompletionsLLM(opts: {
  name: string;
  baseUrl: string;
  apiKey?: string;
  model: string;
  /** OpenAI для новых моделей требует max_completion_tokens; совместимые API обычно понимают max_tokens. */
  maxTokensField: 'max_tokens' | 'max_completion_tokens';
  extraHeaders?: Record<string, string>;
}): LLMProvider {
  return {
    name: opts.name,
    model: opts.model,
    async chat(messages: ChatMessage[], o: ChatOptions) {
      const body: Record<string, unknown> = {
        model: opts.model,
        messages: [{ role: 'system', content: o.system }, ...messages],
        [opts.maxTokensField]: o.maxTokens,
      };
      if (o.temperature !== undefined) body.temperature = o.temperature;
      const headers: Record<string, string> = { 'Content-Type': 'application/json', ...opts.extraHeaders };
      if (opts.apiKey) headers.Authorization = `Bearer ${opts.apiKey}`;
      const data = await requestJson<ChatCompletion>(opts.name, `${opts.baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: o.signal,
      });
      return (data.choices?.[0]?.message?.content ?? '').trim();
    },
  };
}

export const provider: LLMDefinition = {
  kind: 'llm',
  id: 'openai',
  description: 'OpenAI Chat Completions (gpt-4o-mini, gpt-4.1-mini, ...)',
  env: ['OPENAI_API_KEY', 'OPENAI_BASE_URL?'],
  create: ({ model }) =>
    createChatCompletionsLLM({
      name: 'openai',
      baseUrl: env('OPENAI_BASE_URL', 'https://api.openai.com/v1')!,
      apiKey: requireEnv('OPENAI_API_KEY', 'нужен для LLM_PROVIDER=openai'),
      model: model ?? 'gpt-4o-mini',
      maxTokensField: 'max_completion_tokens',
    }),
};
