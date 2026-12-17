/**
 * Регистрация слеш-команд.
 *   DISCORD_GUILD_ID задан  → команды на одном сервере (появляются мгновенно, удобно для разработки)
 *   DISCORD_GUILD_ID пуст   → глобальные команды (на всех серверах, распространение до ~1 часа)
 */
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
import { REST, Routes } from 'discord.js';
import { commands } from './commands/index.js';
import { requireEnv, env } from './config.js';

const token = requireEnv('DISCORD_TOKEN');
const clientId = requireEnv('DISCORD_CLIENT_ID', 'Application ID из Developer Portal');
const guildId = env('DISCORD_GUILD_ID');

const rest = new REST({ version: '10' }).setToken(token);
const body = commands.map((c) => c.data.toJSON());
const route = guildId ? Routes.applicationGuildCommands(clientId, guildId) : Routes.applicationCommands(clientId);

const result = (await rest.put(route, { body })) as unknown[];
console.log(`✅ Зарегистрировано ${result.length} команд ${guildId ? `на сервере ${guildId}` : 'глобально'}: ${commands.map((c) => '/' + c.data.name).join(' ')}`);
