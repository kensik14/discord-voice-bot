import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Readable } from 'node:stream';
import { VoicePipeline } from '../src/pipeline.js';
import { ConversationMemory } from '../src/memory.js';
import { DEFAULT_SYSTEM_PROMPT, loadConfig } from '../src/config.js';
import { encodeWav } from '../src/audio/wav.js';
import { createOpusDecoder } from '../src/audio/opus.js';
import { toAudioResource } from '../src/voice/resource.js';
import { MockLLM, MockSTT, MockTTS, readOpusPackets, sinePcm } from './helpers.js';

const baseConfig = loadConfig({ BOT_NAME: 'Робот' } as NodeJS.ProcessEnv);

function makePipeline(opts: { stt?: MockSTT; llm?: MockLLM; tts?: MockTTS; env?: Record<string, string> } = {}) {
  const config = loadConfig({ BOT_NAME: 'Робот', ...opts.env } as NodeJS.ProcessEnv);
  const stt = opts.stt ?? new MockSTT();
  const llm = opts.llm ?? new MockLLM();
  const tts = opts.tts ?? new MockTTS();
  const memory = new ConversationMemory(config.HISTORY_MAX_MESSAGES);
  return { pipeline: new VoicePipeline({ stt, llm, tts }, memory, config), stt, llm, tts, memory, config };
}

