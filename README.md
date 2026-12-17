# 🎧 Discord Voice AI Bot

> Voice-chat AI bot for Discord: speech-to-text → LLM → text-to-speech, each stage with its own pluggable provider (OpenAI, Groq, Deepgram, Anthropic, Gemini, ElevenLabs, Ollama, local OpenAI-compatible servers). Bring your own API keys. Docs are in Russian.

Бот для Discord, с которым можно **разговаривать голосом** в голосовом канале.

```
 Вы говорите ──► 🎙️ STT (слышит) ──► 🧠 LLM (думает) ──► 🔊 TTS (отвечает голосом) ──► канал
```

Каждое звено — отдельная, независимо настраиваемая модель. Ключи — ваши собственные.

| Звено | Провайдеры | По умолчанию |
|---|---|---|
| STT (уши) | `openai`, `groq`, `deepgram` | OpenAI `gpt-4o-mini-transcribe` |
| LLM (мозг) | `openai`, `openai-compatible` (OpenRouter, Groq, Ollama, LM Studio, vLLM…), `anthropic`, `gemini` | OpenAI `gpt-4o-mini` |
| TTS (голос) | `openai`, `elevenlabs`, `openai-compatible` (свой/локальный сервер) | OpenAI `gpt-4o-mini-tts`, голос `alloy` |

**Возможности:** слышит каждого говорящего отдельно и знает, кто говорит; конец фразы определяется по паузе; короткие и тихие фрагменты отсекаются; ответы идут по очереди и не накладываются; можно перебить бота (barge-in); у каждого сервера своя память диалога; по желанию — слово-триггер; диалог дублируется текстом в чат; бот сам выходит из пустого канала. Поддерживается сквозное шифрование голоса Discord (**DAVE**). С 2026 года оно обязательно, и без него бот не подключится к голосовому каналу.

---

## Команды

| Команда | Что делает |
|---|---|
| `/join [channel]` | Зайти в ваш голосовой канал или в указанный |
| `/leave` | Выйти из голосового канала |
| `/reset` | Очистить память диалога на сервере |
| `/status` | Текущие провайдеры, модели, настройки и статистика |
| `/say text [verbatim]` | Написать боту текстом, он ответит голосом. С `verbatim:true` бот просто зачитает текст |
| `/stop` | Остановить текущий ответ |

---

## Быстрый запуск (после первой настройки)

```
npm start
```
Или двойной клик по `start-windows.bat` (в нём можно указать путь к локальному Silero TTS — тогда он запустится вместе с ботом). `npm run build` нужен только после обновления кода, `npm run register` — только при изменении команд или добавлении бота на новый сервер.

---

## 1. Создание бота в Discord Developer Portal

1. Откройте <https://discord.com/developers/applications> → **New Application** → введите имя.
2. **General Information** → скопируйте **Application ID**. Это `DISCORD_CLIENT_ID`.
3. **Bot**:
   - **Reset Token** → скопируйте токен. Это `DISCORD_TOKEN`. Никому его не показывайте и не коммитьте.
   - **Privileged Gateway Intents** включать **не нужно**. Бот использует только обычные intents `Guilds` и `GuildVoiceStates`, они включены всегда.
   - Если не хотите, чтобы бота добавляли на чужие серверы, выключите **Public Bot**.
4. **Installation** (или **OAuth2 → URL Generator**):
   - Scopes: `bot`, `applications.commands`
   - Bot Permissions: **View Channels, Send Messages, Embed Links, Connect, Speak, Use Voice Activity**
5. Пригласите бота по ссылке, подставив свой Application ID:

```
https://discord.com/oauth2/authorize?client_id=ВАШ_APPLICATION_ID&scope=bot%20applications.commands&permissions=36719616
```

`36719616` = View Channels + Send Messages + Embed Links + Connect + Speak + Use Voice Activity.

---

## 2. Установка и запуск

Нужно: **Node.js 22.12+** (рекомендуется 24). ffmpeg ставится автоматически через `ffmpeg-static`, либо используется системный.

```bash
npm install
cp .env.example .env        # откройте .env и заполните
npm run build
npm run doctor              # самопроверка: opus, шифрование, DAVE, ffmpeg, ключи
npm run register            # регистрация слеш-команд (один раз и после изменения команд)
npm start
```

