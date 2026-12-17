/**
 * Проверка формата HTTP-запросов адаптеров на локальном фейковом сервере
 * (OpenAI-совместимый API и Anthropic). Реальные ключи не нужны.
 */
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';
import { encodeWav } from '../src/audio/wav.js';

interface Seen { url: string; headers: IncomingMessage['headers']; body: Buffer }
const seen: Seen[] = [];
let base = '';

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = Buffer.concat(chunks);
  seen.push({ url: req.url!, headers: req.headers, body });
  if (req.url!.startsWith('/nope')) { res.statusCode = 404; return res.end('model not found'); }
  if (req.url!.endsWith('/audio/transcriptions')) return res.end(JSON.stringify({ text: ' привет ' }));
  if (req.url!.endsWith('/chat/completions')) return res.end(JSON.stringify({ choices: [{ message: { content: 'Ответ' } }] }));
  if (req.url!.endsWith('/audio/speech')) { res.setHeader('content-type', 'audio/ogg'); return res.end(Buffer.from('OggS-fake')); }
  if (req.url!.endsWith('/v1/messages')) return res.end(JSON.stringify({ content: [{ type: 'text', text: 'Клод' }] }));
  res.statusCode = 404;
  res.end('not found');
});

before(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.OPENAI_API_KEY = 'sk-test';
  process.env.OPENAI_BASE_URL = `${base}/v1`;
  process.env.ANTHROPIC_API_KEY = 'ant-test';
  process.env.ANTHROPIC_BASE_URL = base;
  process.env.LLM_BASE_URL = `${base}/compat/v1`;
  process.env.TTS_INSTRUCTIONS = 'Говори дружелюбно';
});
after(() => server.close());

describe('адаптеры: формат запросов', () => {
  it('OpenAI STT: multipart с файлом, моделью и языком', async () => {
    const { provider } = await import('../src/providers/stt/openai.js');
    const stt = provider.create({});
    const text = await stt.transcribe({ wav: encodeWav(Buffer.alloc(3200), 16000, 1), sampleRate: 16000, durationMs: 100 }, { language: 'ru' });
    assert.equal(text, 'привет');
    const req = seen.at(-1)!;
    assert.equal(req.headers.authorization, 'Bearer sk-test');
    assert.match(String(req.headers['content-type']), /multipart\/form-data/);
    const b = req.body.toString('latin1');
    assert.match(b, /name="model"\r\n\r\ngpt-4o-mini-transcribe/);
    assert.match(b, /name="language"\r\n\r\nru/);
    assert.match(b, /filename="audio.wav"/);
    assert.ok(b.includes('RIFF'));
  });

  it('OpenAI LLM: system + история, max_completion_tokens', async () => {
    const { provider } = await import('../src/providers/llm/openai.js');
    const llm = provider.create({ model: 'gpt-test' });
    const out = await llm.chat([{ role: 'user', content: 'Дима: привет' }], { system: 'SYS', maxTokens: 123 });
    assert.equal(out, 'Ответ');
    const json = JSON.parse(seen.at(-1)!.body.toString());
    assert.equal(json.model, 'gpt-test');
    assert.equal(json.max_completion_tokens, 123);
    assert.deepEqual(json.messages[0], { role: 'system', content: 'SYS' });
    assert.equal(json.temperature, undefined);
  });

  it('OpenAI-compatible LLM: свой base URL, max_tokens, без ключа (Ollama)', async () => {
    const { provider } = await import('../src/providers/llm/openai-compatible.js');
    const llm = provider.create({ model: 'llama3.2' });
    await llm.chat([{ role: 'user', content: 'x' }], { system: 'S', maxTokens: 50, temperature: 0.3 });
    const req = seen.at(-1)!;
    assert.equal(req.url, '/compat/v1/chat/completions');
    assert.equal(req.headers.authorization, undefined);
    const json = JSON.parse(req.body.toString());
    assert.equal(json.max_tokens, 50);
    assert.equal(json.temperature, 0.3);
  });

  it('OpenAI TTS: response_format=opus, instructions, поток ogg_opus', async () => {
    const { provider } = await import('../src/providers/tts/openai.js');
    const tts = provider.create({ voice: 'nova' });
    const audio = await tts.synthesize('Привет');
    assert.equal(audio.format, 'ogg_opus');
    const chunks: Buffer[] = [];
    for await (const c of audio.stream) chunks.push(c as Buffer);
    assert.equal(Buffer.concat(chunks).toString(), 'OggS-fake');
    const json = JSON.parse(seen.at(-1)!.body.toString());
    assert.deepEqual(json, { model: 'gpt-4o-mini-tts', voice: 'nova', input: 'Привет', response_format: 'opus', instructions: 'Говори дружелюбно' });
  });

  it('Anthropic: system отдельно, роли чередуются, заголовки', async () => {
    const { provider } = await import('../src/providers/llm/anthropic.js');
    const llm = provider.create({});
    const out = await llm.chat(
      [{ role: 'user', content: 'Дима: а' }, { role: 'user', content: 'Аня: б' }],
      { system: 'SYS', maxTokens: 200 },
    );
    assert.equal(out, 'Клод');
    const req = seen.at(-1)!;
    assert.equal(req.headers['x-api-key'], 'ant-test');
    assert.equal(req.headers['anthropic-version'], '2023-06-01');
    const json = JSON.parse(req.body.toString());
    assert.equal(json.system, 'SYS');
    assert.deepEqual(json.messages, [{ role: 'user', content: 'Дима: а\nАня: б' }]);
  });

  it('HTTP-ошибка провайдера превращается в понятное исключение', async () => {
    const { createChatCompletionsLLM } = await import('../src/providers/llm/openai.js');
    const llm = createChatCompletionsLLM({ name: 'x', baseUrl: `${base}/nope`, model: 'm', maxTokensField: 'max_tokens' });
    await assert.rejects(llm.chat([], { system: '', maxTokens: 1 }), /\[x\] HTTP 404/);
  });
  it('Локальный TTS (openai-compatible): свой URL, без ключа, mp3 → через ffmpeg', async () => {
    process.env.TTS_BASE_URL = `${base}/local/v1`;
    delete process.env.TTS_API_KEY;
    const { provider } = await import('../src/providers/tts/openai-compatible.js');
    const tts = provider.create({ model: 'tts-1', voice: 'ru_RU-irina' });
    const out = await tts.synthesize('Привет');
    assert.equal(out.format, 'arbitrary');
    const req = seen.at(-1)!;
    assert.equal(req.url, '/local/v1/audio/speech');
    assert.equal(req.headers.authorization, undefined);
    const body = JSON.parse(req.body.toString());
    assert.deepEqual(body, { model: 'tts-1', voice: 'ru_RU-irina', input: 'Привет', response_format: 'mp3' });
    out.stream.resume();
  });

  it('Локальный STT (openai-compatible): свой URL, без ключа', async () => {
    process.env.STT_BASE_URL = `${base}/whisper/v1`;
    delete process.env.STT_API_KEY;
    const { provider } = await import('../src/providers/stt/openai-compatible.js');
    const stt = provider.create({ model: 'Systran/faster-whisper-small' });
    const text = await stt.transcribe({ wav: encodeWav(Buffer.alloc(3200), 16000, 1), sampleRate: 16000, durationMs: 100 });
    assert.equal(text, 'привет');
    const req = seen.at(-1)!;
    assert.equal(req.url, '/whisper/v1/audio/transcriptions');
    assert.equal(req.headers.authorization, undefined);
  });
});
