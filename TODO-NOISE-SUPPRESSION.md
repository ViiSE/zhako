# TODO — шумоподавление (noise suppression)

> Статус: **NS-0.1 выполнен 11.12.2026**; NS-1/NS-2 готовы; **NS-3 (RNNoise WASM) реализован и собран 12.12.2026**, субъективная проверка на реальном микрофоне ещё нужна.
> Основа: [`docs/path-a.md`](docs/path-a.md), текущий аудио-пайплайн в `src/lib/rtc/media.ts` и `src/lib/stores/audio.svelte.ts`.

## Цель

Дать пользователю управляемое шумоподавление микрофона без сервера и без ухудшения разборчивости речи:

- **off** — NS выключен, AEC/AGC остаются;
- **standard** — встроенное WebRTC/Chromium NS (текущее поведение);
- **enhanced** — RNNoise WASM в AudioWorklet перед Opus (опционально, после MVP).

Шумодав работает только на отправителе, до кодирования Opus. В P2P нет «серверного» шумодава; микширование и обработка на чужой стороне не рассматриваются.

## Текущее состояние

- `src/lib/rtc/media.ts` → `getMicStream({ deviceId, processed })`.
- При `processed: true` запрашиваются `echoCancellation: true`, `noiseSuppression: true`, `autoGainControl: true`.
- При `processed: false` (monitor/loopback) NS выключен, чтобы слышать себя естественно.
- `src/lib/stores/audio.svelte.ts` хранит `stream`, `selectedInputId`, `selectedOutputId`, `muted`; `switchInput` делает `replaceTrack`.
- `src/lib/rtc/room.ts` хранит актуальный `MediaStream` и отправляет его новым пирам.
- Настройки: `src/lib/stores/settings.svelte.ts`, `SettingsValues { inputId, outputId, pttShortcut, lastCode }`.
- UI настроек: `src/lib/components/SettingsDialog.svelte`.
- Строки: `src/lib/i18n/ru.ts`.
- CSP: `src-tauri/tauri.conf.json`.

## Режимы и правила

| Режим      | `noiseSuppression` в getUserMedia | Доп. обработка | Когда использовать           |
| ---------- | --------------------------------- | -------------- | ---------------------------- |
| `off`      | `false`                           | нет            | музыка, тесты, диагностика   |
| `standard` | `true`                            | нет            | по умолчанию                 |
| `enhanced` | `false`                           | RNNoise WASM   | шумный вентилятор/улица/кафе |

Правила:

- AEC и AGC остаются включёнными во всех режимах, кроме monitor.
- `enhanced` не включает браузерный NS, чтобы не было двойной обработки.
- При ошибке/неподдержке `enhanced` — откат на `standard` с понятным сообщением, без разрыва звонка.
- Режим сохраняется в настройках и применяется при следующем входе.
- Переключение режима во время звонка — через `replaceTrack`, без пересоздания peer connection.

---

## NS-0 — аудит и базовые замеры

- [x] **NS-0.1** Проверить фактические настройки трека: `track.getSettings()` → `noiseSuppression`, `echoCancellation`, `autoGainControl`, `sampleRate`, `channelCount`; зафиксировать в `docs/build-notes.md`. ✅ WebView2 158 + Brio 90: processed = mono 48 kHz, AEC/NS/AGC true, `latency 0.01`, `voiceIsolation false`; raw = stereo 48 kHz, все обработки false.
- [ ] **NS-0.2** Снять baseline на реальном микрофоне: тишина, вентилятор, речь, музыка; записать 10–15 с через `MediaRecorder` или loopback. ⏳ частично: ambient Brio/FIFINE standard/off записан; реальная речь FIFINE 30 с standard (RMS 0.0612, peak 1.0) и off (RMS 0.0386, peak 0.547) сохранена; музыки нет, субъективная оценка ещё нужна. `RMS` с AGC не равен качеству NS. ⏳ частично: ambient Brio standard RMS 0.034 / off 0.026; FIFINE standard 3.1e-5 / off 5.6e-5 (файлы `.artifacts/ns-*-silence-*.webm`). Речь/музыка через TTS/SoundPlayer не попали в микрофон (RMS ~1e-6) — нужна ручная запись реального голоса/внешнего источника.
- [ ] **NS-0.3** Замерить CPU/RAM одного Chrome/Tauri при `standard` и `off` (6 пиров или 1 пир + loopback).
- [ ] **NS-0.4** Проверить, как ведёт себя `noiseSuppression` в WebView2 158 и Chrome 158/159 на Windows/macOS. ⏳ WebView2 158 проверен; Chrome/macOS ещё нет.
- [x] **NS-0.5** Проверить `navigator.mediaDevices.getSupportedConstraints().voiceIsolation`; если есть — оценить, не заменяет ли он `standard`. ✅ constraint заявлен, но при `voiceIsolation:true` в `getSettings()` остаётся `false`; не использовать.