Для разработки: `npm run dev` (запуск без сборки), `npm test` (тесты), `npm run typecheck`.

Минимальный `.env` для дефолтной связки OpenAI:

```env
DISCORD_TOKEN=...
DISCORD_CLIENT_ID=...
DISCORD_GUILD_ID=...      # ID вашего сервера: команды появятся сразу
OPENAI_API_KEY=sk-...
```

Затем зайдите в голосовой канал и введите `/join`.

> **Про `DISCORD_GUILD_ID`.** Если он задан, команды регистрируются на одном сервере и появляются мгновенно. Если пустой — команды глобальные и появляются на всех серверах в течение часа.

---

## Локальный TTS (бесплатно, без облака)

Бот умеет говорить через любой сервер, совместимый с OpenAI TTS API (`POST /v1/audio/speech`). Для русского языка проще всего **Silero** — работает на обычном процессоре, видеокарта не нужна.

**1. Запустите Silero-сервер** (нужны Python 3.10+, git и ffmpeg; в PowerShell):
```
winget install Gyan.FFmpeg
git clone https://github.com/ndrco/silero_openai_tts.git
cd silero_openai_tts
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -U pip
python -m pip install -e .
uvicorn app.main:app --host 127.0.0.1 --port 8000
```
При первом запуске модель скачается сама. Окно не закрывайте — сервер работает, пока оно открыто.

**2. В `.env` бота:**
```
TTS_PROVIDER=openai-compatible
TTS_BASE_URL=http://127.0.0.1:8000/v1
TTS_VOICE=xenia
```
Голоса Silero: `baya`, `aidar`, `kseniya`, `xenia`, `eugene`. `TTS_MODEL` можно не трогать.

**Другие варианты:** Kokoro-FastAPI, openedai-speech (Piper / XTTS — XTTS умеет клонировать голос, но нужна видеокарта ~4 ГБ), LocalAI. Подключаются так же — меняется только `TTS_BASE_URL` и `TTS_VOICE`.

Если бот и TTS-сервер на разных машинах (например, бот на VPS), сервер нужно запускать на том же VPS или открыть к нему доступ по сети. Если бот в Docker, а TTS на хосте — используйте `http://host.docker.internal:8000/v1`.

Аналогично можно запустить **локальное распознавание речи**: `STT_PROVIDER=openai-compatible`, `STT_BASE_URL=...`, `STT_MODEL=...` (например, сервер speaches / faster-whisper).

## 3. Смена моделей и провайдеров

Всё настраивается в `.env`, полный список с комментариями — в `.env.example`. Примеры:

```env
# Быстро и дёшево: Groq слушает, Groq думает, OpenAI говорит
STT_PROVIDER=groq
GROQ_API_KEY=gsk_...
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=gsk_...
LLM_MODEL=llama-3.3-70b-versatile
TTS_PROVIDER=openai
```

```env
# Claude + голос ElevenLabs
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=sk-ant-...
TTS_PROVIDER=elevenlabs
ELEVENLABS_API_KEY=...
TTS_VOICE=<voice_id из ElevenLabs Voice Library>
```

```env
# Любая модель через OpenRouter
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_API_KEY=sk-or-...
LLM_MODEL=google/gemini-2.5-flash
```

```env
# Локальная модель через Ollama (бесплатно, нужен мощный ПК)
LLM_PROVIDER=openai-compatible
LLM_BASE_URL=http://localhost:11434/v1
LLM_MODEL=llama3.2
```

Характер бота задаётся в `SYSTEM_PROMPT`. Попросите отвечать коротко и без markdown, ведь ответ будут слушать, а не читать. Если модель ответит ровно `[SKIP]`, бот промолчит. Это удобно, когда в канале люди разговаривают между собой. Чтобы бот реагировал только на обращение, задайте `WAKE_WORD=бот,робот`.

### Как добавить свой провайдер

Достаточно **одного файла**. Положите в `src/providers/stt/`, `llm/` или `tts/` модуль, который экспортирует `provider`. Он подхватится автоматически.

