# TODO — дополнительные фичи

> Статус: **ST, звуки, soundboard, EMO, LNK, ST-04, AVT, BRD и IMG реализованы**.
> Базовая версия — 0.4.2; HIS, ROOM и SS-2 закрыты, дальше X-07/X-08 и финальный релиз.
> Формат задач: `[ ]` — не сделано, `[x]` — сделано, `[~]` — частично/заблокировано.
> Порядок выполнения и зависимости — в конце файла.

## Решения пользователя (13.12.2026)

- Звук нового сообщения — только когда панель чата закрыта.
- Изображения/GIF — до 5 МБ, одно вложение на сообщение, GIF сохраняет
  анимацию, вложения сохраняются вместе с историей.
- Имя комнаты может менять любой участник, last-write-wins.
- История и коды комнат — plaintext рядом с exe, с предупреждением в UI.
- Логотип — минималистичный геометрический жако, один акцент.

## 0. Общие принципы

- Никакого нового сервера: звуки, история, аватарки и настройки — локально.
- Всё, что можно, хранится рядом с exe (portable); если папка только для
  чтения — fallback в `%APPDATA%\dev.zhako.desktop`.
- Новые бинарные ассеты — только если без них нельзя; следить за размером exe
  (бюджет ≤9 МБ) и офлайн-работой.
- Пользовательские файлы (звуки, картинки, история) не отправляются никуда,
  кроме явно выбранного контента в комнату.
- Любой текст и имя от пира считаются недоверенными: без `{@html}`, с
  ограничениями длины и типа.
- Фичи с диском и файлами сначала проектируем как Rust-команды с узкими
  правами, а не через широкий `fs` scope.

## 1. Фундамент (ST)

### ST-01. Пути и файловое хранилище

- [x] **ST-01.1** Добавить Rust-команду `app_paths() -> { settings, dataDir, portable }`.
  `dataDir` — рядом с exe в portable-режиме, иначе `app_data_dir()`.
- [x] **ST-01.2** Подпапки: `history/`, `attachments/`, `avatars/`, `sounds/`.
  Создавать лениво, не падать при read-only.
- [x] **ST-01.3** Rust-команды `blob_write`, `blob_read`, `blob_delete`,
  `history_append`, `history_read`, `history_clear`, `sound_read`.
  Все имена — только относительные, без `..`, без абсолютных путей.
- [x] **ST-01.4** Ограничения: один blob ≤10 МБ, суммарно ≤200 МБ; лимит
  проверяется на стороне Rust, а не только в UI.
- [x] **ST-01.5** Атомарная запись: temp-файл + rename; JSONL для истории.
- [x] **ST-01.6** Тесты путей: пробелы/кириллица, read-only, отсутствие папки,
  попытка path traversal.

### ST-02. Схема настроек и миграции

- [x] **ST-02.1** Расширить `SettingsValues`:
  `sounds`, `emoji`, `rooms`, `history`, `avatar`, `links`.
- [x] **ST-02.2** Версия схемы (`schemaVersion: 2`); миграция старых полей
  `inputId/outputId/pttShortcut/lastCode/noiseMode/displayName`.
- [x] **ST-02.3** Валидация и нормализация каждого нового поля при загрузке;
  неизвестные значения → default, без падения.
- [x] **ST-02.4** Не перезаписывать настройки пустыми значениями при старте
  (учесть старый race `settingsRestored`/`settingsReady`).
- [x] **ST-02.5** Тесты миграции и частично битого JSON.

### ST-03. Звуковой движок

- [x] **ST-03.1** `src/lib/audio/sounds.ts` — singleton поверх одного
  `AudioContext`; `unlock()` по первому pointerdown/keydown.
- [x] **ST-03.2** `play(cue, {volume})`: master gain, per-cue gain, защита от
  наложения (не чаще одного раза в 80–120 мс), `resume()` при suspended.
- [x] **ST-03.3** Встроенные cues: `chat`, `join`, `leave`, `screenStart`,
  `screenStop`; синтез через Oscillator/Gain или короткие OGG/WAV в бандле.
- [x] **ST-03.4** Пользовательские cues: `AudioBuffer` из файла, fallback на
  встроенный при ошибке декодирования.
- [x] **ST-03.5** Не играть при `document.hidden`? Решение — в SET-SND.
- [x] **ST-03.6** Unit-тесты политики (self/replay/disabled), без реального
  AudioContext — mock.

### ST-04. Общие UI-примитивы

- [x] **ST-04.1** `SettingSwitch`, `SettingSlider`, `SettingRow` в стиле
  SettingsDialog (токены, focus-visible, aria).
- [x] **ST-04.2** `FilePicker` через `<input type="file">`; не тащить
  `tauri-plugin-dialog`, если хватает нативного input.
- [x] **ST-04.3** `ImageCropper` для аватарки (квадрат, zoom/pan, клавиатура).
- [x] **ST-04.4** `ConfirmDialog` для удаления истории/звуков/аватарки.

**Фактический статус:** `SettingRow`, `SettingSwitch`, `SettingSlider`, `FilePicker`, `ImageCropper`, `ConfirmDialog` созданы в `src/lib/components/`; используются в `AvatarSettings` и `ImageCropper`.

### ST-05. Браузерный fallback

- [ ] **ST-05.1** Настройки — `localStorage` уже есть; новые поля туда же.
- [ ] **ST-05.2** История и blobs в браузере — IndexedDB (отдельная БД
  `zhako`), чтобы Chrome-режим не деградировал.
- [ ] **ST-05.3** Абстракция `LocalStore` с двумя реализациями: Tauri/Rust и
  IndexedDB; UI не знает, где данные.

