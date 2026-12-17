import { generateDependencyReport } from '@discordjs/voice';
import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { commandMap } from './commands/index.js';
import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import { createProviders } from './providers/registry.js';
import { SessionManager } from './voice/manager.js';

const log = createLogger('bot');
const config = loadConfig();
if (!config.DISCORD_TOKEN) throw new Error('Не задан DISCORD_TOKEN в .env');

const providers = await createProviders(config);
log.info(`STT=${providers.stt.name}/${providers.stt.model}  LLM=${providers.llm.name}/${providers.llm.model}  TTS=${providers.tts.name}/${providers.tts.model} (${providers.tts.voice})`);
if (config.DEBUG_VOICE) log.info('\n' + generateDependencyReport());

const manager = new SessionManager(providers, config);

const client = new Client({
  // Привилегированные intents не нужны: только серверы и голосовые состояния
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

client.once(Events.ClientReady, (c) => {
  log.info(`Вошёл как ${c.user.tag}. Серверов: ${c.guilds.cache.size}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (!interaction.inCachedGuild()) {
    if (interaction.isRepliable()) await interaction.reply({ content: 'Команды работают только на сервере.', flags: MessageFlags.Ephemeral });
    return;
  }
  const cmd = commandMap.get(interaction.commandName);
  if (!cmd) return;
  try {
    await cmd.execute(interaction, manager);
  } catch (err) {
    log.error(`/${interaction.commandName}:`, err);
    const msg = { content: `❌ ${(err as Error).message}`, flags: MessageFlags.Ephemeral } as const;
    if (interaction.deferred || interaction.replied) await interaction.followUp(msg).catch(() => {});
    else await interaction.reply(msg).catch(() => {});
  }
});

// Автовыход, когда в канале не осталось людей
const emptySince = new Map<string, number>();
if (config.AUTO_LEAVE_SEC > 0) {
  setInterval(() => {
    for (const s of manager.all()) {
      const humans = s.channel.members.filter((m) => !m.user.bot).size;
      if (humans > 0) {
        emptySince.delete(s.guild.id);
        continue;
      }
      const since = emptySince.get(s.guild.id) ?? Date.now();
      emptySince.set(s.guild.id, since);
      if (Date.now() - since >= config.AUTO_LEAVE_SEC * 1000) {
        log.info(`в канале ${s.channel.name} никого нет — выхожу`);
        emptySince.delete(s.guild.id);
        manager.leave(s.guild.id);
      }
    }
  }, 15_000).unref();
}

const shutdown = (sig: string) => {
  log.info(`${sig}: выключаюсь`);
  manager.destroyAll();
  void client.destroy().finally(() => process.exit(0));
};
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (err) => log.error('unhandledRejection:', err));

await client.login(config.DISCORD_TOKEN);
