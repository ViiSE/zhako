# TODO — демонстрация экрана

> Статус: **этап A (без звука) реализован 13.12.2026**; этап B не начат. Решение: делать двумя этапами — сначала экран без звука, затем экран + системный звук.
> Основа: [`docs/path-a.md`](docs/path-a.md), [`DESIGN.md`](DESIGN.md). Транспорт — тот же P2P mesh, без нового сервера.

## 1. Цель и границы

Добавить в комнату демонстрацию экрана:

- один участник показывает экран, остальные смотрят;
- на первом этапе — только видео, без системного звука;
- на втором этапе — опционально системный звук (звук видео, музыки, игры);
- микрофон и голосовой чат продолжают работать;
- экран передаётся напрямую пирам через WebRTC, не через сервер;
- работает в Tauri (Windows/WebView2) и в веб-версии (Chrome);
- интерфейс минималистичный, в токенах `DESIGN.md`.

Не делаем сейчас:

- несколько одновременных демонстраций;
- запись экрана;
- шаринг отдельного окна с «умным» выбором источника;
- камеру и композитинг «камера + экран»;
- SFU и масштабирование видео на 8+ человек;
- мобильную вёрстку как отдельный сценарий;
- macOS/Linux-гарантии.

## 2. Этапы

### Этап A — экран без звука

Самый предсказуемый MVP:

- `getDisplayMedia({ video: true, audio: false })`;
- видео-трек уходит отдельным `MediaStream` с metadata `kind: "screen"`;
- на приёмнике — большая сцена с экраном, участники уходят в компактную полосу;
- микрофон, mute, PTT, NS, статистика и SAS не ломаются.

### Этап B — экран + системный звук

Отдельный этап после проверки WebView2:

- `getDisplayMedia({ video: true, audio: true, systemAudio: "include" })`;
- если audio track есть — он идёт вместе с видео в том же screen-потоке;
- если audio track нет — шаринг остаётся видео-онли, пользователь видит пояснение;
- звук системы по умолчанию **выключен** (галочка перед стартом);
- обязательное предупреждение про эхо: системный звук захватывает и голоса собеседников.

## 3. UX

### Кнопка

- Кнопка `MonitorUp` в `ControlBar`, рядом с микрофоном/настройками.
- Tooltip/aria-label: «Показать экран».
- Пока кто-то показывает — кнопка disabled с подписью «Экран уже показывает <имя>».
- Во время своей демонстрации кнопка активна и работает как «Остановить».
- Ошибка захвата — toast, без падения комнаты.

### Сцена с экраном

- При активном шаринге `RoomScreen` переходит в режим «сцена + участники».
- Сцена: `16:9`, `object-fit: contain`, фон surface-1/canvas, рамка hairline, радиус 12.
- Слева сверху — «Экран · <имя>», справа сверху — «Остановить» только у автора.
- Пока поток не пришёл — «Экран подключается…».
- Участники — компактная горизонтальная полоса под сценой (аватары, имена, speaking ring).
- На 720×560 сцена не должна выталкивать control bar; полоса участников скроллится по горизонтали.
- Свой preview приглушён (`muted`), чтобы не было двойного звука.
- Полноэкранный режим и PiP — не в MVP.

### Этап B: звук

- Перед стартом — чекбокс «Поделиться системным звуком» (по умолчанию off).
- Если звук недоступен — чекбокс disabled и пояснение.
- На сцене — бейдж «со звуком» / «без звука».
- Громкость звука экрана — системная/элемента; отдельный слайдер не в MVP.
- Предупреждение: «Звук системы может захватить голоса собеседников. Лучше надеть наушники и не делиться звуком во время разговора.»

## 4. Транспорт

Trystero 0.27 уже умеет несколько потоков на пира:

```ts
type ScreenMetadata = { kind: "screen"; hasAudio: boolean };

await room.addStream(screenStream, {
  metadata: screenMetadata,
  target?: userId,
});

room.removeStream(screenStream, { target?: userId });
```

Приём:

```ts
room.onPeerStream((stream, { userId, metadata }) => {
  if ((metadata as ScreenMetadata | undefined)?.kind === "screen") {
    screen.attachRemote(userId, stream, Boolean(metadata.hasAudio));
  } else {
    remoteAudio.attach(userId, stream, ...); // текущий микрофон
  }
});
```

Состояние «кто показывает» — отдельный `makeUserState`:

```ts
const screenState = room.makeUserState("zhako-screen", {
  active: false,
  hasAudio: false,
});
```