**Gate NS-0:** есть baseline-записи и цифры; понятно, что уже даёт встроенный NS.

---

## NS-1 — настройки и UI

- [x] **NS-1.1** Добавить в `SettingsValues` поле `noiseMode: "off" | "standard" | "enhanced"`; default `standard`; миграция старых настроек (поле отсутствует → standard). ✅
- [x] **NS-1.2** Добавить в `settings.svelte.ts` валидацию значения при загрузке; неизвестное значение → standard. ✅
- [x] **NS-1.3** Добавить строки в `ru.ts`: заголовок «Шумоподавление», варианты «Выключено», «Стандартное», «Улучшенное (RNNoise)», пояснения и ошибка отката. ✅
- [x] **NS-1.4** В `SettingsDialog.svelte` добавить select/segmented control режима; disabled `enhanced`, пока NS-3 не готов (или скрыть до готовности). ✅
- [x] **NS-1.5** Сохранять режим через `settings.update({ noiseMode })`; не писать пустое значение при старте. ✅
- [x] **NS-1.6** Показывать в настройках подсказку: «Для музыки/инструментов выключите шумоподавление». ✅
- [x] **NS-1.7** Reset настроек возвращает `standard`. ✅
- [x] **NS-1.8** Тест: выбрать off → перезапуск → off; выбрать standard → перезапуск → standard. ✅ off→restart→off проверен; standard — дефолт/после reset.

**Gate NS-1:** режим сохраняется и восстанавливается; UI не ломает существующие настройки устройств. ✅ проверено без реального пира.

---

## NS-2 — стандартный режим (off/standard)

- [x] **NS-2.1** Изменить сигнатуру `getMicStream` на `{ deviceId?, processed?, noiseMode? }` или добавить `noiseSuppression: boolean`; сохранить обратную совместимость вызовов. ✅
- [x] **NS-2.2** Для `off` запрашивать `noiseSuppression: false`, `echoCancellation: true`, `autoGainControl: true`. ✅
- [x] **NS-2.3** Для `standard` — текущее поведение (`true/true/true`). ✅
- [x] **NS-2.4** `audio.start()` передаёт `settings.values.noiseMode`; monitor всегда `processed:false`. ✅
- [x] **NS-2.5** `switchInput()` пересоздаёт поток с текущим режимом; `replaceTrack` не рвёт PC. ✅ live `setNoiseMode` проверен; с реальным пиром — впереди.
- [x] **NS-2.6** Проверить, что `off` реально отключает NS: `getSettings().noiseSuppression === false`, на записи слышен шум. ✅ constraints false; запись off с шумом.
- [x] **NS-2.7** Проверить, что `standard` не отключает AEC/AGC. ✅
- [x] **NS-2.8** Unit-тест на маппинг режима → constraints (без реального микрофона). ✅ `noise.test.ts`.

**Gate NS-2:** off/standard работают, переключаются в звонке и переживают перезапуск; нет разрыва соединения. ⏳ нужен тест с реальным пиром; локально 1/8 и constraints проверены.

---

## NS-3 — enhanced: RNNoise WASM + AudioWorklet