```ts
// src/providers/tts/my-tts.ts
import { requireEnv } from '../../config.js';
import { bodyToReadable, request } from '../http.js';
import type { TTSDefinition } from '../types.js';

export const provider: TTSDefinition = {
  kind: 'tts',
  id: 'my-tts',                      // → TTS_PROVIDER=my-tts
  description: 'Мой TTS',
  env: ['MY_TTS_KEY'],
  create: ({ model, voice }) => ({
    name: 'my-tts', model: model ?? 'default', voice: voice ?? 'default',
    async synthesize(text, { signal } = {}) {
      const res = await request('my-tts', 'https://api.example.com/tts', {
        method: 'POST', signal,
        headers: { Authorization: `Bearer ${requireEnv('MY_TTS_KEY')}` },
        body: JSON.stringify({ text }),
      });
      return { stream: bodyToReadable('my-tts', res), format: 'arbitrary' }; // mp3/wav → через ffmpeg
    },
  }),
};
```

Интерфейсы описаны в `src/providers/types.ts`. Если API совместим с OpenAI, используйте готовые `createOpenAICompatibleSTT` / `createChatCompletionsLLM` (пример — `stt/groq.ts`).

---

## 4. Docker

```bash
cp .env.example .env    # заполните
docker compose build
docker compose run --rm bot node dist/register-commands.js   # один раз
docker compose up -d
docker compose logs -f
```

Образ `node:24-bookworm-slim` с системным ffmpeg. Контейнер перезапускается автоматически (`restart: unless-stopped`).

---

## 5. Хостинг: бот должен работать постоянно

Бот — это долгоживущий процесс с постоянным WebSocket- и UDP-соединением к Discord. Поэтому **serverless** (Vercel, Netlify, Cloudflare Workers, AWS Lambda) **не подходит**. Нужен сервер или контейнерный хостинг, который работает 24/7.

| Вариант | Комментарий |
|---|---|
| **VPS** (Hetzner, DigitalOcean, Vultr, Timeweb, Aeza и т.п.) | Лучший вариант. Хватит 1 vCPU / 1 ГБ RAM (≈ $4–6/мес). Запуск через `docker compose up -d` или systemd/pm2 |
| **Oracle Cloud Free Tier** | Бесплатная ARM-VM. Всё работает и на arm64 (у DAVE и opus есть сборки под linux-arm64) |
| **Railway / Render / Fly.io** | Деплой из Dockerfile. Нужен тип «worker» / background service, а не web. У бесплатных тарифов бывают «засыпания», для бота это плохо |
| **Домашний ПК / Raspberry Pi 4–5** | Бесплатно, но бот работает, только пока включён компьютер |

На VPS без Docker:

```bash
npm ci && npm run build
npm i -g pm2
pm2 start dist/index.js --name voice-bot && pm2 save && pm2 startup
```

Голосу Discord нужен исходящий UDP. На большинстве VPS он открыт по умолчанию.

---

## 6. Сколько это стоит

Ориентировочно, для дефолтной связки OpenAI. Цены — по прайсу OpenAI на конец 2026 года; они меняются, поэтому перед запуском сверьтесь с <https://openai.com/api/pricing>.

| Звено | Тариф | За 1 минуту разговора* |
|---|---|---|
| STT `gpt-4o-mini-transcribe` | $0.003 / мин аудио | ≈ $0.0015 |
| LLM `gpt-4o-mini` | $0.15 / 1M вход, $0.60 / 1M выход | ≈ $0.0015 |
| TTS `gpt-4o-mini-tts` | ≈ $0.015 / мин речи | ≈ $0.0075 |
| **Итого** | | **≈ $0.01 / мин (≈ $0.6 / час)** |

\* Допущения: за минуту люди говорят около 30 секунд, бот отвечает около 30 секунд. Примерно 6 обменов репликами в минуту, около 1500 токенов контекста на запрос (с памятью в 20 сообщений), около 60 токенов на ответ.

- Тишину бот в STT не отправляет. Платите только за фразы, которые бот услышал.
- Больше всего стоит голос (TTS). ElevenLabs обычно дороже OpenAI TTS.
- Дешевле всего связка Groq Whisper + Groq/OpenRouter LLM + OpenAI TTS. Полностью бесплатно — локальные Ollama (LLM), Whisper-сервер (STT) и Silero/Piper (TTS), см. раздел «Локальный TTS».

