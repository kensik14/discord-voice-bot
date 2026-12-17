import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { encodeWav, rms, stereo48kToMono16k } from '../src/audio/wav.js';
import { ConversationMemory } from '../src/memory.js';
import { normalizeAlternation } from '../src/providers/http.js';
import { cleanForSpeech, containsWakeWord, isLikelyHallucination } from '../src/text.js';
import { loadConfig } from '../src/config.js';
import { commands } from '../src/commands/index.js';
import { createProviders, discoverProviders } from '../src/providers/registry.js';

describe('audio', () => {
  it('stereo48k → mono16k: длина и значения', () => {
    const pcm = Buffer.alloc(6 * 4);
    for (let i = 0; i < 6; i++) {
      pcm.writeInt16LE(1000, i * 4);
      pcm.writeInt16LE(3000, i * 4 + 2);
    }
    const mono = stereo48kToMono16k(pcm);
    assert.equal(mono.length, 4);
    assert.equal(mono.readInt16LE(0), 2000);
    assert.equal(rms(mono), 2000);
  });
  it('WAV-заголовок корректный', () => {
    const wav = encodeWav(Buffer.alloc(320), 16000, 1);
    assert.equal(wav.length, 364);
    assert.equal(wav.readUInt32LE(4), 356);
    assert.equal(wav.readUInt32LE(28), 32000);
    assert.equal(wav.readUInt32LE(40), 320);
  });
});

describe('memory', () => {
  it('ограничение длины и история начинается с user', () => {
    const m = new ConversationMemory(3);
    m.add('user', 'a');
    m.add('assistant', 'b');
    m.add('user', 'c');
    m.add('assistant', 'd');
    const s = m.snapshot();
    assert.ok(s.length <= 3);
    assert.equal(s[0]!.role, 'user');
    m.clear();
    assert.equal(m.size, 0);
  });
  it('normalizeAlternation склеивает подряд идущие роли', () => {
    assert.deepEqual(
      normalizeAlternation([
        { role: 'assistant', content: 'x' },
        { role: 'user', content: 'a' },
        { role: 'user', content: 'b' },
        { role: 'assistant', content: 'c' },
      ]),
      [
        { role: 'user', content: 'a\nb' },
        { role: 'assistant', content: 'c' },
      ],
    );
  });
});

describe('text', () => {
  it('cleanForSpeech', () => {
    assert.equal(cleanForSpeech('## Привет!\n- **раз** [ссылка](http://x.y) 🎉 https://a.b'), 'Привет! раз ссылка');
  });
  it('hallucinations / wake word', () => {
    assert.ok(isLikelyHallucination('Субтитры сделал DimaTorzok'));
    assert.ok(!isLikelyHallucination('Какая погода завтра?'));
    assert.ok(containsWakeWord('Эй, Бот, привет', 'бот'));
    assert.ok(containsWakeWord('что угодно', undefined));
  });
});

describe('config', () => {
  it('дефолты и парсинг', () => {
    const c = loadConfig({ SILENCE_MS: '1200', BARGE_IN: 'false', LLM_TEMPERATURE: '0.5' } as NodeJS.ProcessEnv);
    assert.equal(c.SILENCE_MS, 1200);
    assert.equal(c.BARGE_IN, false);
    assert.equal(c.LLM_TEMPERATURE, 0.5);
    assert.equal(c.STT_PROVIDER, 'openai');
    assert.equal(c.HISTORY_MAX_MESSAGES, 20);
  });
  it('ошибка на некорректном числе', () => {
    assert.throws(() => loadConfig({ SILENCE_MS: 'abc' } as NodeJS.ProcessEnv), /SILENCE_MS/);
  });
});

describe('commands', () => {
  it('слеш-команды валидны', () => {
    const names = commands.map((c) => (c.data.toJSON() as { name: string }).name);
    assert.deepEqual(names, ['join', 'leave', 'reset', 'status', 'say', 'stop']);
    for (const c of commands) {
      const j = c.data.toJSON() as { description: string };
      assert.ok(j.description.length > 0 && j.description.length <= 100);
    }
  });
});

describe('registry', () => {
  it('автообнаружение всех адаптеров', async () => {
    const defs = await discoverProviders();
    const ids = [...defs.keys()].sort();
    assert.deepEqual(ids, [
      'llm:anthropic', 'llm:gemini', 'llm:openai', 'llm:openai-compatible',
      'stt:deepgram', 'stt:groq', 'stt:openai', 'stt:openai-compatible',
      'tts:elevenlabs', 'tts:openai', 'tts:openai-compatible',
    ]);
  });
  it('создаёт выбранные провайдеры и понятно ругается на неизвестный', async () => {
    process.env.GROQ_API_KEY = 'x';
    process.env.ANTHROPIC_API_KEY = 'x';
    process.env.ELEVENLABS_API_KEY = 'x';
    const p = await createProviders(loadConfig({ STT_PROVIDER: 'groq', LLM_PROVIDER: 'anthropic', TTS_PROVIDER: 'elevenlabs' } as NodeJS.ProcessEnv));
    assert.equal(p.stt.model, 'whisper-large-v3-turbo');
    assert.equal(p.llm.model, 'claude-haiku-4-5');
    assert.equal(p.tts.model, 'eleven_flash_v2_5');
    await assert.rejects(createProviders(loadConfig({ STT_PROVIDER: 'nope' } as NodeJS.ProcessEnv)), /Доступно: deepgram, groq, openai/);
  });
});
