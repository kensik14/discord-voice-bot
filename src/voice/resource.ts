import { createAudioResource, StreamType, type AudioResource } from '@discordjs/voice';
import type { TTSAudio } from '../providers/types.js';

/**
 * Поток TTS → AudioResource для плеера Discord.
 * Ogg/Opus проигрывается как есть (демультиплексируется без перекодирования),
 * остальное (mp3/wav/…) перекодируется через ffmpeg (prism-media найдёт ffmpeg-static или системный).
 * Если задана громкость — включается inlineVolume (это всегда требует перекодирования).
 */
export function toAudioResource(audio: TTSAudio, opts: { volume?: number } = {}): AudioResource {
  const inlineVolume = opts.volume !== undefined && opts.volume !== 1;
  const resource = createAudioResource(audio.stream, {
    inputType: audio.format === 'ogg_opus' && !inlineVolume ? StreamType.OggOpus : StreamType.Arbitrary,
    inlineVolume,
  });
  if (inlineVolume) resource.volume?.setVolume(opts.volume!);
  return resource;
}
