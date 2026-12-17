import { env, requireEnv } from '../../config.js';
import { normalizeAlternation, requestJson } from '../http.js';
import type { LLMDefinition } from '../types.js';

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
}

export const provider: LLMDefinition = {
  kind: 'llm',
  id: 'gemini',
  description: 'Google Gemini API (gemini-2.5-flash, gemini-2.5-flash-lite, ...)',
  env: ['GEMINI_API_KEY', 'GEMINI_THINKING_BUDGET?'],
  create: ({ model }) => {
    const apiKey = requireEnv('GEMINI_API_KEY', 'нужен для LLM_PROVIDER=gemini (ключ из Google AI Studio)');
    const m = model ?? 'gemini-2.5-flash';
    // Для голоса «размышления» только добавляют задержку. 0 = выключить (поддерживают flash-модели).
    // Оставьте пустым, если модель не позволяет отключить thinking.
    const thinking = env('GEMINI_THINKING_BUDGET', '0');
    return {
      name: 'gemini',
      model: m,
      async chat(messages, o) {
        const generationConfig: Record<string, unknown> = { maxOutputTokens: o.maxTokens };
        if (o.temperature !== undefined) generationConfig.temperature = o.temperature;
        if (thinking !== undefined && thinking !== 'auto') generationConfig.thinkingConfig = { thinkingBudget: Number(thinking) };
        const body = {
          systemInstruction: { parts: [{ text: o.system }] },
          contents: normalizeAlternation(messages).map((msg) => ({
            role: msg.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: msg.content }],
          })),
          generationConfig,
        };
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
        const data = await requestJson<GeminiResponse>('gemini', url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: JSON.stringify(body),
          signal: o.signal,
        });
        return (data.candidates?.[0]?.content?.parts ?? [])
          .filter((p) => !p.thought)
          .map((p) => p.text ?? '')
          .join('')
          .trim();
      },
    };
  },
};