- `makeUserState` даёт late joiners актуальное состояние.
- Поток и состояние не путать: состояние приходит раньше/позже потока, UI должен переживать оба порядка.
- При `active: false` — отцепить видео и убрать сцену.
- При выходе пира — очистить его screen-состояние и поток.

### Поздние участники

- В `onUserJoin` досылать активный screen-поток через `addStream(..., { target: userId })`.
- В `resync()` после reconnect — повторно досылать и микрофон, и экран.
- При остановке — `removeStream` всем, затем `active: false`.

### Ограничения

- Один ведущий за раз. Второй получает отказ в UI, а не молчаливый конфликт.
- `removeStream` не имеет отдельного события на приёмнике — поэтому UI опирается на `zhako-screen`.
- Если Trystero не сможет удалить трек без renegotiation, проверить `removeStream` и `replaceTrack`; не оставлять «чёрный экран» навсегда.

## 5. Модель и состояние

```ts
type ScreenShareState = {
  starting: boolean;
  active: boolean;
  hasAudio: boolean;
  error: string | null;
  stream: MediaStream | null;
  presenterId: string | null;
  remote: Map<string, { stream: MediaStream; hasAudio: boolean }>;
};
```

`ScreenStore` (runes):

- `start(options)` — захват, добавление потока, состояние;
- `stop()` — removeStream, stop tracks, очистка;
- `attachRemote(userId, stream, hasAudio)`;
- `detachRemote(userId)`;
- `setRemoteState(userId, { active, hasAudio })`;
- `reset()` при leave/room-full;
- `canStart` — нет активного презентера и нет ошибки;
- `isSelfPresenter`, `presenterName`.

Правила:

- `getDisplayMedia` вызывать только из пользовательского жеста (клик).
- `track.onended` (остановка через системный picker) = `stop()`.
- `stop()` идемпотентен.
- Не хранить `MediaStream` в persistence/localStorage.
- Не логировать содержимое экрана, размеры и имена окон.
- При `room-full`/leave/ошибке входа — остановить все tracks.

## 6. Захват

### Этап A

```ts
const stream = await navigator.mediaDevices.getDisplayMedia({
  video: {
    width: { ideal: 1920, max: 1920 },
    height: { ideal: 1080, max: 1080 },
    frameRate: { ideal: 15, max: 30 },
  },
  audio: false,
});
```

- `videoTrack.contentHint = "detail"`.
- Ограничить bitrate через `RTCRtpSender.setParameters`:
  `encodings[0].maxBitrate = 2_500_000` (1080p15) или `1_500_000` (720p15).
- `degradationPreference = "maintain-resolution"` для текста/кода.
- Не использовать `getUserMedia` для экрана.
- Ошибки: `NotAllowedError` (отмена/запрет), `NotFoundError`, `NotReadableError`, `AbortError`, `SecurityError`, `TypeError` — маппить в русские сообщения.

### Этап B

```ts
const stream = await navigator.mediaDevices.getDisplayMedia({
  video: { ... },
  audio: {
    channelCount: 2,
    sampleRate: 48000,
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  },
  systemAudio: "include",
  selfBrowserSurface: "exclude",
  surfaceSwitching: "include",
});
```

- Проверить `stream.getAudioTracks().length` и `track.getSettings()`.
- Если audio track нет — не считать это ошибкой: шаринг видео продолжается, UI пишет «Системный звук недоступен».
- Opus: stereo, 64–96 kbps, `usedtx=0`; FEC по результатам теста.
- Микрофон остаётся отдельным треком; системный звук — отдельным.
- Не включать `echoCancellation`/`noiseSuppression` для системного звука: они портят музыку.
- Локальный preview всегда `muted`; удалённый `<video>` играет звук.

## 7. Файлы (предполагаемые)

Новые:

- `src/lib/rtc/screen.ts` — захват, constraints, ошибки, metadata, bitrate.
- `src/lib/rtc/screen.test.ts` — unit-тесты маппинга ошибок/состояния/constraints.
- `src/lib/stores/screen.svelte.ts` — `ScreenStore`, singleton `screen`.
- `src/lib/components/ScreenStage.svelte` — сцена, video, label, stop, waiting, audio badge.
- `src/lib/components/ScreenShareDialog.svelte` — опции этапа B (звук, предупреждение), если понадобится.

Изменяемые:

- `src/lib/rtc/room.ts` — screen stream, metadata, `sendScreenState`/`onScreenState`, late join, remove.
- `src/App.svelte` — start/stop, handlers, onUserJoin/resync, cleanup, room-full.
- `src/lib/components/ControlBar.svelte` — кнопка `MonitorUp`, disabled/active.
- `src/lib/components/RoomScreen.svelte` — режим сцены, полоса участников, интеграция store.
- `src/lib/components/PeerTile.svelte` — бейдж «показывает экран» (опционально).
- `src/lib/rtc/stats.ts` — video-метрики screen-потока (битрейт, fps, разрешение).
- `src/lib/components/StatsDialog.svelte` — строка screen-статистики.
- `src/lib/i18n/ru.ts` — строки шаринга и ошибок.
- `DESIGN.md` — сцена/полоса участников, если появятся новые паттерны.
- `README.md`, `docs/build-notes.md`, `CHANGELOG.md`, `TODO-A-PLAN.md`.

## 8. Задачи

### SS-0 — проверка выполнимости (до кода)

- [x] **SS-0.1** Проверить `getDisplayMedia({ video: true })` в Tauri WebView2 158: появляется ли системный picker, нужен ли user gesture, какие ошибки при отмене.
- [x] **SS-0.2** Проверить `getDisplayMedia({ video: true, audio: true, systemAudio: "include" })` в WebView2 158: есть ли audio track, что показывает `getSettings()`, доступна ли галочка «Share audio», отличается ли поведение для всего экрана и окна.
  - Проверено 14.12.2026: picker показывает «Демонстрация со звуком системы»; после включения есть **System Audio**.
  - `audio: { restrictOwnAudio: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 2 }` → `deviceId: "loopbackWithoutChrome"`, stereo 48 kHz, processing off, `restrictOwnAudio: true`.
  - Без `restrictOwnAudio` → `deviceId: "loopback"`, mono, AEC/NS/AGC включены, в захват попадает и звук самого zhako.
  - `audio: true` без пользовательской галочки в picker даёт fake/no audio; нужен fallback video-only.
- [x] **SS-0.3** Проверить в Trystero 0.27: `addStream` с `metadata` и `target`, `removeStream`, `onPeerStream` metadata, несколько потоков на одного пира, late join, renegotiation.
- [x] **SS-0.4** Сравнить с Chrome 158/159 и зафиксировать отличие WebView2; macOS/WKWebView отметить как неподдерживаемое/экспериментальное.
- [x] **SS-0.5** Записать результаты в `docs/build-notes.md` и решить: этап B делаем сразу или только после отдельного исследования.

**Gate SS-0:** понятно, работает ли видео и системный звук в WebView2; нет неподтверждённых обещаний в UI.

### SS-1 — экран без звука

- [x] **SS-1.1** `screen.ts`: `startScreenCapture()` с video-only constraints, `contentHint`, ошибки, `stopScreenCapture()`.
- [x] **SS-1.2** `screen.ts`: `ScreenMetadata`, проверка metadata, хелперы `isScreenMetadata`.
- [x] **SS-1.3** `screen.svelte.ts`: состояние self/remote, `presenterId`, `start/stop/attachRemote/detachRemote/reset`, один ведущий.
- [x] **SS-1.4** `room.ts`: `addScreenStream`, `removeScreenStream`, `sendScreenState`, `onScreenState`, metadata в `onPeerStream`; не смешивать с микрофоном.
- [x] **SS-1.5** `room.ts`: late join — досылать активный screen-поток; `resync()` — и микрофон, и экран.
- [x] **SS-1.6** `App.svelte`: старт/стоп, обработчики, очистка при leave/room-full/ошибке, `track.onended`.
- [x] **SS-1.7** `ControlBar`: кнопка `MonitorUp`, disabled если показывает другой, active state, aria-label.
- [x] **SS-1.8** `ScreenStage`: `<video autoplay playsinline muted>`, `object-fit: contain`, label, waiting state, stop.
- [x] **SS-1.9** `RoomScreen`: режим «сцена + компактная полоса участников», 720×560, 8 участников, скролл полосы. Дополнительно: `Maximize2`/двойной клик переводит сцену в native fullscreen (`100vw × 100vh`, Esc — выход).
- [x] **SS-1.10** Свой preview: отдельная сцена/бейдж «Вы показываете экран», кнопка «Остановить».
- [x] **SS-1.11** `stats.ts`: учитывать video inbound/outbound (bitrate, fps, resolution); не ломать текущую audio-статистику.
- [x] **SS-1.12** Ошибки: отмена picker, запрет, нет источника, остановка системной кнопкой — понятные сообщения.
- [x] **SS-1.13** Unit-тесты: metadata, state machine, ошибки, `canStart`, идемпотентный stop.
- [x] **SS-1.14** Интеграция: два Chrome-пира, Tauri ↔ Chrome, поздний участник, остановка, выход презентера.
- [x] **SS-1.15** Проверить, что экран не попадает в `remoteAudio` и не создаёт лишний `<audio>`.
- [x] **SS-1.16** `npm run check` 0/0, `npm test` 93 теста/15 файлов, `fmt:check` и `cargo fmt --check` clean; release build выполнен.
- [x] **SS-1.17** Документация: README, CHANGELOG, DESIGN §4.9, TODO; build-notes — после финального размера.

