/** Discord отдаёт PCM s16le, 48 кГц, стерео. */
export const DISCORD_SAMPLE_RATE = 48000;
export const DISCORD_CHANNELS = 2;
export const BYTES_PER_SAMPLE = 2;

export function pcmDurationMs(bytes: number, sampleRate = DISCORD_SAMPLE_RATE, channels = DISCORD_CHANNELS): number {
  return (bytes / (sampleRate * channels * BYTES_PER_SAMPLE)) * 1000;
}

/**
 * Стерео 48 кГц → моно 16 кГц (s16le). Даунмикс + ресемплинг с усреднением по 3 сэмпла
 * (простой фильтр нижних частот; для речи более чем достаточно). Уменьшает размер в 6 раз.
 */
export function stereo48kToMono16k(pcm: Buffer): Buffer {
  const frames = Math.floor(pcm.length / 4); // 2 канала × 2 байта
  const outFrames = Math.floor(frames / 3);
  const out = Buffer.alloc(outFrames * 2);
  for (let i = 0; i < outFrames; i++) {
    let sum = 0;
    for (let k = 0; k < 3; k++) {
      const off = (i * 3 + k) * 4;
      sum += pcm.readInt16LE(off) + pcm.readInt16LE(off + 2);
    }
    const v = Math.round(sum / 6);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, v)), i * 2);
  }
  return out;
}

/** Среднеквадратичная громкость моно-PCM s16le (0..32767). */
export function rms(monoPcm: Buffer): number {
  const n = Math.floor(monoPcm.length / 2);
  if (n === 0) return 0;
  let acc = 0;
  for (let i = 0; i < n; i++) {
    const s = monoPcm.readInt16LE(i * 2);
    acc += s * s;
  }
  return Math.sqrt(acc / n);
}

/** Оборачивает PCM s16le в WAV-контейнер (RIFF). */
export function encodeWav(pcm: Buffer, sampleRate: number, channels: number): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * BYTES_PER_SAMPLE;
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // размер fmt-чанка
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(channels * BYTES_PER_SAMPLE, 32);
  header.writeUInt16LE(16, 34); // бит на сэмпл
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}
