import { readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { AppConfig } from '../config.js';
import type {
  LLMDefinition,
  LLMProvider,
  ProviderDefinition,
  ProviderKind,
  STTDefinition,
  STTProvider,
  TTSDefinition,
  TTSProvider,
} from './types.js';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Автообнаружение адаптеров: любой файл в providers/{stt,llm,tts}/,
 * экспортирующий `provider` (ProviderDefinition), регистрируется автоматически.
 * Новый провайдер = новый файл, больше ничего править не нужно.
 */
export async function discoverProviders(): Promise<Map<string, ProviderDefinition>> {
  const defs = new Map<string, ProviderDefinition>();
  for (const kind of ['stt', 'llm', 'tts'] as ProviderKind[]) {
    const dir = join(here, kind);
    const files = (await readdir(dir)).filter((f) => /\.(js|ts|mjs)$/.test(f) && !f.endsWith('.d.ts'));
    for (const file of files.sort()) {
      const mod = (await import(pathToFileURL(join(dir, file)).href)) as { provider?: ProviderDefinition };
      const def = mod.provider;
      if (!def) continue;
      if (def.kind !== kind) throw new Error(`providers/${kind}/${file}: kind='${def.kind}', ожидался '${kind}'`);
      defs.set(`${kind}:${def.id}`, def);
    }
  }
  return defs;
}

export interface ProviderSet {
  stt: STTProvider;
  llm: LLMProvider;
  tts: TTSProvider;
}

function pick<T extends ProviderDefinition>(defs: Map<string, ProviderDefinition>, kind: ProviderKind, id: string): T {
  const def = defs.get(`${kind}:${id}`);
  if (!def) {
    const available = [...defs.values()].filter((d) => d.kind === kind).map((d) => d.id);
    throw new Error(`Неизвестный ${kind.toUpperCase()}_PROVIDER='${id}'. Доступно: ${available.join(', ')}`);
  }
  return def as T;
}

export async function createProviders(config: AppConfig, defs?: Map<string, ProviderDefinition>): Promise<ProviderSet> {
  const all = defs ?? (await discoverProviders());
  return {
    stt: pick<STTDefinition>(all, 'stt', config.STT_PROVIDER).create({ model: config.STT_MODEL }),
    llm: pick<LLMDefinition>(all, 'llm', config.LLM_PROVIDER).create({ model: config.LLM_MODEL }),
    tts: pick<TTSDefinition>(all, 'tts', config.TTS_PROVIDER).create({ model: config.TTS_MODEL, voice: config.TTS_VOICE }),
  };
}