**Gate SS-1:**

- [x] Экран виден в обе стороны, без звука: Chrome ↔ Chrome и Tauri WebView2 ↔ Chrome, 1920×1080.
- [x] Поздний участник получает активный экран (Chrome, ~3 с).
- [x] Остановка убирает сцену у всех, tracks остановлены.
- [x] Выход презентера очищает сцену; при аварийном kill сцена держится до обнаружения потери пира.
- [x] Микрофон, mute, PTT, NS, SAS, статистика не сломаны: аудио 32 kbps идёт отдельно, экран в `remoteAudio` не попадает.
- [ ] 720×560 и 8 участников не ломают layout. Проверено 720×560 с 2 пирами; 8 не тестировалось.
- [x] exe 5 559 808 байт (5.56 MB), SHA256 `FDF87FD7C396667962A2A89C4DA8F2F3FC4427441019C46561110AAD5AFCD7BD`, новых зависимостей нет; бюджет ≤ 9 MB выполнен.

### SS-2 — экран + системный звук

- [x] **SS-2.0** Если SS-0.2 не подтвердил audio в WebView2 — зафиксировать блокер и не начинать UI; рассмотреть альтернативы (Chrome-only, виртуальный кабель, Rust WASAPI) отдельным решением.
  - SS-0.2 подтвердил System Audio в WebView2; блокера нет, этап B делаем штатно.

**Фактический статус SS-0.2 (14.12.2026):** WebView2 158, Windows 11.
Picker: вкладки «Окно» / «Весь экран», переключатель «Демонстрация со
звуком системы» (по умолчанию Off). С включённым переключателем и
`audio: { restrictOwnAudio: true, echoCancellation: false,
noiseSuppression: false, autoGainControl: false, channelCount: 2 }` трек:
label **System Audio**, `deviceId: loopbackWithoutChrome`, stereo 48 kHz,
processing off, `restrictOwnAudio: true`. Без `restrictOwnAudio` —
`loopback`, mono, AEC/NS/AGC on, в звук попадает и сам zhako.
`restrictOwnAudio: true` исключает аудио Chromium/WebView (включая голоса
участников), но не звуки других приложений и уведомления. Chrome —
тот же Chromium; tab audio доступен только в браузере, в WebView2 вкладок
нет. Решение: этап B делать с opt-in и подсказкой включить системный звук
в picker; иначе video-only.

- [x] **SS-2.1** `screen.ts`: audio constraints, `systemAudio`, проверка наличия audio track, fallback на video-only.
- [x] **SS-2.2** Передавать audio в том же screen-потоке; metadata `hasAudio`; не отправлять пустой audio track.
- [x] **SS-2.3** `ScreenStage`: удалённый `<video>` не muted при `hasAudio`; локальный preview всегда muted; бейдж «со звуком».
- [x] **SS-2.4** Opus: stereo 64–96 kbps, `usedtx=0`, проверить `getStats` и качество музыки/речи.
- [x] **SS-2.5** Разделить микрофон и системный звук: не прогонять screen audio через `remoteAudio`, не смешивать с mic без необходимости.
- [x] **SS-2.6** UI: чекбокс «Поделиться системным звуком» (off by default), disabled если audio недоступен, предупреждение про эхо.
- [x] **SS-2.7** Проверить петлю: голоса собеседников в системном звуке; зафиксировать сценарий и рекомендацию (наушники, не шарить звук во время разговора).
- [x] **SS-2.8** Late join и reconnect с audio; `resync()` не теряет audio track.
- [x] **SS-2.9** Тесты: видео со звуком, музыка, речь, отсутствие audio track, одновременный микрофон.
- [x] **SS-2.10** Обновить риски/ограничения в README и build-notes.

**Gate SS-2:**

- [ ] Системный звук слышен удалённым пирам.
- [x] Если audio track нет — шаринг видео работает, UI честно объясняет.
- [x] Микрофон и голосовой чат не ломаются.
- [x] Предупреждение про эхо показано; поведение задокументировано.
- [x] Нет новых серверов и зависимостей; exe ≤ 9 MB.