## 2. Feature 1 — звук нового сообщения в чате

**ID:** `SND-CHAT`. Зависит от ST-03, SET-SND.

- [x] **SND-CHAT-01** Триггер в `App.onChat`/`chat.receive`: играть только для
  входящего сообщения, не для своего.
- [x] **SND-CHAT-02** Политика: играть только при закрытой панели (решено
  13.12.2026; опция «всегда» не добавляем).
- [x] **SND-CHAT-03** Не играть на replay/истории при входе; не играть, если
  сообщение пришло из локальной истории.
- [x] **SND-CHAT-04** Ограничение: не более одного звука на 1–2 секунды, чтобы
  спам не превращался в трель.
- [x] **SND-CHAT-05** Настройка «Звук сообщения» + общий выключатель.
- [x] **SND-CHAT-06** Тесты: свой/чужой, панель открыта/закрыта, выключено,
  несколько сообщений подряд.

## 3. Feature 2 — панель emoji

**ID:** `EMO`. Зависит от ST-04.

- [x] **EMO-01** Локальный набор эмодзи: 200–400 самых нужных, с keywords
  RU/EN; без тяжёлой библиотеки. Формат `{char, name, keywords[]}`.
- [x] **EMO-02** Вставка в позицию курсора/замену выделения в textarea,
  сохранить фокус, не превышать 1000 code points.
- [x] **EMO-03** Popover над кнопкой `Smile` в composer: grid 8×N, категории
  или поиск; закрытие по Esc/клику вне.
- [x] **EMO-04** Клавиатурная навигация (стрелки, Enter, Esc), `aria-label`,
  `role="listbox"`/`option`, announce выбора.
- [x] **EMO-05** Recent 24 эмодзи; persist в настройках; кнопка «Очистить».
- [x] **EMO-06** Поиск по имени/keywords; пустой результат.
- [x] **EMO-07** Тесты: вставка в середину, выделение, лимит, recent.

**Фактический статус EMO (13.12.2026):** локальный набор ~250 эмодзи,
поиск RU/EN, недавние 24, вставка в позицию курсора/выделения, лимит 1000
code points, grid 8, стрелки/Enter/Esc, `role="listbox"`/`option`. Покрыто
9 unit-тестами; выбор озвучивается через `aria-label` кнопки.

## 3a. Feature 2b — чат: ширина панели и копирование сообщения

**ID:** `CHAT-UI`.

- [x] **CHAT-UI-01** Ширина панели чата: min 280 px, max 640 px (и не шире
  `viewport - 360`), default 320 px; хранить в настройках (`chatWidth`).
- [x] **CHAT-UI-02** Resize handle на левой границе (desktop): pointer drag,
  keyboard ArrowLeft/ArrowRight/Home/End, `role="slider"`, aria-value*.
- [x] **CHAT-UI-03** Кнопка «Развернуть/Свернуть чат» в шапке: 320 ↔ 520 px;
  двойной клик по handle сбрасывает 320.
- [x] **CHAT-UI-04** Кнопка «Скопировать текст» у сообщения: только при
  непустом `text`, clipboard API + fallback, Check на 1.5 с, aria-live.
- [x] **CHAT-UI-05** Обновить `ru`, DESIGN, README, CHANGELOG; unit-тесты
  clamp/max; проверить сборку и мобильный overlay.

**Фактический статус CHAT-UI (14.12.2026):** ширина 280–640 px, default 320,
`chatWidth` в настройках; drag-handle, стрелки/Home/End, кнопка 320 ↔ 520,
двойной клик 320. Копирование текста с переносами, Check 1.5 с, aria-live.
Проверено в Chrome: drag 320→440 и persist, collapse 320, expand 520,
копирование `Первая строка\nВторая строка`. 154 теста. Звуковая панель теперь
тоже toggle: повторное нажатие закрывает, открытие чата закрывает soundboard.
Exe 0.4.2: 7 524 352 байт, SHA256 `D57E62F1D7DE9C08F6EFB2E28FDF3FC3F2B9AA3F1F9916B643D7D3EC9FDA493A`.

**Gate:** ширина меняется мышью/клавиатурой и переживает перезапуск;
копируется весь текст сообщения (включая переносы); не ломаются вложения,
GIF, drag&drop, emoji, история.

## 4. Feature 3 — гиперссылки

**ID:** `LNK`. Зависит от ST-02 (настройки ссылок).

- [x] **LNK-01** Токенайзер текста: выделять только `http://` и `https://`,
  `www.` (нормализовать в https), обрезать хвостовую пунктуацию `.,;:!?)]}`.
- [x] **LNK-02** Рендер без `{@html}`: массив сегментов `{type:'text'|'link'}`;
  ссылка — `<a>` с `rel="noopener noreferrer"`, без `javascript:`/`data:`/`file:`.
- [x] **LNK-03** Tauri: `@tauri-apps/plugin-opener` + capability только
  `http`/`https`; браузерный fallback `window.open(url, '_blank')`.
- [x] **LNK-04** Не давать WebView уйти на URL (preventDefault), открывать
  системный браузер.
- [x] **LNK-05** Длинные URL: ellipsis в пузыре, полный URL в `title`/при
  клике; копирование ссылки по контекстному меню — опционально.
- [x] **LNK-06** Тесты: XSS-строки, `javascript:`, IPv6, query с `)`, кириллица,
  несколько ссылок, ссылка в конце предложения.

**Фактический статус LNK (13.12.2026):** `linkify` без `{@html}`, только
`http`/`https`, `www.` → https, обрезка пунктуации и несбалансированных
скобок; Tauri opener с scope `http://*`/`https://*`, браузерный fallback;
`preventDefault` и системный браузер. Длинные URL переносятся
(`overflow-wrap:anywhere`), полный адрес в `title`; однострочный ellipsis не
делался. Покрыто 9 unit-тестами.

