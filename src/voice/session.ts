import {
  AudioPlayerStatus,
  createAudioPlayer,
  EndBehaviorType,
  entersState,
  joinVoiceChannel,
  NoSubscriberBehavior,
  VoiceConnectionStatus,
  type AudioPlayer,
  type AudioPlayerState,
  type VoiceConnection,
} from '@discordjs/voice';
import type { Guild, SendableChannels, VoiceBasedChannel } from 'discord.js';
import type { AppConfig } from '../config.js';
import { createOpusDecoder } from '../audio/opus.js';
import { pcmDurationMs } from '../audio/wav.js';
import { createLogger } from '../logger.js';
import { VoicePipeline, type Utterance } from '../pipeline.js';
import type { TTSAudio } from '../providers/types.js';
import { toAudioResource } from './resource.js';

type Job =
  | { type: 'voice'; utterance: Utterance }
  | { type: 'text'; authorName: string; text: string; verbatim: boolean };

/**
 * Голосовая сессия одного сервера: подключение, приём речи, очередь ответов, barge-in.
 */
export class GuildVoiceSession {
  readonly connection: VoiceConnection;
  readonly player: AudioPlayer;
  private readonly log;
  private queue: Job[] = [];
  private processing = false;
  private currentAbort: AbortController | null = null;
  private destroyed = false;
  private bargeTimers = new Map<string, NodeJS.Timeout>();
  lastActivity = Date.now();
  stats = { utterances: 0, replies: 0, interrupts: 0, errors: 0 };

  constructor(
    readonly guild: Guild,
    readonly channel: VoiceBasedChannel,
    private textChannel: SendableChannels | null,
    readonly pipeline: VoicePipeline,
    private readonly config: AppConfig,
    private readonly onDestroyed: () => void,
  ) {
    this.log = createLogger(`voice:${guild.name}`);
    this.connection = joinVoiceChannel({
      channelId: channel.id,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: false, // иначе бот ничего не услышит
      selfMute: false,
      daveEncryption: config.DAVE_ENCRYPTION, // E2EE Discord (DAVE) — обязателен для войса с 2026 г.
      debug: config.DEBUG_VOICE,
    });
    this.player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
    this.connection.subscribe(this.player);
    this.wireConnection();
    this.wireReceiver();
    this.player.on('error', (err) => this.log.error('ошибка плеера:', err.message));
  }

  /** Ждём, пока соединение станет Ready (включая DAVE-рукопожатие). */
  async ready(timeoutMs = 20_000): Promise<void> {
    await entersState(this.connection, VoiceConnectionStatus.Ready, timeoutMs);
    this.log.info(`подключён к #${this.channel.name}`);
  }

  setTextChannel(ch: SendableChannels | null): void {
    this.textChannel = ch;
  }

  private wireConnection(): void {
    const c = this.connection;
    c.on(VoiceConnectionStatus.Disconnected, async () => {
      try {
        // Похоже на перемещение в другой канал или переподключение — ждём
        await Promise.race([
          entersState(c, VoiceConnectionStatus.Signalling, 5_000),
          entersState(c, VoiceConnectionStatus.Connecting, 5_000),
        ]);
      } catch {
        this.log.warn('соединение потеряно — выходим');
        this.destroy();
      }
    });
    c.on(VoiceConnectionStatus.Destroyed, () => this.cleanup());
    c.on('error', (err) => this.log.error('ошибка соединения:', err.message));
    if (this.config.DEBUG_VOICE) c.on('debug', (m) => this.log.debug(m));
  }

  private wireReceiver(): void {
    const speaking = this.connection.receiver.speaking;
    speaking.on('start', (userId: string) => {
      this.lastActivity = Date.now();
      void this.capture(userId);
      this.maybeBargeIn(userId);
    });
  }

  /** Подписка на аудио пользователя до паузы SILENCE_MS. */
  private async capture(userId: string): Promise<void> {
    const receiver = this.connection.receiver;
    if (receiver.subscriptions.has(userId)) return;
    const member = this.guild.members.cache.get(userId) ?? (await this.guild.members.fetch(userId).catch(() => null));
    if (member?.user.bot) return;
    if (receiver.subscriptions.has(userId)) return; // пока ждали fetch, могли подписаться

    const stream = receiver.subscribe(userId, {
      end: { behavior: EndBehaviorType.AfterSilence, duration: this.config.SILENCE_MS },
    });
    const decoder = createOpusDecoder();
    const chunks: Buffer[] = [];
    let bytes = 0;
    let badPackets = 0;
    const maxBytes = (this.config.MAX_UTTERANCE_MS / 1000) * 48000 * 4;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      const pcm = Buffer.concat(chunks, bytes);
      const ms = pcmDurationMs(pcm.length);
      this.log.debug(`фраза от ${userId}: ${ms.toFixed(0)}мс, битых пакетов ${badPackets}`);
      if (ms < this.config.MIN_UTTERANCE_MS) return;
      this.enqueue({
        type: 'voice',
        utterance: { pcm, speakerId: userId, speakerName: member?.displayName ?? `user-${userId.slice(-4)}` },
      });
    };

