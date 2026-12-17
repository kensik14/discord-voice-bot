/** Убирает из ответа LLM то, что плохо звучит голосом: markdown, ссылки, эмодзи. */
export function cleanForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_~#>|]+/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Типичные «галлюцинации» Whisper на тишине/шуме. */
const HALLUCINATIONS = [
  /^продолжение следует[.…!]*$/i,
  /субтитры (сделал|создавал|подготовил)/i,
  /редактор субтитров/i,
  /^спасибо за просмотр[.…!]*$/i,
  /^thank(s| you) for watching[.!]?$/i,
  /^(you|bye\.?)$/i,
  /amara\.org/i,
  /^[.\s…,!?-]*$/,
];

export function isLikelyHallucination(text: string): boolean {
  const t = text.trim();
  return HALLUCINATIONS.some((re) => re.test(t));
}

export function containsWakeWord(text: string, wakeWord: string | undefined): boolean {
  if (!wakeWord) return true;
  const words = wakeWord
    .split(',')
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  const t = text.toLowerCase();
  return words.some((w) => t.includes(w));
}

export const SKIP_TOKEN = '[SKIP]';