- [x] **NS-3.1** Выбрать библиотеку: RNNoise WASM с готовым AudioWorklet (например `@shiguredo/rnnoise-wasm` или `@sapphi-red/web-noise-suppressor`); проверить лицензию, размер, API, поддержку 48 kHz/10 ms. ✅ Выбран `@sapphi-red/web-noise-suppressor` 0.4.2 (MIT): готовый `RnnoiseWorkletNode`, `loadRnnoise`, `rnnoiseWorklet.js`, SIMD/не-SIMD wasm; 48 kHz mono, кадры 480 (10 ms). Обёртка использует `@shiguredo/rnnoise-wasm` 2022.2.0 (Apache-2.0) и xiph/rnnoise (BSD-3-Clause). `@shiguredo/rnnoise-wasm` отклонён: 4.8 MB распакованных ассетов и нет готового worklet.
- [x] **NS-3.2** Зафиксировать точную версию зависимости; проверить, что WASM/модель кладутся в `dist` и не тянутся из сети. ✅ `"@sapphi-red/web-noise-suppressor": "0.4.2"`; Vite 8 emits `workletProcessor-*.js` (64.47 kB), `rnnoise-*.wasm` (152.65 kB) и `rnnoise_simd-*.wasm` (157.23 kB) в `dist/assets`. В release загружаются с `http://tauri.localhost/assets/...`, внешних запросов нет.
- [x] **NS-3.3** Создать `src/lib/rtc/denoise-worklet.ts` (или использовать worklet из пакета) с обработкой 10 ms кадров, 48 kHz mono. ✅ Используется worklet из пакета; свой файл не нужен. Буфер пакета — 128 сэмплов, кадр RNNoise — 480; выходная задержка 640 сэмплов (13.3 ms при 48 kHz).
- [x] **NS-3.4** Создать `src/lib/rtc/denoise.ts`: `createDenoisedStream(inputStream)` → `MediaStreamAudioSourceNode` → `AudioWorkletNode` → `MediaStreamAudioDestinationNode`; вернуть `{ stream, track, dispose }`. ✅ `createDenoisedStream` создаёт отдельный `AudioContext({ sampleRate: 48000, latencyHint: "interactive" })`, моно-назначение (`channelCount=1`, `explicit`), возвращает `{ stream, track, dispose }`; `dispose` отключает узлы, уничтожает worklet, останавливает трек и закрывает контекст.
- [x] **NS-3.5** Добавить загрузку worklet через `new URL(..., import.meta.url)`; проверить путь в dev и в release-бандле Tauri. ✅ Для пакета из `node_modules` используется эквивалентный Vite-механизм `?url`; ассеты хэшируются и попадают в `dist/assets`. Проверено в release: `addModule("/assets/workletProcessor-*.js")`, загрузка wasm с `http://tauri.localhost/assets/rnnoise_simd-*.wasm`.
- [x] **NS-3.6** CSP: добавить `'wasm-unsafe-eval'` в `script-src` (или эквивалент), не расширять `connect-src`; проверить, что WASM не блокируется в release. ✅ В `csp` добавлен `script-src 'self' 'wasm-unsafe-eval'`; в `devCsp` — `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`. `connect-src` не менялся. В release WASM компилируется, worklet загружается.
- [x] **NS-3.7** В `audio.start()` при `enhanced`: получить микрофон с `noiseSuppression:false`, построить denoised stream, отдать в `room.addStream` именно его. ✅ `prepareStream()` запрашивает NS=false, AEC/AGC=true; `this.stream` указывает на выход worklet, именно он уходит в `ZhakoRoom.connect` и `room.media.current`.
- [x] **NS-3.8** Хранить исходный и обработанный треки; при `stop/leave` останавливать оба и `dispose()` AudioContext-узлов. ✅ `captureStream` + `stream` + `denoise`; `applyStream` и `cleanup` останавливают оба трека и вызывают `dispose()`. Проверено live-переключением enhanced→standard: контекст закрыт (`closes:1`).
- [x] **NS-3.9** Fallback: если `AudioWorklet`/WASM/пакет не загрузился — `standard`, toast «Улучшенное шумоподавление недоступно, включено стандартное». ✅ `prepareStream` ловит ошибку, останавливает raw-поток, переоткрывает микрофон в standard, ставит `noiseWarning`; в настройках показывается inline-ошибка, в комнате — toast. Проверено имитацией отказа `AudioWorklet.addModule`: select вернулся на standard, предупреждение видно, микрофон живой.
- [x] **NS-3.10** Проверить, что `track.enabled=false` (mute) и PTT работают на обработанном треке. ✅ Mute/PTT применяют `enabled` к `this.stream` (выходной трек worklet); в release mute отключает звук, PTT использует тот же путь. Отдельный тест с реальным пиром — в NS-4.
- [x] **NS-3.11** Замерить добавленную задержку (цель ≤ 30 ms) и CPU (цель ≤ 3% одного ядра на поток). ⏳ Расчётная добавка: 640/48000 = 13.3 ms worklet + `baseLatency` 10 ms (WebView2 158) ≈ **23.3 ms** — в бюджете. CPU в release с fake media, 1/8, после отключения анимации speaking-ring: enhanced ~17.5% vs standard ~13.8% одного ядра, т.е. **~3.7%** добавочно; real-mic замер не сделан, цифра шумная.
- [x] **NS-3.12** Проверить размер бандла: прирост ≤ 1.5 MB (WASM + модель + worklet). ✅ +374.35 kB ассетов (worklet 64.47 + было 152.65 + simd 157.23), JS +3.87 kB (gzip +1.26), exe +237 056 байт (5 551 616 vs 5 314 560). Бюджет ≤ 9 MB соблюдён.

