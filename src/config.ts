import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import { z } from 'zod';

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === '' ? def : ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase())));

const int = (def: number, min = 0) =>
  z
    .string()
    .optional()
    .transform((v) => (v === undefined || v.trim() === '' ? def : Number.parseInt(v, 10)))
    .pipe(z.number().int().min(min));

const optStr = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : v.trim()));

const optNum = z
  .string()
  .optional()
  .transform((v) => (v === undefined || v.trim() === '' ? undefined : Number(v)))
  .pipe(z.number().finite().optional());

export const DEFAULT_SYSTEM_PROMPT = [
  'Ты — голосовой собеседник по имени {BOT_NAME} в голосовом канале Discord.',
  'Твои ответы озвучиваются синтезом речи, поэтому говори коротко (обычно 1–3 предложения), живо и разговорно.',
  'Никакого markdown, списков, эмодзи, ссылок и кода — только обычная устная речь.',
  'Реплики приходят в формате «Имя: текст»; в канале может быть несколько людей — обращайся по имени, когда это уместно.',
  'Распознавание речи иногда ошибается: если фраза бессмысленна — коротко переспроси.',
  'Если реплика явно адресована не тебе (люди говорят между собой), ответь ровно [SKIP].',
  'Отвечай на языке собеседника.',
].join(' ');

const schema = z.object({
  DISCORD_TOKEN: optStr,
  DISCORD_CLIENT_ID: optStr,
  DISCORD_GUILD_ID: optStr,

  BOT_NAME: z.string().default('Бот'),
  SYSTEM_PROMPT: optStr,

  STT_PROVIDER: z.string().default('openai'),
  STT_MODEL: optStr,
  STT_LANGUAGE: optStr,
  STT_PROMPT: optStr,

  LLM_PROVIDER: z.string().default('openai'),
  LLM_MODEL: optStr,
  LLM_MAX_TOKENS: int(300, 16),
  LLM_TEMPERATURE: optNum,

  TTS_PROVIDER: z.string().default('openai'),
  TTS_MODEL: optStr,
  TTS_VOICE: optStr,

  SILENCE_MS: int(800, 100),
  MIN_UTTERANCE_MS: int(400, 0),
  MAX_UTTERANCE_MS: int(30000, 1000),
  MIN_RMS: int(150, 0),
  BARGE_IN: bool(true),
  BARGE_IN_MIN_MS: int(600, 0),
  MAX_QUEUE: int(5, 1),
  HISTORY_MAX_MESSAGES: int(20, 2),
  WAKE_WORD: optStr,
  POST_TRANSCRIPTS: bool(true),
  AUTO_LEAVE_SEC: int(120, 0),
  TTS_VOLUME: optNum,

  DAVE_ENCRYPTION: bool(true),
  DEBUG_VOICE: bool(false),
});

export type AppConfig = z.infer<typeof schema> & { systemPrompt: string };

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Ошибка в .env:\n${issues}`);
  }
  const c = parsed.data;
  const systemPrompt = (c.SYSTEM_PROMPT ?? DEFAULT_SYSTEM_PROMPT).replaceAll('{BOT_NAME}', c.BOT_NAME);
  return { ...c, systemPrompt };
}

/** Читает переменную окружения; пустая строка = не задано. */
export function env(name: string, fallback?: string): string | undefined {
  const v = process.env[name];
  return v === undefined || v.trim() === '' ? fallback : v.trim();
}

/** Читает обязательную переменную окружения или бросает понятную ошибку. */
export function requireEnv(name: string, hint?: string): string {
  const v = env(name);
  if (!v) throw new Error(`Не задана переменная ${name}${hint ? ` (${hint})` : ''}`);
  return v;
}
