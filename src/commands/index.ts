import {
  ChannelType,
  EmbedBuilder,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type GuildMember,
  type VoiceBasedChannel,
} from 'discord.js';
import type { SessionManager } from '../voice/manager.js';

export interface Command {
  data: { name: string; toJSON(): unknown };
  execute(i: ChatInputCommandInteraction<'cached'>, mgr: SessionManager): Promise<void>;
}

const join: Command = {
  data: new SlashCommandBuilder()
    .setName('join')
    .setDescription('Позвать бота в ваш голосовой канал')
    .setContexts(InteractionContextType.Guild)
    .addChannelOption((o) =>
      o
        .setName('channel')
        .setDescription('Голосовой канал (по умолчанию — тот, где вы сейчас)')
        .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice),
    ),
  async execute(i, mgr) {
    const member = i.member as GuildMember;
    const channel = (i.options.getChannel('channel') as VoiceBasedChannel | null) ?? member.voice.channel;
    if (!channel) {
      await i.reply({ content: 'Сначала зайдите в голосовой канал (или укажите канал в опции).', flags: MessageFlags.Ephemeral });
      return;
    }
    const me = i.guild.members.me;
    const perms = me ? channel.permissionsFor(me) : null;
    if (!perms?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
      await i.reply({ content: `У меня нет прав View Channel / Connect / Speak в <#${channel.id}>.`, flags: MessageFlags.Ephemeral });
      return;
    }
    await i.deferReply();
    try {
      const text = i.channel?.isSendable() ? i.channel : null;
      await mgr.join(i.guild, channel, text);
      const p = mgr.providers;
      await i.editReply(
        `🎧 Я в <#${channel.id}>. Просто говорите — отвечу голосом.` +
          (mgr.config.WAKE_WORD ? ` Обращайтесь ко мне со словом «${mgr.config.WAKE_WORD}».` : '') +
          `\n-# STT: ${p.stt.name}/${p.stt.model} · LLM: ${p.llm.name}/${p.llm.model} · TTS: ${p.tts.name}/${p.tts.model}`,
      );
    } catch (err) {
      await i.editReply(`❌ ${(err as Error).message}`);
    }
  },
};

const leave: Command = {
  data: new SlashCommandBuilder().setName('leave').setDescription('Выгнать бота из голосового канала').setContexts(InteractionContextType.Guild),
  async execute(i, mgr) {
    const ok = mgr.leave(i.guildId);
    await i.reply(ok ? '👋 Вышел из голосового канала.' : 'Я и так не в голосовом канале.');
  },
};

const reset: Command = {
  data: new SlashCommandBuilder().setName('reset').setDescription('Очистить память диалога на этом сервере').setContexts(InteractionContextType.Guild),
  async execute(i, mgr) {
    const s = mgr.get(i.guildId);
    if (s) s.reset();
    else mgr.memory(i.guildId).clear();
    await i.reply('🧹 Контекст очищен — начинаем с чистого листа.');
  },
};

const status: Command = {
  data: new SlashCommandBuilder().setName('status').setDescription('Текущие провайдеры, модели и состояние').setContexts(InteractionContextType.Guild),
  async execute(i, mgr) {
    const { stt, llm, tts } = mgr.providers;
    const c = mgr.config;
    const s = mgr.get(i.guildId);
    const embed = new EmbedBuilder()
      .setTitle(`${c.BOT_NAME} — статус`)
      .setColor(s ? 0x57f287 : 0x99aab5)
      .addFields(
        { name: '🎙️ STT (слух)', value: `${stt.name} · \`${stt.model}\`${c.STT_LANGUAGE ? ` · ${c.STT_LANGUAGE}` : ''}`, inline: false },
        { name: '🧠 LLM (мозг)', value: `${llm.name} · \`${llm.model}\` · max ${c.LLM_MAX_TOKENS} ток.`, inline: false },
        { name: '🔊 TTS (голос)', value: `${tts.name} · \`${tts.model}\` · голос \`${tts.voice}\``, inline: false },
        {
          name: 'Голосовой канал',
          value: s
            ? `<#${s.channel.id}> · ${s.isSpeaking() ? 'говорю' : 'слушаю'} · в очереди ${s.queueLength}\nфраз ${s.stats.utterances}, ответов ${s.stats.replies}, перебиваний ${s.stats.interrupts}, ошибок ${s.stats.errors}`
            : 'не подключён — /join',
          inline: false,
        },
        {
          name: 'Настройки',
          value: `тишина ${c.SILENCE_MS}мс · мин. фраза ${c.MIN_UTTERANCE_MS}мс · barge-in ${c.BARGE_IN ? 'вкл' : 'выкл'} · память ${mgr.memory(i.guildId).size}/${c.HISTORY_MAX_MESSAGES} · DAVE ${c.DAVE_ENCRYPTION ? 'вкл' : 'выкл'}${c.WAKE_WORD ? ` · слово-триггер «${c.WAKE_WORD}»` : ''}`,
          inline: false,
        },
      );
    await i.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};

const say: Command = {
  data: new SlashCommandBuilder()
    .setName('say')
    .setDescription('Написать боту текстом — он ответит голосом')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((o) => o.setName('text').setDescription('Ваше сообщение').setRequired(true).setMaxLength(1000))
    .addBooleanOption((o) => o.setName('verbatim').setDescription('Просто озвучить текст как есть, без ИИ-ответа')),
  async execute(i, mgr) {
    const s = mgr.get(i.guildId);
    if (!s) {
      await i.reply({ content: 'Я не в голосовом канале — сначала /join.', flags: MessageFlags.Ephemeral });
      return;
    }
    const text = i.options.getString('text', true);
    const verbatim = i.options.getBoolean('verbatim') ?? false;
    s.say((i.member as GuildMember).displayName, text, verbatim);
    await i.reply({ content: verbatim ? `🔊 Озвучиваю: ${text}` : `💬 ${text}`, allowedMentions: { parse: [] } });
  },
};

const stop: Command = {
  data: new SlashCommandBuilder().setName('stop').setDescription('Остановить текущий ответ бота').setContexts(InteractionContextType.Guild),
  async execute(i, mgr) {
    const s = mgr.get(i.guildId);
    s?.interrupt();
    await i.reply({ content: s ? '⏹️ Замолкаю.' : 'Я не в голосовом канале.', flags: MessageFlags.Ephemeral });
  },
};

export const commands: Command[] = [join, leave, reset, status, say, stop];
export const commandMap = new Map(commands.map((c) => [c.data.name, c]));
