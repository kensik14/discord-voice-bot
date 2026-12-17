import type { Guild, SendableChannels, VoiceBasedChannel } from 'discord.js';
import type { AppConfig } from '../config.js';
import { ConversationMemory } from '../memory.js';
import { VoicePipeline } from '../pipeline.js';
import type { ProviderSet } from '../providers/registry.js';
import { GuildVoiceSession } from './session.js';

/** Хранит голосовые сессии и память диалога по серверам. Память переживает /leave → /join. */
export class SessionManager {
  private sessions = new Map<string, GuildVoiceSession>();
  private memories = new Map<string, ConversationMemory>();

  constructor(
    readonly providers: ProviderSet,
    readonly config: AppConfig,
  ) {}

  memory(guildId: string): ConversationMemory {
    let m = this.memories.get(guildId);
    if (!m) {
      m = new ConversationMemory(this.config.HISTORY_MAX_MESSAGES);
      this.memories.set(guildId, m);
    }
    return m;
  }

  get(guildId: string): GuildVoiceSession | undefined {
    return this.sessions.get(guildId);
  }

  all(): GuildVoiceSession[] {
    return [...this.sessions.values()];
  }

  async join(guild: Guild, channel: VoiceBasedChannel, textChannel: SendableChannels | null): Promise<GuildVoiceSession> {
    const existing = this.sessions.get(guild.id);
    if (existing && existing.channel.id === channel.id) {
      existing.setTextChannel(textChannel);
      return existing;
    }
    existing?.destroy();

    const pipeline = new VoicePipeline(this.providers, this.memory(guild.id), this.config);
    const session = new GuildVoiceSession(guild, channel, textChannel, pipeline, this.config, () => {
      if (this.sessions.get(guild.id) === session) this.sessions.delete(guild.id);
    });
    this.sessions.set(guild.id, session);
    try {
      await session.ready();
    } catch (err) {
      session.destroy();
      throw new Error(
        'Не удалось подключиться к голосовому каналу за 20 секунд. Проверьте права Connect/Speak и логи (DEBUG_VOICE=true).',
      );
    }
    return session;
  }

  leave(guildId: string): boolean {
    const s = this.sessions.get(guildId);
    if (!s) return false;
    s.destroy();
    return true;
  }

  destroyAll(): void {
    for (const s of this.sessions.values()) s.destroy();
  }
}