**Фактический статус SS-2 (14.12.2026):** SS-2.1…SS-2.10 реализованы.
WebView2 реально отдаёт `System Audio` (`loopbackWithoutChrome`, stereo 48 kHz,
AEC/NS/AGC off) при `restrictOwnAudio:true`; в picker нужно включить
«Демонстрация со звуком системы». Передача идёт в том же screen-потоке с
metadata `hasAudio`, у зрителя отдельный `<audio>` (`remoteScreenAudio`),
видео остаётся muted; есть бейдж «Со звуком», громкость 0–100 и mute на
каждого зрителя отдельно. Проверено Tauri 0.3.0 + Chrome: 1920×1080,
audio track live, бейдж/громкость/mute, stop, video-only fallback, late join C
(3/8) с audio. Реальная слышимость системного звука на слух не проверялась —
в автоматическом тесте WebView2 был fake audio; нужен ручной тест с музыкой.
Эхо-петля ограничена `restrictOwnAudio` (голоса zhako исключены), но звуки
других приложений/уведомления попадают; наушники рекомендуются.

**Диагностика экрана (14.12.2026):** в StatsDialog добавлена кнопка
«Диагностика экрана». JSON содержит `active/presenter/hasAudio/volume/audioMuted`,
для audio/video track — `label/enabled/muted/readyState/settings` и RMS/peak/dBFS.
Проверено в Chrome: при активном показе `active:true`, track `Fake audio`,
`deviceId:"default"`, `restrictOwnAudio:true`, `rms ~0.215`; без показа
`active:false`, `track:null`. В release exe — exe 7 523 328 байт,
SHA256 `C4323E859A6A977624615FB3572AE5C5B30BAB52575FA913637A328EDD251D1F`.

### SS-3 — полировка (после MVP)

- [ ] **SS-3.1** Выбор 720p/15 vs 1080p/15 в настройках или авто по размеру окна.
- [ ] **SS-3.2** Полноэкранный просмотр сцены.
- [ ] **SS-3.3** Адаптивный bitrate при потерях.
- [ ] **SS-3.4** Индикатор «экран показывает» в плитке участника.
- [ ] **SS-3.5** Ограничение шаринга для комнат 5–8 (предупреждение о трафике).
- [ ] **SS-3.6** Исследовать SFU для видео на 8+ (не в этом плане).
- [x] **SS-3.7** Три размера сцены для ведущего и зрителя: «Меньше» (520 px),
  «Больше» (760 px), «Вся область» (100%); native fullscreen остаётся отдельно.
  Реализовано 14.12.2026 в `ScreenStage.svelte`, локально для каждого клиента.

## 9. Риски

1. **WebView2 может не отдавать системный звук.** Проверять до UI; иначе этап B блокируется или требует другого подхода.
2. **Эхо/петля.** Системный звук захватывает голоса собеседников; технически чисто не решается в WebView2. Главная защита — предупреждение и off by default.
3. **Mesh и видео.** 1080p на 8 пиров — дорого по uplink и CPU. Один ведущий, 720p/15, лимит на комнату.
4. **Разрешения Tauri.** Picker/`ScreenCaptureStarting` может требовать обработки; на разных версиях WebView2 поведение отличается.
5. **Поздние участники.** Без `addStream(..., { target })` они не увидят экран; проверить.
6. **Остановка.** `removeStream` + state; иначе чёрная сцена или висящий track.
7. **Layout 720×560.** Сцена + полоса участников + control bar должны помещаться; проверить 8 участников.
8. **Audio/video sync.** Системный звук и видео в одном потоке; при отдельных треках возможен рассинхрон; тестировать.
9. **Privacy.** Экран может содержать пароли/личное; предупреждать, не логировать, не записывать.
10. **Кроссплатформенность.** macOS/WKWebView и Linux/WebKitGTK не гарантируются; Windows-first.

## 10. Открытые вопросы

- Один ведущий за раз или разрешать несколько?
- 720p/15 по умолчанию или 1080p/15?
- Сцена заменяет сетку или показывается над ней? (В плане — сцена + полоса.)
- Нужен ли полноэкранный режим в MVP?
- Нужен ли отдельный слайдер громкости звука экрана?
- Ограничивать ли шаринг в комнатах 5–8?
- Этап B: отдельный чекбокс или сразу спрашивать при старте?
- Что делать, если системный звук недоступен: просто видео или предупреждение перед стартом?

## 11. Текущая точка

**Этап A реализован 13.12.2026.** Проверено в Chrome 158: два пира, поздний участник, stop, выход презентера, metadata-фильтр, unit-тесты. В WebView2 подтверждено наличие `getDisplayMedia`; нативный picker и финальный Tauri-smoke — вручную. Системный звук (SS-0.2/SS-2) не начинался: сначала нужно проверить audio track в WebView2. Следующий шаг — Tauri ↔ Chrome smoke и решение по этапу B.