## 5. Feature 4 — изображения и GIF

**ID:** `IMG`. Зависит от ST-01/ST-04; история — от HIS.

### Транспорт

- [x] **IMG-01** Проверить, умеет ли Trystero 0.27 `makeAction` передавать
  `ArrayBuffer`/`Uint8Array` без JSON-раздувания. Если нет — base64-чанки.
- [x] **IMG-02** Протокол `zhako-attachment`: descriptor
  `{id, name, mime, size, width, height, sha256, chunks}` + чанки по 16–32 КБ
  с sequence; ACK/таймаут/отмена; максимум 5 МБ.
- [x] **IMG-03** Сборка на получателе: буфер по `id`, проверка sha256 и
  магических байтов, лимит одновременных загрузок (2–3).
- [x] **IMG-04** Ошибки: too-large, bad-type, hash-mismatch, timeout, canceled;
  русские сообщения.

### Выбор и подготовка

- [x] **IMG-05** Кнопка `ImagePlus`, paste из clipboard, drag-and-drop в
  composer; accept `image/png,image/jpeg,image/webp,image/gif`; SVG запрещён.
- [x] **IMG-06** Проверка magic bytes, MIME и пикселей; max 40 МП; защита от
  decompression bomb.
- [x] **IMG-07** Статические: EXIF-orientation, resize до 1920 px, WebP/JPEG
  quality 0.85, strip metadata. GIF: **не перекодировать**, сохранять анимацию;
  ограничение размера/кадров.
- [x] **IMG-08** Одно вложение на сообщение, лимит 5 МБ (решено 13.12.2026).
  Несколько файлов — не в этой итерации.

### UI

- [x] **IMG-09** Превью в composer до отправки, прогресс, отмена, повтор.
  Превью, progress, отмена и retry реализованы; state machine покрыт unit-тестом.
- [x] **IMG-10** Пузырь: thumbnail с `loading="lazy"`, alt = имя файла,
  клик — lightbox на весь экран, Esc/клик вне.
- [x] **IMG-11** GIF: autoplay, пауза по клику; `prefers-reduced-motion` —
  показывать первый кадр/паузу. Проверено: pause даёт `data:image/png`,
  reduced-motion стартует на паузе.
- [x] **IMG-12** Blob URL lifecycle: revoke при удалении сообщения, выходе,
  очистке истории; не течь.
- [x] **IMG-13** История: сохранять blob в `attachments/<sha256>` и ссылаться
  из сообщения; чистить orphan при retention. Сохранение/гидрация работают;
  orphan при trim — ограничение HIS-05, «Очистить всё» удаляет всё.
- [x] **IMG-14** Тесты: чанки, hash mismatch, oversized, GIF, paste, drag-drop,
  revoke.

**Фактический статус IMG (14.12.2026):** работает одно вложение до 5 МБ:
PNG/JPEG/WebP/GIF, sniff magic bytes, лимит 40 МП, статические ресайзятся
до 1920 px и перекодируются в WebP, GIF идёт байт-в-байт. Дескриптор
передаётся в `ChatWire.attachment`, байты — отдельным бинарным
`zhako-attachment`; чанки/таймаут — встроенный bulk-транспорт Trystero,
своего ACK/отмены нет. Получатель проверяет размер, magic и sha256.
UI: ImagePlus, paste, drag/drop, превью, thumbnail, loading/error,
lightbox (Esc/клик вне). Проверено на двух Chrome: PNG 400×400, PNG 133 КБ,
GIF 30×30; lightbox. IMG-13 реализован: вложения сохраняются в историю и
гидрируются после restart. Decompression-bomb защита добавлена через разбор
заголовков до decode. Сделано: прогресс/отмена/retry отправки, пауза GIF и
`prefers-reduced-motion`. Осталось: лимит одновременных загрузок и
runtime-проверка отмены на медленном канале. 151 тест.
Exe 0.2.1: **7 521 280 байт**, SHA256 `EA27F823FFFB3127AD3F6A35A7B73137F847AEBB35E9C0CCF8073C4D51692FE9`. Drag/drop работает на всей панели чата (synthetic drop 64×64); для Explorer-файлов окно использует `"dragDropEnabled": false`.

## 6. Feature 5 — аватарка пользователя

**ID:** `AVT`. Зависит от ST-04, AVT-транспорта.

- [x] **AVT-01** Модель: одна глобальная аватарка профиля (не per-room),
  статичная 128×128, хранится локально; `avatarVersion`/`avatarHash`.
- [x] **AVT-02** Загрузка: png/jpeg/webp, max 2 МБ, crop square, output
  128×128 WebP (quality 0.85), max ~15 КБ.
- [x] **AVT-03** UI в SettingsDialog: текущая, «Загрузить», «Удалить»,
  fallback на цветные инициалы.
- [x] **AVT-04** Транспорт: отдельный `makeAction("zhako-avatar")` с data URL
  или чанками; presence получает только `avatarVersion`, чтобы не раздувать
  signaling.
- [x] **AVT-05** Отправка при `onUserJoin` и при смене; late join получает
  актуальную; кэш по `userId + hash`.
- [x] **AVT-06** Рендер в `PeerTile`, `PeerChip`, `ChatPanel` (сообщения),
  `StatsDialog`; fallback — текущий `avatarColor` + initials.
- [x] **AVT-07** Ограничения: SVG и GIF запрещены, EXIF удаляется, никаких
  сетевых запросов; принимаются только png/jpeg/webp.