describe('pipeline: аудио → STT → LLM → TTS → плеер', () => {
  it('полный проход с моками и настоящим Opus-потоком для плеера', async () => {
    const { pipeline, stt, llm, tts, memory } = makePipeline();
    const r = await pipeline.handleUtterance({ pcm: sinePcm(1500), speakerId: '1', speakerName: 'Дима' });

    assert.equal(r.status, 'ok');
    if (r.status !== 'ok') return;

    // STT получил WAV моно 16 кГц нужной длины
    const input = stt.calls[0]!;
    assert.equal(input.wav.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(input.wav.subarray(8, 12).toString('ascii'), 'WAVE');
    assert.equal(input.wav.readUInt16LE(22), 1, 'mono');
    assert.equal(input.wav.readUInt32LE(24), 16000, '16 кГц');
    assert.equal(input.wav.length - 44, 16000 * 2 * 1.5, '1.5 c × 16 кГц × 2 байта');
    assert.ok(Math.abs(input.durationMs - 1500) < 1);

    // LLM получил системный промпт с именем бота и реплику с именем говорящего
    const call = llm.calls[0]!;
    assert.match(call.opts.system, /Робот/);
    assert.deepEqual(call.messages, [{ role: 'user', content: 'Дима: Привет, как дела?' }]);

    // Ответ очищен от markdown/эмодзи для озвучки
    assert.equal(r.reply, 'Отлично, Дима! Как сам?');
    assert.deepEqual(tts.texts, ['Отлично, Дима! Как сам?']);
    assert.equal(memory.size, 2);

    // TTS-поток превращается в AudioResource и отдаёт Opus-пакеты, которые декодируются обратно в PCM
    const resource = toAudioResource(r.audio);
    const packets = await readOpusPackets(resource, 10);
    assert.equal(packets.length, 10);
    const pcm = createOpusDecoder().decode(packets[5]!);
    assert.equal(pcm.length, 960 * 2 * 2, '20 мс стерео 48 кГц');
  });

  it('формат arbitrary (mp3/wav и т.п.) перекодируется через ffmpeg', async () => {
    const wav = encodeWav(sinePcm(800), 48000, 2);
    const tts = new MockTTS(() => ({ stream: Readable.from([wav]), format: 'arbitrary' }));
    const { pipeline } = makePipeline({ tts });
    const r = await pipeline.handleUtterance({ pcm: sinePcm(1000), speakerId: '1', speakerName: 'Аня' });
    assert.equal(r.status, 'ok');
    if (r.status !== 'ok') return;
    const packets = await readOpusPackets(toAudioResource(r.audio), 5);
    assert.equal(packets.length, 5);
    assert.equal(createOpusDecoder().decode(packets[2]!).length, 3840);
  });

  it('inlineVolume тоже работает (через ffmpeg)', async () => {
    const { pipeline } = makePipeline();
    const { audio } = await pipeline.speak('тест');
    const res = toAudioResource(audio, { volume: 0.5 });
    assert.ok(res.volume, 'есть регулятор громкости');
    const packets = await readOpusPackets(res, 3);
    assert.equal(packets.length, 3);
  });

  it('слишком короткие фрагменты отсекаются без вызова STT', async () => {
    const { pipeline, stt } = makePipeline();
    const r = await pipeline.handleUtterance({ pcm: sinePcm(200), speakerId: '1', speakerName: 'Дима' });
    assert.deepEqual(r, { status: 'skipped', reason: 'too_short' });
    assert.equal(stt.calls.length, 0);
  });

  it('тишина/шум ниже MIN_RMS отсекается без вызова STT', async () => {
    const { pipeline, stt } = makePipeline();
    const r = await pipeline.handleUtterance({ pcm: sinePcm(1000, 50), speakerId: '1', speakerName: 'Дима' });
    assert.equal(r.status, 'skipped');
    assert.equal(stt.calls.length, 0);
  });

  it('галлюцинации Whisper не доходят до LLM', async () => {
    const { pipeline, llm } = makePipeline({ stt: new MockSTT('Продолжение следует...') });
    const r = await pipeline.handleUtterance({ pcm: sinePcm(1000), speakerId: '1', speakerName: 'Дима' });
    assert.equal(r.status, 'skipped');
    assert.equal(llm.calls.length, 0);
  });

  it('WAKE_WORD: без слова-триггера бот молчит, со словом — отвечает', async () => {
    const env = { WAKE_WORD: 'робот, бот' };
    const a = makePipeline({ stt: new MockSTT('просто болтаем'), env });
    const r1 = await a.pipeline.handleUtterance({ pcm: sinePcm(1000), speakerId: '1', speakerName: 'Дима' });
    assert.equal(r1.status === 'skipped' && r1.reason, 'no_wake_word');
    const b = makePipeline({ stt: new MockSTT('Робот, который час?'), env });
    const r2 = await b.pipeline.handleUtterance({ pcm: sinePcm(1000), speakerId: '1', speakerName: 'Дима' });
    assert.equal(r2.status, 'ok');
  });

  it('[SKIP] от LLM → без озвучки, но реплика остаётся в памяти', async () => {
    const { pipeline, tts, memory } = makePipeline({ llm: new MockLLM('[SKIP]') });
    const r = await pipeline.handleUtterance({ pcm: sinePcm(1000), speakerId: '1', speakerName: 'Дима' });
    assert.equal(r.status === 'skipped' && r.reason, 'llm_skip');
    assert.equal(tts.texts.length, 0);
    assert.equal(memory.size, 1);
  });

  it('память: несколько говорящих, история передаётся в LLM', async () => {
    const llm = new MockLLM((m) => `ответ №${m.length}`);
    const stt = new MockSTT();
    const { pipeline } = makePipeline({ llm, stt });
    stt.text = 'Привет';
    await pipeline.handleUtterance({ pcm: sinePcm(1000), speakerId: '1', speakerName: 'Дима' });
    stt.text = 'А меня слышишь?';
    await pipeline.handleUtterance({ pcm: sinePcm(1000), speakerId: '2', speakerName: 'Аня' });
    assert.deepEqual(llm.calls[1]!.messages, [
      { role: 'user', content: 'Дима: Привет' },
      { role: 'assistant', content: 'ответ №1' },
      { role: 'user', content: 'Аня: А меня слышишь?' },
    ]);
  });

  it('отмена (barge-in) пробрасывается в провайдеры через AbortSignal', async () => {
    const { pipeline } = makePipeline();
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(pipeline.respond('Дима: стоп', ac.signal), /aborted/);
  });

  it('дефолтный системный промпт подставляет имя бота', () => {
    assert.ok(DEFAULT_SYSTEM_PROMPT.includes('{BOT_NAME}'));
    assert.ok(baseConfig.systemPrompt.includes('Робот'));
    assert.ok(!baseConfig.systemPrompt.includes('{BOT_NAME}'));
  });
});
