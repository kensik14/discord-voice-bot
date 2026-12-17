/** Самопроверка окружения: зависимости голоса, ffmpeg, DAVE, конфиг и провайдеры (без Discord). */
import { generateDependencyReport } from '@discordjs/voice';
import { loadConfig } from './config.js';
import { createProviders, discoverProviders } from './providers/registry.js';

console.log(generateDependencyReport());
const defs = await discoverProviders();
console.log('Доступные провайдеры:');
for (const d of defs.values()) console.log(`  ${d.kind.toUpperCase().padEnd(3)} ${d.id.padEnd(18)} ${d.description}  [env: ${d.env.join(', ')}]`);

try {
  const config = loadConfig();
  const p = await createProviders(config, defs);
  console.log(`\n✅ Конфиг OK: STT=${p.stt.name}/${p.stt.model}  LLM=${p.llm.name}/${p.llm.model}  TTS=${p.tts.name}/${p.tts.model}/${p.tts.voice}`);
  if (!config.DISCORD_TOKEN) console.log('⚠️  DISCORD_TOKEN не задан');
  if (!config.DISCORD_CLIENT_ID) console.log('⚠️  DISCORD_CLIENT_ID не задан (нужен для регистрации команд)');
} catch (err) {
  console.log(`\n❌ ${(err as Error).message}`);
  process.exitCode = 1;
}