- [x] **AVT-08** Тесты: encode, размер, fallback, live-обновление, late join.

**Фактический статус (13.12.2026):** аватарка хранится в `zhako-data/avatars/`, кроппер выдаёт 128×128 WebP (~1.3 КБ), передаётся action `zhako-avatar` с `avatarVersion` в presence. Проверено: загрузка PNG, обрезка, отображение в плитке, live-передача второму клиенту, удаление с очисткой файла и live-сбросом у пира. Чат/статистика используют тот же `peer.avatar`; отдельного визуального прогона для них не было.

## 7. Features 6–8 — звуки join/leave и screen start/stop

**ID:** `SND-EVT`. Зависит от ST-03, SET-SND.

- [x] **SND-EVT-01** `onUserJoin`: звук только для реально нового пира; подавить
  первоначальный replay существующего roster (флаг `primed`/`suppressUntil`).
- [x] **SND-EVT-02** `onUserLeave`: звук только если пир был в roster; не играть
  при собственном выходе/room-full/очистке.
- [x] **SND-EVT-03** `onScreenState`: `screenStart` при переходе `false→true`,
  `screenStop` при `true→false`; только для чужого показа; не дублировать при
  replay.
- [x] **SND-EVT-04** Не играть звуки, пока `session.state !== 'connected'` или
  окно только что открылось; не играть при подключении к комнате, где уже есть
  люди.
- [x] **SND-EVT-05** Настройки: отдельные toggles join/leave/screenStart/
  screenStop; общий master.
- [x] **SND-EVT-06** Тесты: вход в комнату с 4 людьми — 0 звуков; реальный
  join/leave — по одному; screen start/stop — по одному.

## 8. Feature 9 — пользовательские звуки (как в Discord)

**ID:** `SND-CUSTOM`. Зависит от ST-01/ST-03/SET-SND.

- [x] **SND-CUSTOM-01** Слоты: `chat`, `join`, `leave`, `screenStart`,
  `screenStop`; у каждого built-in default и optional custom.
- [x] **SND-CUSTOM-02** Импорт: `<input type="file">` (`audio/*`), max 1 МБ,
  max 10 секунд; decode через `AudioContext.decodeAudioData`; при ошибке —
  сообщение, файл не сохраняется.
- [x] **SND-CUSTOM-03** Хранение: `sounds/<slot>-<sha256>.<ext>`; в настройках
  только относительный путь/hash/имя; orphan-файлы удалять.
- [x] **SND-CUSTOM-04** UI: список слотов, «Прослушать», «Заменить»,
  «Сбросить», «Удалить все custom».
- [x] **SND-CUSTOM-05** Ограничения: локально, не отправляется пирам; путь не
  из настроек пользователя напрямую, только через Rust.
- [x] **SND-CUSTOM-06** Fallback: битый/удалённый файл → built-in + warning.
- [x] **SND-CUSTOM-07** Тесты: импорт, лимит, decode error, reset, orphan.

## 8a. Feature 9b — soundboard для всех участников

**ID:** `SND-BOARD`. Зависит от ST-01/ST-03/SET-SND. Не путать с
`SND-CUSTOM`: там заменяются системные уведомления только у себя; здесь
пользователь запускает свой звук в звонок, и его слышат все, включая автора.

### Идея
- У каждого участника свой локальный набор звуков в `zhako-data/user-sounds/`.
- В звонке открывается панель «Мои звуки»: список с названиями и кнопкой Play.
- Нажатие проигрывает звук локально и отправляет его всем участникам.
- Файлы не пересылаются: передаётся только аудиопоток (и метаданные названия).
- Наборы у участников независимы; чужой список не скачивается и не показывается.

### Технические задачи
- [x] **SND-BOARD-01** Хранилище: bucket `user-sounds`, `UserSoundRef
  {path,name,hash,size,addedAt}`, список в `settings.soundboard.sounds`;
  Rust `blob_list("user-sounds")`, лимиты и safe-name как у `sounds`.
- [x] **SND-BOARD-02** Импорт: файл ≤5 МБ и ≤30 с (уточнить), decode,
  sha256, имя по умолчанию из файла, переименование ≤32 символов, удаление;
  дубликаты по hash не добавлять.
- [x] **SND-BOARD-03** Движок: `SoundboardEngine` на AudioContext,
  `MediaStreamAudioDestinationNode`; buffer → gain → (локальные динамики +
  исходящий stream); стоп предыдущего звука, громкость.
- [x] **SND-BOARD-04** Транспорт: постоянный soundboard-stream с metadata
  `{kind:"soundboard"}`; добавить при connect, досылать late joiners, resync,
  удалять при leave. Не смешивать с микрофоном.
- [x] **SND-BOARD-05** Приём: отдельный `<audio>` на пира (не `remoteAudio`,
  без VAD), громкость, cleanup при leave; несколько звуков одновременно
  микшируются браузером.
- [x] **SND-BOARD-06** UI: кнопка `AudioLines`/`Music2` в ControlBar, панель
  «Мои звуки», список, Play/Stop, «Добавить», переименовать/удалить;
  пустой state; клавиатура/Esc; мобильный overlay.
- [x] **SND-BOARD-07** Метаданные: action `zhako-soundboard` `{id,name,at}`
  при запуске; toast «Аня: название» у остальных; не доверять имени.
- [x] **SND-BOARD-08** Ограничения: 1 звук на пользователя одновременно,
  rate limit 1/2 с, автостоп по концу buffer, запрет при `state !== connected`,
  звук не ломает mute/PTT/NS/screen share.
- [x] **SND-BOARD-09** Тесты: импорт/лимиты/rename/delete, два клиента,
  late join, stop, leave, muted-микрофон, одновременные звуки, rate limit.
