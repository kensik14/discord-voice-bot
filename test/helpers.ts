import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import type { AudioResource } from '@discordjs/voice';
import type { ChatMessage, ChatOptions, LLMProvider, STTProvider, TTSProvider, AudioInput, TTSAudio } from '../src/providers/types.js';

const require = createRequire(import.meta.url);
export const ffmpegPath: string = (() => {
  try {
    return (require('ffmpeg-static') as string | null) ?? 'ffmpeg';
  } catch {
    return 'ffmpeg'; // системный ffmpeg из PATH
  }
})();

/** Синус, PCM s16le 48 кГц стерео — как после декодирования голоса из Discord. */
export function sinePcm(ms: number, amplitude = 8000, freq = 440): Buffer {
  const frames = Math.round((48000 * ms) / 1000);
  const buf = Buffer.alloc(frames * 4);
  for (let i = 0; i < frames; i++) {
    const v = Math.round(amplitude * Math.sin((2 * Math.PI * freq * i) / 48000));
    buf.writeInt16LE(v, i * 4);
    buf.writeInt16LE(v, i * 4 + 2);
  }
  return buf;
}

/** Настоящий Ogg/Opus, сгенерированный ffmpeg (то, что возвращает OpenAI TTS с response_format=opus). */
export function oggOpusSample(seconds = 1): Buffer {
  return execFileSync(ffmpegPath, [
    '-hide_banner', '-loglevel', 'error',
    '-f', 'lavfi', '-i', `sine=frequency=330:duration=${seconds}`,
    '-c:a', 'libopus', '-ar', '48000', '-ac', '2', '-f', 'ogg', 'pipe:1',
  ]);
}

export class MockSTT implements STTProvider {
  name = 'mock-stt';
  model = 'mock';
  calls: AudioInput[] = [];
  constructor(public text = 'Привет, как дела?') {}
  async transcribe(audio: AudioInput) {
    this.calls.push(audio);
    return this.text;
  }
}

export class MockLLM implements LLMProvider {
  name = 'mock-llm';
  model = 'mock';
  calls: Array<{ messages: ChatMessage[]; opts: ChatOptions }> = [];
  constructor(public reply: string | ((m: ChatMessage[]) => string) = '**Отлично**, Дима! 😀 Как сам?') {}
  async chat(messages: ChatMessage[], opts: ChatOptions) {
    this.calls.push({ messages, opts });
    if (opts.signal?.aborted) throw new Error('aborted');
    return typeof this.reply === 'function' ? this.reply(messages) : this.reply;
  }
}

export class MockTTS implements TTSProvider {
  name = 'mock-tts';
  model = 'mock';
  voice = 'mock';
  texts: string[] = [];
  constructor(private make: () => TTSAudio = () => ({ stream: Readable.from([oggOpusSample()]), format: 'ogg_opus' })) {}
  async synthesize(text: string) {
    this.texts.push(text);
    return this.make();
  }
}

/** Читает первые N Opus-пакетов из AudioResource — ровно то, что плеер отправит в Discord. */
export async function readOpusPackets(resource: AudioResource, n: number, timeoutMs = 10000): Promise<Buffer[]> {
  const out: Buffer[] = [];
  const deadline = Date.now() + timeoutMs;
  const stream = resource.playStream;
  while (out.length < n) {
    const chunk = stream.read() as Buffer | null;
    if (chunk) {
      out.push(chunk);
      continue;
    }
    if (stream.readableEnded) break;
    if (Date.now() > deadline) throw new Error('таймаут чтения аудио');
    await new Promise((r) => setTimeout(r, 20));
  }
  return out;
}
