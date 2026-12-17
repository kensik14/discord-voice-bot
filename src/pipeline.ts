import type { AppConfig } from './config.js';
import { encodeWav, pcmDurationMs, rms, stereo48kToMono16k } from './audio/wav.js';
import { createLogger } from './logger.js';
import { ConversationMemory } from './memory.js';
import type { ProviderSet } from './providers/registry.js';
import type { TTSAudio } from './providers/types.js';
import { cleanForSpeech, containsWakeWord, isLikelyHallucination, SKIP_TOKEN } from './text.js';

const log = createLogger('pipeline');

export type PipelineSettings = Pick<
  AppConfig,
  'systemPrompt' | 'LLM_MAX_TOKENS' | 'LLM_TEMPERATURE' | 'STT_LANGUAGE' | 'STT_PROMPT' | 'MIN_UTTERANCE_MS' | 'MIN_RMS' | 'WAKE_WORD'
>;

export interface Utterance {
  /** PCM s16le 48 кГц стерео — как отдаёт Discord после декодирования Opus. */
  pcm: Buffer;
  speakerId: string;
  speakerName: string;
}

export type SkipReason = 'too_short' | 'too_quiet' | 'empty_transcript' | 'hallucination' | 'no_wake_word' | 'llm_skip' | 'empty_reply';

export type PipelineResult =
  | { status: 'skipped'; reason: SkipReason; transcript?: string; reply?: string }
  | { status: 'ok'; transcript: string; reply: string; audio: TTSAudio; timings: Timings };

export interface Timings {
  sttMs: number;
  llmMs: number;
  ttsMs: number;
}

/**
 * Ядро без привязки к Discord: аудио → STT → LLM (с памятью) → TTS → поток для плеера.
 * Тестируется с моками провайдеров (см. test/pipeline.test.ts).
 */
export class VoicePipeline {
  constructor(
    public readonly providers: ProviderSet,
    public readonly memory: ConversationMemory,
    private readonly settings: PipelineSettings,
  ) {}

  async handleUtterance(u: Utterance, signal?: AbortSignal): Promise<PipelineResult> {
    const durationMs = pcmDurationMs(u.pcm.length);
    if (durationMs < this.settings.MIN_UTTERANCE_MS) return { status: 'skipped', reason: 'too_short' };

    const mono = stereo48kToMono16k(u.pcm);
    const level = rms(mono);
    if (level < this.settings.MIN_RMS) {
      log.debug(`тихий фрагмент от ${u.speakerName}: rms=${level.toFixed(0)}`);
      return { status: 'skipped', reason: 'too_quiet' };
    }

    const t0 = Date.now();
    const transcript = await this.providers.stt.transcribe(
      { wav: encodeWav(mono, 16000, 1), sampleRate: 16000, durationMs },
      { language: this.settings.STT_LANGUAGE, prompt: this.settings.STT_PROMPT, signal },
    );
    const sttMs = Date.now() - t0;
    log.info(`STT ${sttMs}мс ${u.speakerName}: «${transcript}»`);

    if (!transcript) return { status: 'skipped', reason: 'empty_transcript' };
    if (isLikelyHallucination(transcript)) return { status: 'skipped', reason: 'hallucination', transcript };
    if (!containsWakeWord(transcript, this.settings.WAKE_WORD)) return { status: 'skipped', reason: 'no_wake_word', transcript };

    const r = await this.respond(`${u.speakerName}: ${transcript}`, signal);
    if (r.status === 'skipped') return { ...r, transcript };
    return { status: 'ok', transcript, reply: r.reply, audio: r.audio, timings: { sttMs, ...r.timings } };
  }

  /** Текстовая реплика (например, /say) → LLM → TTS. */
  async respond(
    userLine: string,
    signal?: AbortSignal,
  ): Promise<
    | { status: 'skipped'; reason: SkipReason; reply?: string }
    | { status: 'ok'; reply: string; audio: TTSAudio; timings: Omit<Timings, 'sttMs'> }
  > {
    this.memory.add('user', userLine);
    const t1 = Date.now();
    const raw = await this.providers.llm.chat(this.memory.snapshot(), {
      system: this.settings.systemPrompt,
      maxTokens: this.settings.LLM_MAX_TOKENS,
      temperature: this.settings.LLM_TEMPERATURE,
      signal,
    });
    const llmMs = Date.now() - t1;
    log.info(`LLM ${llmMs}мс: «${raw}»`);

    if (raw.trim().toUpperCase().startsWith(SKIP_TOKEN)) return { status: 'skipped', reason: 'llm_skip', reply: raw };
    const reply = cleanForSpeech(raw);
    if (!reply) return { status: 'skipped', reason: 'empty_reply', reply: raw };
    this.memory.add('assistant', reply);

    const audio = await this.speak(reply, signal);
    return { status: 'ok', reply, audio: audio.audio, timings: { llmMs, ttsMs: audio.ttsMs } };
  }

  /** Просто озвучить текст, без LLM. */
  async speak(text: string, signal?: AbortSignal): Promise<{ audio: TTSAudio; ttsMs: number }> {
    const t2 = Date.now();
    const audio = await this.providers.tts.synthesize(text, { signal });
    const ttsMs = Date.now() - t2;
    log.debug(`TTS (до первых байт) ${ttsMs}мс`);
    return { audio, ttsMs };
  }
}