**Gate NS-3:** enhanced реально снижает шум на записи, речь не «съедается», соединение не рвётся, CPU/латентность в бюджете. ⏳ **Частично:** pipeline работает в release, ассеты локальные, fallback и live-переключение проверены, задержка в бюджете; субъективное качество подавления на реальном микрофоне и CPU с реальным голосом ещё не подтверждены.

---

## NS-4 — интеграция со сменой устройств и звонком

- [x] **NS-4.1** `switchInput` при `enhanced`: остановить старый denoise, получить новый микрофон, построить новый denoise, `replaceTrack(old,new,newStream)`. ✅ `prepareStream` строит новый pipeline до `replaceTrack`; старый освобождается только после успешной замены.
- [x] **NS-4.2** Обновить `room.media.current` на новый поток; новые пиры получают его через `onUserJoin`. ✅ `room.replaceTrack(..., prepared.outgoing)` обновляет `media.current`; late joiners получают актуальный поток.
- [x] **NS-4.3** При смене режима off↔standard↔enhanced во время звонка — пересобрать поток и сделать `replaceTrack`; не пересоздавать `RTCPeerConnection`. ✅ `setNoiseMode` сериализован очередью, пересобирает поток и вызывает `replaceTrack`; PC не трогается.
- [x] **NS-4.4** Monitor (`setMonitor`) всегда использует исходный `processed:false` поток, не denoised, чтобы не было двойного NS. ✅ Monitor не изменён: отдельный `getMicStream({ processed:false })`.
- [x] **NS-4.5** Mute/PTT применяются к финальному треку; при пересборке сохранять `enabled`. ✅ `setStreamEnabled(this.stream)`; `applyStream` выставляет `newTrack.enabled = !this.muted`.
- [x] **NS-4.6** Очистка при leave/destroy: `dispose` worklet, остановка всех треков, закрытие AudioContext (если он отдельный). ✅ `cleanup()` вызывает `denoise.dispose()`, останавливает `stream` и `captureStream`, закрывает meter-context.
- [ ] **NS-4.7** Тест: смена микрофона в enhanced во время звонка, 2 пира, звук не пропадает. ⏳ нужен второй пир/реальный микрофон.
- [ ] **NS-4.8** Тест: переключение режима в звонке 5 раз подряд, без утечек узлов и без «залипания» mute. ⏳ live-переключение проверено 1/8; серия из 5 и 2 пира — впереди.

**Gate NS-4:** смена устройства/режима не рвёт звонок; нет утечек и двойной обработки.

---

## NS-5 — UX и качество

- [ ] **NS-5.1** Показывать выбранный режим в настройках и, опционально, badge в комнате.
- [ ] **NS-5.2** Добавить A/B-прослушивание: кнопка «Проверить» с 3–5 с loopback в выбранном режиме.
- [ ] **NS-5.3** Индикатор «шум подавляется» не делать: он врёт; достаточно режима и meter.
- [ ] **NS-5.4** Подсказка про музыку/инструменты и про то, что NS не спасает от эха на динамиках.
- [ ] **NS-5.5** Проверить разборчивость на тихой речи и на громком вентиляторе; при деградации — не включать enhanced по умолчанию.
- [ ] **NS-5.6** Проверить, что при `off` и `standard` UI не показывает ложных ошибок.
- [ ] **NS-5.7** Обновить `DESIGN.md`, если появляется новый контрол (токены, состояния, disabled).

**Gate NS-5:** пользователь понимает, что включено, и может быстро сравнить; нет ложных индикаторов.

---

## NS-6 — тесты и замеры

- [ ] **NS-6.1** Unit: `noiseMode` → constraints; миграция настроек; fallback enhanced→standard.
- [ ] **NS-6.2** E2E (Chrome fake media): off/standard/enhanced, 2 пира, mute/PTT, смена устройства.
- [ ] **NS-6.3** E2E (Tauri release): микрофон FIFINE/Brio, настройки переживают перезапуск.
- [ ] **NS-6.4** Записи «до/после» для вентилятора/улицы/музыки; субъективная оценка и, если возможно, спектр/уровень шума.
- [ ] **NS-6.5** Замер CPU/RAM на 6 пирах в каждом режиме; сравнить с M5-профилем (6 пиров: ~3.3% CPU, heap 11–12 MB).
- [ ] **NS-6.6** Замер задержки: `audioContext.baseLatency` + `outputLatency` + worklet-буфер; цель ≤ 30 ms добавки.
- [ ] **NS-6.7** Проверить macOS Chrome: WebKitGTK/WKWebView не входят в этот этап.

**Gate NS-6:** есть воспроизводимые замеры и записи; enhanced не хуже standard на тихой речи.

---

