import type { Readable } from 'node:stream';

/** Аудио для распознавания: готовый WAV (mono, 16 кГц, s16le). */
export interface AudioInput {
  wav: Buffer;
  sampleRate: number;
  durationMs: number;
}

export interface TranscribeOptions {
  language?: string;
  prompt?: string;
  signal?: AbortSignal;
}

export interface STTProvider {
  readonly name: string;
  readonly model: string;
  transcribe(audio: AudioInput, opts?: TranscribeOptions): Promise<string>;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  system: string;
  maxTokens: number;
  temperature?: number;
  signal?: AbortSignal;
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  chat(messages: ChatMessage[], opts: ChatOptions): Promise<string>;
}

/**
 * Формат аудиопотока от TTS:
 *  - 'ogg_opus' — Ogg/Opus, проигрывается без перекодирования (без ffmpeg);
 *  - 'arbitrary' — любой формат (mp3, wav, ...), перекодируется через ffmpeg.
 */
export type TTSFormat = 'ogg_opus' | 'arbitrary';

export interface TTSAudio {
  stream: Readable;
  format: TTSFormat;
}

export interface SynthesizeOptions {
  signal?: AbortSignal;
}

export interface TTSProvider {
  readonly name: string;
  readonly model: string;
  readonly voice: string;
  synthesize(text: string, opts?: SynthesizeOptions): Promise<TTSAudio>;
}

export type ProviderKind = 'stt' | 'llm' | 'tts';

/** То, что приходит в фабрику адаптера. Ключи адаптер читает из env сам. */
export interface ProviderInit {
  /** Модель из STT_MODEL / LLM_MODEL / TTS_MODEL, или undefined → дефолт адаптера. */
  model?: string;
  /** Голос из TTS_VOICE (только для TTS). */
  voice?: string;
}

interface BaseDefinition {
  /** Значение для STT_PROVIDER / LLM_PROVIDER / TTS_PROVIDER. */
  id: string;
  /** Короткое описание для /status и README. */
  description: string;
  /** Какие переменные окружения нужны (для подсказок и doctor). */
  env: string[];
}

export interface STTDefinition extends BaseDefinition {
  kind: 'stt';
  create(init: ProviderInit): STTProvider;
}
export interface LLMDefinition extends BaseDefinition {
  kind: 'llm';
  create(init: ProviderInit): LLMProvider;
}
export interface TTSDefinition extends BaseDefinition {
  kind: 'tts';
  create(init: ProviderInit): TTSProvider;
}
export type ProviderDefinition = STTDefinition | LLMDefinition | TTSDefinition;