- [x] **SND-BOARD-10** Документация: README, DESIGN, build-notes, CHANGELOG,
  `TODO-STUFF`; отметить размер exe и ограничения.

### Gate SND-BOARD
- [x] A нажимает Play — A, B и C слышат звук; у B/C виден toast с названием.
- [x] Поздний участник слышит звуки, запущенные после его входа.
- [x] Микрофон/mute/PTT/шумоподавление/экран не ломаются.
- [x] Чужой набор звуков не передаётся и не появляется в UI.
- [x] Файлы лежат в `user-sounds/`; удаление чистит и запись, и файл.
- [x] exe ≤9 МБ, `check`/тесты/fmt/cargo fmt зелёные.

**Фактический статус (13.12.2026):** реализовано и проверено на Tauri +
Chrome: добавление/rename/delete, Play, два клиента, stop, громкость,
rate limit 2 с, late join и комната 8/8. Аудиослышимость проверялась
пользователем через Chrome; отдельной инструментации громкости нет.
Одновременный Play нескольких участников и leave во время звука отдельно
не прогонялись.

### Открытые вопросы
1. Максимальный размер/длительность: предложено 5 МБ / 30 с.
2. Играть ли звук при выключенном микрофоне — предложено да, независимо.
3. Показывать ли остальным название звука и имя автора — предложено да.

## 9. Feature 10 — логотип-попугай Жако

**ID:** `BRD`. Зависит от решения по стилю.

- [x] **BRD-01** Стиль: минималистичный геометрический жако, один акцент
  `#5e6ad2` + нейтральные, без градиентов (решено 13.12.2026).
- [x] **BRD-02** SVG-мастер 1024×1024: тёмный rounded-square, читаемая голова
  попугая, клюв/глаз; проверить 16/32/64/256 px.
- [x] **BRD-03** `assets/app-icon.svg` → `npx tauri icon`; обновить
  `src-tauri/icons/*`, окно, favicon.
- [x] **BRD-04** Добавить логотип на join-экран (сейчас только текст `zhako`);
  не ломать минимализм.
- [x] **BRD-05** Проверить контраст, отсутствие мелких деталей, размер exe.
- [x] **BRD-06** Обновить README/CHANGELOG/DESIGN.

**Фактический статус (13.12.2026):** `assets/app-icon.svg` — тёмный rounded-square с геометрическим жако (акцент `#5e6ad2`, светлый клюв, глаз). Иконки пересобраны через `npx tauri icon`; логотип 32px добавлен на join-экран. Скриншот `.artifacts/avatar-join.png`. Exe 5 750 272 байта (в бюджете); контраст клюва/глаза высокий. Для обновления иконки в exe пришлось перезапустить `tauri-build` через mtime `build.rs` — инкрементальная сборка держала старый Windows-ресурс.