---

## 7. Настройка «живости» диалога

| Параметр | Зачем |
|---|---|
| `SILENCE_MS` (800) | Через сколько мс тишины фраза считается законченной. Меньше — бот отвечает быстрее, но может перебивать на паузах |
| `MIN_UTTERANCE_MS` (400), `MIN_RMS` (150) | Фильтр кашля, щелчков и фонового шума |
| `BARGE_IN`, `BARGE_IN_MIN_MS` (600) | Перебивание бота голосом |
| `STT_LANGUAGE=ru` | Распознавание точнее и быстрее, меньше «галлюцинаций» |
| `HISTORY_MAX_MESSAGES` (20) | Глубина памяти. Больше — дороже и медленнее |
| `LLM_MAX_TOKENS` (300) | Предел длины ответа |

Задержка ответа складывается из `SILENCE_MS`, STT, LLM и начала TTS. С дефолтами обычно выходит 1.5–3 секунды. Время каждого этапа видно в логах (`задержки: STT … / LLM … / TTS … мс`).

---

## 8. Решение проблем

- **Бот не заходит в канал или висит на подключении.** Запустите `npm run doctor`: в отчёте должны быть `DAVE Libraries: @snazzah/davey` и opus-библиотека. Включите `DEBUG_VOICE=true` и проверьте у бота права Connect и Speak. Нужен открытый исходящий UDP.
- **Бот в канале, но не реагирует.** Проверьте, что вы не на push-to-talk с выключенным микрофоном, и что бот не заглушён (server deafen). Посмотрите `LOG_LEVEL=debug`: там видно, какие фразы получены и почему пропущены (`too_short`, `too_quiet`, `no_wake_word`…). Попробуйте уменьшить `MIN_RMS`.
- **Команд не видно.** Выполните `npm run register`. Глобальные команды появляются до часа, с `DISCORD_GUILD_ID` — сразу.
- **В ответ на шум бот слышит «Продолжение следует…».** Это известные галлюцинации Whisper, они отфильтровываются. Если такое всё равно проходит, поднимите `MIN_RMS`.
- **`@discordjs/opus` не установился.** Ничего страшного: используется запасной `opusscript` (WASM), он чуть медленнее.

---

## Структура проекта

```
src/
  index.ts               — запуск бота, обработка команд, автовыход
  register-commands.ts   — регистрация слеш-команд
  doctor.ts              — самопроверка окружения
  config.ts              — чтение и валидация .env
  pipeline.ts            — ядро: аудио → STT → LLM → TTS (без привязки к Discord)
  memory.ts              — память диалога (скользящее окно)
  text.ts                — очистка текста для озвучки, фильтр галлюцинаций, слово-триггер
  audio/wav.ts           — PCM 48k стерео → 16k моно, WAV, RMS
  audio/opus.ts          — декодер Opus (@discordjs/opus → opusscript)
  voice/session.ts       — голосовая сессия: приём речи, очередь, barge-in, плеер
  voice/manager.ts       — сессии и память по серверам
  voice/resource.ts      — поток TTS → AudioResource
  commands/index.ts      — /join /leave /reset /status /say /stop
  providers/
    types.ts             — интерфейсы STT/LLM/TTS
    registry.ts          — автообнаружение адаптеров
    http.ts              — fetch с таймаутом и ошибками
    stt/  openai.ts groq.ts deepgram.ts openai-compatible.ts
    llm/  openai.ts openai-compatible.ts anthropic.ts gemini.ts
    tts/  openai.ts elevenlabs.ts openai-compatible.ts
test/                    — тесты пайплайна (моки), адаптеров (фейковый HTTP-сервер), утилит
```

---

## Безопасность

- Файл `.env` с токеном и ключами уже в `.gitignore` — не удаляйте эту строку и никогда не публикуйте токен.
- Если токен Discord или API-ключ случайно попал в публичный репозиторий — сразу сбросьте его (Discord Developer Portal → Bot → Reset Token; у провайдера — отзовите ключ). Удаление коммита не помогает: репозитории сканируют боты.
- Клонируйте только свой голос или голос человека, давшего согласие.

## Лицензия

[MIT](LICENSE)

