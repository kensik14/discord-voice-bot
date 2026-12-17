import { createRequire } from 'node:module';
import { DISCORD_CHANNELS, DISCORD_SAMPLE_RATE } from './wav.js';

const require = createRequire(import.meta.url);

export interface OpusDecoderLike {
  decode(packet: Buffer): Buffer;
}

/**
 * Декодер Opus → PCM s16le 48 кГц стерео.
 * Предпочитает нативный @discordjs/opus, при его отсутствии — opusscript (WASM, медленнее).
 * Декодируем пакеты вручную (а не через поток prism-media), чтобы один битый пакет
 * не обрывал всю фразу.
 */
export function createOpusDecoder(): OpusDecoderLike {
  try {
    const { OpusEncoder } = require('@discordjs/opus') as typeof import('@discordjs/opus');
    const enc = new OpusEncoder(DISCORD_SAMPLE_RATE, DISCORD_CHANNELS);
    return { decode: (p) => enc.decode(p) };
  } catch {
    const OpusScript = require('opusscript');
    const enc = new OpusScript(DISCORD_SAMPLE_RATE, DISCORD_CHANNELS, OpusScript.Application.VOIP);
    return { decode: (p) => Buffer.from(enc.decode(p)) };
  }
}