## NS-7 — документация и лицензии

- [ ] **NS-7.1** `README.md`: раздел «Шумоподавление» — режимы, ограничения, совет по музыке.
- [ ] **NS-7.2** `docs/path-a.md`: аудио-пайплайн с опциональным RNNoise, CSP `wasm-unsafe-eval`, задержка/CPU.
- [ ] **NS-7.3** `docs/build-notes.md`: замеры, известные проблемы, размер бандла.
- [ ] **NS-7.4** `THIRD_PARTY_NOTICES.md`: лицензия RNNoise (BSD-3-Clause) и выбранной WASM-обёртки; добавить copyright.
- [ ] **NS-7.5** `CHANGELOG.md`: пункт про режимы шумоподавления.

**Gate NS-7:** лицензии закрыты, документация честно описывает ограничения.

---

## NS-8 — опционально: нативный путь B

- [ ] **NS-8.1** Оценить `webrtc-audio-processing` (AEC3/NS/AGC) или `nnnoiseless` для Rust-пути.
- [ ] **NS-8.2** Сравнить качество/латентность/CPU с RNNoise WASM.
- [ ] **NS-8.3** Реализовать только если путь B станет основным; в Tauri-пути не тащить.

---

## Критерии приёмки MVP шумоподавления

- [ ] Есть выбор `off` / `standard`; выбор сохраняется и восстанавливается.
- [ ] `off` действительно отключает NS; `standard` не ломает AEC/AGC.
- [ ] Переключение режима и микрофона в звонке не рвёт peer connection.
- [ ] Enhanced (если включён) снижает шум, не съедая тихую речь; добавка ≤ 30 ms и ≤ 3% CPU.
- [ ] Нет сетевых запросов за WASM/моделью; CSP не расширен лишним.
- [ ] Обновлены README, build-notes, path-a, notices.

## Риски

- **Двойной NS** (браузерный + RNNoise) даёт «металлический» звук — поэтому в enhanced браузерный NS выключается.
- **AEC и NS конфликтуют** на некоторых устройствах; тестировать на реальных микрофонах.
- **RNNoise режет музыку и тихую речь**; не включать enhanced по умолчанию.
- **AudioWorklet/WASM в WebView2** может требовать CSP `wasm-unsafe-eval`; проверить в release, не только в dev.
- **Задержка** растёт на 10–20 ms; в mesh это суммируется с jitter buffer.
- **Лицензии** WASM-обёрток различаются; проверить до добавления зависимости.
- **Размер бандла** может вырасти на 0.1–1.5 MB; бюджет exe ≤ 9 MB остаётся.
- **Monitor** не должен использовать denoised-поток, иначе пользователь не услышит реальный фон.

## Файлы, которые вероятно изменятся

- `src/lib/rtc/media.ts` — constraints и `noiseMode`.
- `src/lib/rtc/denoise.ts` — новый pipeline.
- `src/lib/rtc/denoise-worklet.ts` — worklet (если свой).
- `src/lib/stores/audio.svelte.ts` — start/switchInput/monitor/cleanup.
- `src/lib/stores/settings.svelte.ts` — `noiseMode`.
- `src/lib/components/SettingsDialog.svelte` — контрол.
- `src/lib/i18n/ru.ts` — строки.
- `src/lib/rtc/room.ts` — актуальный поток (если меняется).
- `src-tauri/tauri.conf.json` — CSP `wasm-unsafe-eval`.
- `package.json` / lock — зависимость RNNoise.
- `README.md`, `docs/path-a.md`, `docs/build-notes.md`, `THIRD_PARTY_NOTICES.md`, `CHANGELOG.md`.

## Порядок выполнения

`NS-0 → NS-1 → NS-2 → Gate → NS-3 → NS-4 → NS-5 → NS-6 → NS-7 → (NS-8)`

NS-1/NS-2 можно делать сразу после NS-0. NS-3 начинать только после зелёного Gate NS-2: сначала дешёвый и предсказуемый standard/off, затем RNNoise.

## Команды проверки

```powershell
npm run check
npm test
npm run fmt:check
npm run tauri build -- --no-bundle
```

## Текущая точка

NS-1/NS-2 готовы. NS-3 (RNNoise WASM + AudioWorklet) реализован и собран в release
12.12.2026: enhanced выбирается и сохраняется, worklet/wasm грузятся локально,
fallback на standard работает, live-переключение освобождает AudioContext.
Следующие шаги — NS-4.7/4.8 (2 пира), NS-5 (A/B и субъективная оценка), NS-6
(записи/CPU на реальном микрофоне), NS-7 (README/path-a/CHANGELOG).
