import { env, requireEnv } from '../../config.js';
import { normalizeAlternation, requestJson } from '../http.js';
import type { LLMDefinition } from '../types.js';

interface AnthropicResponse {
  content?: Array<{ type: string; text?: string }>;
}

export const provider: LLMDefinition = {
  kind: 'llm',
  id: 'anthropic',
  description: 'Anthropic Claude Messages API (claude-haiku-4-5, claude-sonnet-4-5, ...)',
  env: ['ANTHROPIC_API_KEY'],
  create: ({ model }) => {
    const apiKey = requireEnv('ANTHROPIC_API_KEY', 'нужен для LLM_PROVIDER=anthropic');
    const baseUrl = env('ANTHROPIC_BASE_URL', 'https://api.anthropic.com')!.replace(/\/$/, '');
    const m = model ?? 'claude-haiku-4-5';
    return {
      name: 'anthropic',
      model: m,
      async chat(messages, o) {
        const body: Record<string, unknown> = {
          model: m,
          max_tokens: o.maxTokens,
          system: o.system,
          messages: normalizeAlternation(messages),
        };
        if (o.temperature !== undefined) body.temperature = o.temperature;
        const data = await requestJson<AnthropicResponse>('anthropic', `${baseUrl}/v1/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify(body),
          signal: o.signal,
        });
        return (data.content ?? [])
          .filter((c) => c.type === 'text')
          .map((c) => c.text ?? '')
          .join('')
          .trim();
      },
    };
  },
};