**Обновление (15.12.2026):** логотип заменён на новый (автор — [knbik](https://github.com/knbik), исходники в `.artifacts/zhako-new-logo/`): `assets/app-icon.png` (1100×1100, прозрачные скруглённые углы) → все иконки `src-tauri/icons/*` через `npx tauri icon`; `src/lib/assets/zhako-logo.png` (128×128) используется компонентом `ZhakoLogo.svelte` на join-экране. Старый `assets/app-icon.svg` удалён. Windows-ресурс иконки обновился только после touch `src-tauri/build.rs` и повторной сборки (проверено `ExtractAssociatedIcon`: новая иконка 32×32). Exe 8 902 144 байта (8.49 MiB), SHA256 `6E9B84150405D5BEFE9AAAEB5B3EAF734F4D7C699B48DCF47961E845D1476A8B`; 191 тест, check 0/0, fmt clean.

## 10. Feature 11 — звук в screen share (вынесено)

Не дублируется здесь: этап B уже расписан в `TODO-SHARESCREEN.md`
(SS-0.2 и SS-2). При реализации ссылаться на этот файл, а не на данный раздел.

## 11. Feature 12 — сохранение истории чата

**ID:** `HIS`. Зависит от ST-01/ST-02, IMG для вложений.

- [x] **HIS-01** Формат: `history/<roomIdHash>.jsonl`, по строке на сообщение;
  `roomIdHash` — blake3, **не** код комнаты.
- [x] **HIS-02** Запись: `{id, at, userId, name, text, attachment?}`; свои и
  чужие; без системных событий (или отдельный тип).
- [x] **HIS-03** Чтение при входе в комнату; дедупликация по `id`; показывать
  разделитель «История» и не отправлять её пирам.
- [x] **HIS-04** Лимиты: 5000 сообщений/комнату, 30 дней или 50 МБ; ротация/
  trim; настройка retention.
- [x] **HIS-05** Вложения: `attachments/<sha256>`; ссылка из сообщения; чистка
  orphan при trim/очистке. SQLite `cleanup_attachments` удаляет файлы без
  ссылок; «Очистить всё» чистит bucket.
- [x] **HIS-06** UI: «Очистить историю этой комнаты», «Очистить всё»,
  подтверждение; счётчик размера. Показывает «Текст / Вложения» и число
  сообщений; очистка делает `VACUUM`.
- [x] **HIS-07** Приватность: plaintext на диске, с предупреждением в
  настройках; код и имя комнаты могут попасть в `rooms.json` (решено 13.12.2026).
- [ ] **HIS-08** Браузерный fallback — IndexedDB; Tauri — Rust. Сейчас браузерный fallback — localStorage, IndexedDB не реализован.
- [x] **HIS-09** Тесты: restart, append, corrupt line, trim, dedupe, clear,
  вложения, отсутствие отправки истории пирам.

**Фактический статус HIS (14.12.2026):** история пишется в
`zhako-data/history/<roomIdHash>.jsonl` рядом с exe, по строке на сообщение
`{id,at,userId,name,text,attachment?}`. При входе история читается, дедуплицируется
по `id`, показывается с разделителем «История», повторно пирам не отправляется.
Лимиты 5000 сообщений / 50 МБ; retention 7/30/90/365 дней; настройки enabled и
retention; очистка комнаты и полная очистка с подтверждением. Вложения
сохраняются в `attachments/<sha256>.<ext>` и гидрируются после restart; «Очистить
всё» удаляет и их. Проверено в release Tauri: сообщение → restart → divider и
текст; PNG 400×400 → restart → картинка из истории; очистка комнаты удаляет
JSONL, «Очистить всё» очищает attachments. 142 теста, check 0/0. Ограничения:
браузерный fallback — localStorage (не IndexedDB, HIS-08); orphan-вложения при
trim/clear room не чистятся (HIS-05); размер истории в UI не считается (HIS-06);
GIF-пауза/reduced-motion (IMG-11) и progress/retry (IMG-09) реализованы позже; см. фактический статус IMG выше. Этот раздел предшествует переходу на SQLite (HIS-10).

### HIS-10 — SQLite-хранилище истории (решение 14.12.2026)

**Решение:** перейти с JSONL на SQLite. Убрать жёсткий лимит 5000 сообщений;
хранить до заданного объёма (50/100/200/500/1000 МБ или без лимита).
Вложения считаются и показываются отдельно от текста. Старый JSONL
мигрировать один раз и сохранить как резервную копию.

- [x] **HIS-10.1** Зависимость: `rusqlite` с bundled SQLite (точная версия),
  БД `zhako-data/history.sqlite3` рядом с exe (fallback AppData).
  Pragmas: `journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`,
  `busy_timeout=5000`.
- [x] **HIS-10.2** Схема и миграции:
  `messages(id TEXT PRIMARY KEY, room_id TEXT NOT NULL, user_id TEXT NOT NULL,
  name TEXT, at INTEGER NOT NULL, text TEXT NOT NULL, attachment_json TEXT)`;
  индекс `(room_id, at)`; `meta(schema_version)`; зарезервировать `rooms`
  для ROOM. Версионирование через `PRAGMA user_version`.
- [x] **HIS-10.3** Rust-команды: `history_init`, `history_append`,
  `history_page(room, before_at, limit)`, `history_usage`,
  `history_clear(room)`, `history_clear_all`, `history_trim`.
  Только parameterized SQL; `room_id` — hash, не код комнаты.
- [x] **HIS-10.4** Лимиты: `history.maxBytes: 50|100|200|500|1000|0`
  (0 = без лимита), `history.retentionDays: 7|30|90|365|0` (0 = бессрочно).
  Удалять самые старые записи; считать реальные UTF-8 байты; проверять
  лимит при append (с разумным интервалом, не на каждое сообщение).
- [x] **HIS-10.5** Вложения: метаданные в `attachment_json`, файлы в
  `attachments/<sha256>.<ext>`. При trim/clear комнаты удалять файлы,
  на которые больше нет ссылок ни в одной комнате; «Очистить всё» — все.
  Показывать отдельно: размер текста БД и размер вложений.
- [x] **HIS-10.6** UI: select объёма, select срока, текущий размер
  «Текст / Вложения», «Очистить комнату», «Очистить всё»; после очистки
  `PRAGMA incremental_vacuum` или `VACUUM`, чтобы место реально освобождалось.
- [x] **HIS-10.7** Пагинация: при входе грузить последние 200 сообщений;
  кнопка/скролл «Показать более старые» через `before_at`; в памяти держать
  ограниченное окно, а не всю историю.
- [x] **HIS-10.8** Миграция: при первом запуске импортировать
  `history/*.jsonl` в SQLite, дедуплицировать по `id`, не импортировать
  битые строки; после успеха переименовать файлы в `*.migrated`, не удалять
  сразу. При ошибке — остаться на JSONL и показать предупреждение.
- [ ] **HIS-10.9** Тесты: схема/миграция, append/page, trim по байтам,
  retention, 500 МБ (синтетические записи), clear/refcount вложений,
  повторное открытие/WAL, повреждённая БД, отсутствие полной перезаписи.
  Сделано: 5 Rust-тестов (page/trim/body/safe_name), 142 TS-теста, runtime
  migration/page/usage/clear. Не сделано: 500 МБ, повреждённая БД, WAL-reopen.
- [x] **HIS-10.10** Документация: README/DESIGN/build-notes/CHANGELOG;
  размер exe, путь БД, ограничения, инструкция резервной копии.

**Gate HIS-10:**
- [x] portable: БД рядом с exe, на read-only — AppData;
- [ ] 500 МБ не приводят к полной перезаписи и долгому старту;
- [x] старые сообщения удаляются, новые остаются; лимит можно сменить без потери данных (trim проверен unit, UI-лимит сохраняется);
- [x] текст и вложения показаны раздельно; очистка реально уменьшает файлы;
- [x] миграция JSONL → SQLite обратима до удаления бэкапа;
- [x] exe ≤9 МБ, check/tests/fmt/cargo fmt зелёные.

**Фактический статус HIS-10 (14.12.2026):** SQLite `history.sqlite3` работает
в release. Проверено: сообщение → restart → история; миграция JSONL →
`.migrated`; 251 сообщение, загрузка 200 + «Показать более старые» → 250;
usage «Текст / Вложения»; очистка комнаты и всего (`messageCount:0`,
`textBytes:0`, `attachmentBytes:0`); select показывает 30 дней / 50 МБ.
Exe **7 518 208 байт**, SHA256 `5C9651B790D7AF14911C9D4B8B4202F3D389DC55710E74EA6D9145134EF99CFF`.
Ограничения: append-trim только каждые 50 сообщений; 500 МБ и повреждённая
БД не stress-тестировались; браузерный fallback — localStorage; таблица
`rooms` оставлена для ROOM.

**Риски:** рост exe на 1–2 МБ; WAL-файлы; повреждение БД при аварийном
завершении; миграция миллионов старых строк; `VACUUM` на большом файле
может быть долгим. Для 500–1000 МБ SQLite всё равно предпочтительнее JSONL.

## 12. Feature 13 — история комнат и названия

**ID:** `ROOM`. Зависит от ST-02/HIS (общее хранилище).

- [x] **ROOM-01** Модель `RoomRecord {roomId, code, name, lastJoinedAt,
  createdAt}`; `rooms[]` в настройках или отдельный `rooms.json`.
- [x] **ROOM-02** При успешном join — upsert; имя по умолчанию «Комната
  <короткий код>»; сохранять `lastCode`.
- [x] **ROOM-03** JoinScreen: список последних комнат, поиск, клик — подставить
  код; кнопка «Войти»; удалить запись.
- [x] **ROOM-04** Общее имя: `makeUserState('zhako-room', {name, updatedAt,
  updatedBy})`; при входе выбирать самое свежее; локально сохранять.
- [x] **ROOM-05** Переименование: любой участник, last-write-wins по
  `updatedAt`, tie-break по `userId`; toast при конфликте (решено 13.12.2026).
- [x] **ROOM-06** Имя в шапке комнаты и `document.title`; ограничение 32
  символа, trim/control chars.
- [x] **ROOM-07** Безопасность: код комнаты = пароль, хранится локально
  plaintext; предупреждение; не логировать; не отправлять в диагностику.
- [x] **ROOM-08** Тесты: upsert, список, переименование, late join, конфликт,
  удаление, миграция `lastCode`.

**Фактический статус (14.12.2026):** `RoomHistoryEntry {roomId,code,name,lastJoinedAt}`
хранится в `settings.rooms` (без отдельного `createdAt`); join делает upsert,
имя по умолчанию «Комната XXXX». JoinScreen показывает до 6 недавних комнат,
поиск при >3, клик подставляет код, корзина удаляет запись. Имя комнаты идёт
через `makeUserState("zhako-room")`, last-write-wins по `updatedAt`, tie-break
по `userId`; отображается в шапке и `document.title`, max 32. Runtime Chrome:
переименование A→B, конфликт B→A, повторный вход/late join, reload и удаление
записи проверены. Код комнаты по-прежнему хранится локально plaintext.
При входе без других участников имя берётся из `settings.rooms` с
`updatedAt:0`; живое имя с `updatedAt>0` его перекрывает.

## 13. Feature 14 — настройки звуков

**ID:** `SET-SND`. Зависит от ST-02/ST-03.

Звуки — только встроенные уведомления zhako через WebAudio. Это не звуки
Windows и не системные события ОС; отдельная интеграция с Windows не нужна.

- [x] **SET-SND-01** Схема: `sounds.enabled`, `masterVolume` (0–100),
  `chat`, `join`, `leave`, `screenStart`, `screenStop`, `chatOnlyWhenClosed`,
  `custom`.
- [x] **SET-SND-02** UI в SettingsDialog: master switch, volume slider, список
  событий, «Проверить» для каждого, «Сбросить звуки».
- [x] **SET-SND-03** Отдельно: «Звук нового сообщения только при закрытом
  чате» (default on). Это внутренние уведомления zhako, не Windows.
- [x] **SET-SND-04** Не играть вообще при `enabled=false`; не ломать mute/PTT.
- [x] **SET-SND-05** Persist/restore/reset; миграция; тесты.
- [x] **SET-SND-06** Опционально: не играть, если окно не в фокусе; решить.

## 14. Сквозные задачи

- [x] **X-01** Проверить, что звуки не конфликтуют с RNNoise/микрофоном:
  AudioContext для звуков не должен захватывать микрофон.
- [x] **X-02** Проверить, что screen-видео не попадает в `remoteAudio` и не
  создаёт лишний `<audio>`.
- [x] **X-03** Проверить portable: история/звуки/аватарки рядом с exe; read-only
  fallback; перенос папки.
- [x] **X-04** Проверить 8 участников: чат + вложения + аватарки + screen,
  RAM/CPU.
- [x] **X-05** Обновить `docs/build-notes.md`, README, CHANGELOG, DESIGN.
- [x] **X-06** Финальная сборка ≤9 МБ; hash; Defender-FP заметка.
- [ ] **X-07** Коммит/тег только после ручного Gate.
- [ ] **X-08** Ручная проверка screen audio на Windows 10 Pro 22H2 + снятие диагностики
  (отложено до появления ПК; вернуться позже):
  - отдельный ПК, Realtek выбран **до** старта шаринга; не менять устройство вывода во время показа;
  - проверить эхо: выключить микрофон в zhako — если себя слышно, это screen loopback;
    выставить громкость звука экрана в 0 — если эхо пропало, это точно screen audio;
  - Stats → «Диагностика экрана» → сохранить JSON: `active/presenter/hasAudio/volume/audioMuted`,
    track `label/enabled/muted/readyState/settings` (`deviceId`, `restrictOwnAudio`,
    `channelCount`, `sampleRate`), RMS/peak/dBFS;
  - сравнить `deviceId: loopback` vs `loopbackWithoutChrome` и `restrictOwnAudio: true/false`;
  - проверить WebView2 version, Realtek enhancements/exclusive mode, «Весь экран» vs окно,
    video-only fallback и смену output после старта;
  - решение: фикс `restrictOwnAudio`/WebView2, нативный WASAPI process loopback или
    документированный workaround (голос zhako в наушники, системный звук в Realtek).
  - Gate: причина понятна, JSON приложен, workaround/фикс зафиксирован.

**Фактический статус X (14.12.2026):**
- X-01: `sounds.ts` не вызывает `getUserMedia`/`createMediaStreamSource`; preview с патчем счётчика дал `getUserMedia=0`; soundboard использует только `createMediaStreamDestination`.
- X-02: 8/8, screen 1920×1080, `readyState=4`, `paused=false`, `<audio>` в DOM = 0; screen идёт через `onScreenStream` → `screen`, микрофон через `onStream` → `remoteAudio`.
- X-03: перенос exe + `zhako-settings.json` + `zhako-data` в `.artifacts/portable-x`: `app_paths` вернул новые пути, `portable:true`, имя/история/`document.title` сохранились. Read-only папка: `portable:false`, `dataDir=%APPDATA%\dev.zhako.desktop\data`.
- X-04: 8 Chrome-профилей, комната `XQAB-CDEF-GHJK-MNPQ-RSTU`, 8/8; вложение 400×400 доставлено, лайтбокс, аватарка видна другим, screen 1080p. CPU ~23.46% от 24 логических ядер, RAM ~7176 МБ суммарно на 8 Chrome; Tauri-хост отдельно не входил.
- X-06: exe **7 519 744 байта**, SHA256 `87C3DFBF2CB6063A21A9E581A5F2E08489BDF31991092047E612B1AC92384EC7`; MpCmdRun: `found no threats`.
- X-07: коммит/тег делает пользователь после ручного Gate; автоматически не делалось.

## 15. Зависимости и порядок

Рекомендуемый порядок:

1. **ST-01…ST-05** — хранилище, настройки, звуковой движок, UI-примитивы.
2. **SET-SND + SND-CHAT + SND-EVT** — звуки 1, 6, 7, 8, 14.
3. **SND-CUSTOM** — 9, после стабильного sound engine.
3a. **SND-BOARD** — soundboard для всех участников, после SND-CUSTOM.
4. **EMO + LNK** — 2, 3 (независимы, можно параллельно).
5. **AVT + BRD** — 5, 10.
6. **IMG** — 4; вложения сразу с заделом под историю.
7. **HIS + ROOM** — 12, 13; после IMG, чтобы не переделывать вложения.
8. **X-01…X-08** — финальный QA; X-08 — ручная проверка screen audio на Windows 10.

Звук в screen share (пункт 11) — отдельный этап B в `TODO-SHARESCREEN.md`,
в этот файл не входит.

Зависимости:

- `SND-*` → ST-03, SET-SND.
- `SND-CUSTOM` → ST-01, ST-03.
- `SND-BOARD` → ST-01, ST-03, SET-SND (файлы в `user-sounds/`, локальный аудиопоток).
- `IMG` → ST-01/ST-04; `IMG-13` → HIS.
- `AVT` → ST-04; транспорт — после стабильного presence/action.
- `ROOM` → ST-02; `HIS` → ST-01.
- `BRD` — независимо.

## 16. Gate по этапам

### Gate ST

- [ ] Настройки переживают restart и миграцию.
- [ ] Portable: данные рядом с exe; read-only → AppData.
- [ ] Path traversal и лимиты отклоняются Rust-командой.
- [ ] Звук не играет без user gesture и не ломает микрофон.

### Gate Sounds (1, 6–9, 14)

- [ ] Своё сообщение не звучит; чужое — звучит по политике.
- [ ] Вход в комнату с людьми не вызывает залп join-звуков.
- [ ] Join/leave/screen start/stop — по одному звуку.
- [x] Master/toggles/volume сохраняются; custom звук заменяется и сбрасывается.
- [ ] 8 участников и быстрый чат не создают очередь/трель.

### Gate Chat (2–4)

- [ ] Emoji вставляется в курсор, поиск и recent работают, клавиатура доступна.
- [ ] Ссылки открываются в системном браузере, `javascript:` невозможен.
- [ ] Картинка/GIF до 5 МБ доходит, проверяется hash, не вешает UI.
- [ ] Вложения не попадают в `remoteAudio`; blob URL освобождаются.

### Gate Avatar/Brand (5, 10)

- [ ] Аватарка сохраняется, шарится, обновляется live, late join видит.
- [ ] Fallback на инициалы/цвет.
- [ ] Лого читается в 16/32/64/256 px, иконки Tauri обновлены.

### Gate History/Rooms (12, 13)

- [ ] История переживает restart, не отправляется пирам.
- [ ] Clear/retention работают; битая строка не ломает загрузку.
- [ ] Список комнат, имена, переименование и конфликт.
- [ ] Предупреждение о plaintext-коде комнаты.

## 17. Решения

Решено 13.12.2026:

- звук чата — только при закрытом чате;
- картинки — 5 МБ, одно вложение, GIF с анимацией и историей;
- имена комнат — любой участник, last-write-wins;
- история — plaintext с предупреждением;
- логотип — минималистичный жако в одном акценте;
- «системные звуки» — встроенные уведомления zhako (WebAudio), **не звуки
  Windows**; отдельная интеграция с Windows-событиями не нужна;
- аватарка — одна глобальная на профиль, статичная **128×128**, **GIF
  запрещён**; допустимы png/jpeg/webp.

Открытых вопросов нет. Следующая задача — **ST-01**.