    stream.on('data', (packet: Buffer) => {
      try {
        const pcm = decoder.decode(packet);
        chunks.push(pcm);
        bytes += pcm.length;
      } catch {
        badPackets++;
      }
      if (bytes >= maxBytes) stream.destroy(); // слишком длинная фраза — режем
    });
    stream.once('end', finish);
    stream.once('close', finish);
    stream.once('error', (err) => {
      this.log.warn('ошибка приёма аудио:', err.message);
      finish();
    });
  }

  /** Barge-in: если пользователь говорит дольше BARGE_IN_MIN_MS во время ответа — замолкаем. */
  private maybeBargeIn(userId: string): void {
    if (!this.config.BARGE_IN || !this.isSpeaking()) return;
    if (this.guild.members.cache.get(userId)?.user.bot) return;
    clearTimeout(this.bargeTimers.get(userId));
    this.bargeTimers.set(
      userId,
      setTimeout(() => {
        this.bargeTimers.delete(userId);
        if (this.isSpeaking() && this.connection.receiver.speaking.users.has(userId)) {
          this.log.info(`barge-in: перебил ${userId}`);
          this.interrupt();
        }
      }, this.config.BARGE_IN_MIN_MS),
    );
  }

  isSpeaking(): boolean {
    const s = this.player.state.status;
    return s === AudioPlayerStatus.Playing || s === AudioPlayerStatus.Buffering;
  }

  /** Прервать текущий ответ (генерацию и воспроизведение). Очередь сохраняется. */
  interrupt(): void {
    if (this.currentAbort || this.isSpeaking()) this.stats.interrupts++;
    this.currentAbort?.abort();
    this.player.stop(true);
  }

  enqueue(job: Job): void {
    if (this.destroyed) return;
    this.queue.push(job);
    while (this.queue.length > this.config.MAX_QUEUE) {
      const dropped = this.queue.shift();
      this.log.warn('очередь переполнена, отбрасываю', dropped?.type);
    }
    void this.drain();
  }

  get queueLength(): number {
    return this.queue.length;
  }

  private async drain(): Promise<void> {
    if (this.processing) return;
    this.processing = true;
    try {
      while (!this.destroyed && this.queue.length) {
        const job = this.queue.shift()!;
        const ac = new AbortController();
        this.currentAbort = ac;
        try {
          await this.runJob(job, ac.signal);
        } catch (err) {
          if (ac.signal.aborted) {
            this.log.debug('задача прервана');
          } else {
            this.stats.errors++;
            this.log.error('ошибка обработки:', (err as Error).message);
            await this.post(`⚠️ Ошибка: ${(err as Error).message.slice(0, 300)}`);
          }
        } finally {
          this.currentAbort = null;
        }
      }
    } finally {
      this.processing = false;
    }
  }

  private async runJob(job: Job, signal: AbortSignal): Promise<void> {
    if (job.type === 'voice') {
      this.stats.utterances++;
      const r = await this.pipeline.handleUtterance(job.utterance, signal);
      if (r.status === 'skipped') {
        this.log.debug(`пропуск: ${r.reason}`);
        if (r.transcript && this.config.POST_TRANSCRIPTS && r.reason !== 'hallucination')
          await this.post(`🎙️ **${job.utterance.speakerName}:** ${r.transcript}`);
        return;
      }
      if (this.config.POST_TRANSCRIPTS)
        await this.post(`🎙️ **${job.utterance.speakerName}:** ${r.transcript}\n🤖 **${this.config.BOT_NAME}:** ${r.reply}`);
      this.log.info(`задержки: STT ${r.timings.sttMs} / LLM ${r.timings.llmMs} / TTS ${r.timings.ttsMs} мс`);
      await this.play(r.audio, signal);
      this.stats.replies++;
      return;
    }
    if (job.verbatim) {
      const { audio } = await this.pipeline.speak(job.text, signal);
      await this.play(audio, signal);
      return;
    }
    const r = await this.pipeline.respond(`${job.authorName} (текстом): ${job.text}`, signal);
    if (r.status === 'skipped') return;
    if (this.config.POST_TRANSCRIPTS) await this.post(`🤖 **${this.config.BOT_NAME}:** ${r.reply}`);
    await this.play(r.audio, signal);
    this.stats.replies++;
  }

  /** Проигрывает поток и ждёт окончания (или прерывания). Ответы не накладываются. */
  private play(audio: TTSAudio, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      audio.stream.destroy();
      return Promise.resolve();
    }
    const resource = toAudioResource(audio, { volume: this.config.TTS_VOLUME });
    return new Promise<void>((resolve) => {
      const done = () => {
        this.player.off('stateChange', onState);
        this.player.off('error', onError);
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
      const onState = (_old: AudioPlayerState, s: AudioPlayerState) => {
        if (s.status === AudioPlayerStatus.Idle) done();
      };
      const onError = () => done();
      const onAbort = () => {
        this.player.stop(true);
        audio.stream.destroy();
        done();
      };
      this.player.on('stateChange', onState);
      this.player.on('error', onError);
      signal.addEventListener('abort', onAbort, { once: true });
      this.player.play(resource);
    });
  }

  say(authorName: string, text: string, verbatim: boolean): void {
    this.lastActivity = Date.now();
    this.enqueue({ type: 'text', authorName, text, verbatim });
  }

  reset(): void {
    this.queue = [];
    this.interrupt();
    this.pipeline.memory.clear();
  }

  private async post(content: string): Promise<void> {
    if (!this.textChannel) return;
    try {
      await this.textChannel.send({ content: content.slice(0, 1900), allowedMentions: { parse: [] } });
    } catch (err) {
      this.log.debug('не удалось отправить в текстовый канал:', (err as Error).message);
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    if (this.connection.state.status !== VoiceConnectionStatus.Destroyed) this.connection.destroy();
    this.cleanup();
  }

  private cleanup(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.queue = [];
    this.currentAbort?.abort();
    this.player.stop(true);
    for (const t of this.bargeTimers.values()) clearTimeout(t);
    this.bargeTimers.clear();
    this.log.info('сессия завершена');
    this.onDestroyed();
  }
}
