# TODO — План A (Tauri 2 + WebView + WebRTC mesh)

> Статус: **MVP 0.6.0 готов (21.12.2026)**: улучшения soundboard — папки, DnD-сортировка (`Alt+↑/↓`), поиск по имени, пакетная загрузка и session-only mute звуков участника на `PeerTile`; версия 0.6.0 (release exe 9 101 312 байт, SHA256 `610EC2EB72855694DEAD9431B021B459965F776028EDF5A8673167A3F0D1B35D`). Ранее: закреплённые сообщения (PIN/JUMP) и поиск по чату (SEARCH), новый логотип zhako от [knbik](https://github.com/knbik). M2 пройден через разные сети. Реализованы чат с историей SQLite, вложения, комнаты, аватарки, звуки/soundboard, показ экрана со звуком, фоновая музыка с CC0-атмосферой, изменяемые панели и поиск. Открыты M5-06 (чистая Win11 VM), M6* (TURN) и стресс SEARCH-5.2 (10k/50 МБ).
> Основа: [`docs/path-a.md`](docs/path-a.md). Дизайн: [`DESIGN.md`](DESIGN.md).

## Как пользоваться

- Каждая задача — один проверяемый шаг; после проверки ставим `[x]`.
- После этапа — **Gate**: ручная проверка критериев. Без gate дальше не идём.
- Один коммит на задачу или логическую группу (2–3 задачи).
- Версии зависимостей фиксируем; «latest» в конфигах не оставляем.
- MVP не расширяем: 8 участников, без чата, записи, аккаунтов и мобилок.
- Секреты (код комнаты, пароль) не логируем и не отправляем в телеметрию.

---

## 0. Подготовка окружения (dev-only)

- [x] **ENV-01** Переключить Rust на MSVC-таргет: `rustup toolchain install stable-x86_64-pc-windows-msvc`, `rustup default stable-x86_64-pc-windows-msvc`; проверить `rustc -vV` (host = msvc). ✅ host = `x86_64-pc-windows-msvc`, rustc 1.93.1.
- [x] **ENV-02** Установить Visual Studio Build Tools: workload «Desktop development with C++», MSVC v143, Windows 10/11 SDK. Проверить `where cl` в Developer PowerShell. ✅ Build Tools 2022: MSVC 14.44.35207, Windows SDK 10.0.26100.0; `rustc` тестовый exe собирается и запускается.
- [x] **ENV-03** Установить Node.js LTS (22.x) + npm; зафиксировать версии `node -v`, `npm -v`. ✅ фактически Node v24.11.1 (Active LTS), npm 11.6.2 — совместимо с Vite/Tauri.
- [x] **ENV-04** Проверить WebView2 Runtime: `Get-ItemProperty "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"` или `edge://version`. Записать версию. ✅ 158.0.4370.61.
- [x] **ENV-05** Проверить, что порт 1420 свободен (Vite), и что есть ~5 ГБ на диске под `target/`. ✅ порт свободен, 355 ГБ на F:.
- [x] **ENV-06** Дополнить `.gitignore`: `node_modules/`, `dist/`, `src-tauri/target/`, `.svelte-kit/`, `*.log`, `.env*`; проверить `git status` (не игнорируем нужное). ✅
- [x] **ENV-07** Добавить dev-инструменты: Prettier + `prettier-plugin-svelte`, `svelte-check`, `rustfmt`; команды `npm run check`, `npm run fmt`. ✅ prettier 3.10.2 + plugin 4.2.0, `.prettierrc.json`, `.prettierignore`, скрипты `fmt`/`fmt:check`; `rustfmt`/`clippy` в toolchain.

**Gate ENV:** ✅ `cargo build` пустого Rust-проекта проходит (`CARGO_BUILD_OK`); `npm -v` 11.6.2; WebView2 158.0.4370.61; `git status` без build-мусора, `.idea/` добавлен в `.gitignore`.

---

## 1. M0 — скаффолд, UI-каркас, микрофон, loopback

### 1.1 Проект и конфиг

- [x] **M0-01** Создать Tauri 2 + Svelte 5 + TypeScript проект (`npm create tauri-app@latest`), имя `zhako`, identifier `dev.zhako.desktop`, фронтенд в `src/`, Rust в `src-tauri/`. ✅ SvelteKit-шаблон заменён на чистый Svelte 5 + Vite; структура совпадает с `docs/path-a.md`.
- [x] **M0-02** Зафиксировать версии: Tauri 2.x, Svelte 5, Vite, TypeScript, Tailwind 4; убрать `^`/`latest` из `package.json` для ключевых пакетов; `Cargo.toml` — точные версии. ✅ все версии exact; Tauri 2.13.0, Svelte 5.60.2, Vite 8.4.2, TS 6.0.3, Tailwind 4.3.5.
- [x] **M0-03** Настроить окно в `tauri.conf.json`: 720×560, min 420×520, title `zhako`, нативные decorations, `resizable: true`; проверить запуск `npm run tauri dev`. ✅ плюс `theme: Dark` и `backgroundColor: #0b0c0f`; проверено на release-exe (dev-сервер отдельно не запускался).
- [x] **M0-04** Сгенерировать иконки (`npm run tauri icon` из `app-icon.png`), проверить, что окно и exe не используют дефолтную Tauri-иконку.
- [x] **M0-05** Прописать CSP из `docs/path-a.md` §9.2 в `tauri.conf.json`; проверить, что dev-сборка не ломается. ✅ CSP + devCsp; release-сборка грузит шрифты и стили без ошибок.
- [x] **M0-06** Добавить `capabilities/default.json` с минимальными правами (core, без лишних plugin-permissions); проверить `npm run tauri dev`.

### 1.2 Стили и дизайн-система

- [x] **M0-07** Подключить Tailwind 4 через `@tailwindcss/vite`; проверить сборку и hot reload.
- [x] **M0-08** Создать `src/app.css`: reset, `--z-*` переменные из `DESIGN.md` §11, базовые `body`/`button`/`input` правила, `color-scheme: dark`.
- [x] **M0-09** Замапить токены в Tailwind `@theme` (цвета `z-*`, радиусы, spacing); запретить дефолтные цвета в компонентах (только токены).
- [x] **M0-10** Подключить шрифты локально через `@fontsource-variable/inter` и `@fontsource-variable/jetbrains-mono` (subset latin + cyrillic), без Google Fonts; проверить, что DevTools не ходит во внешнюю сеть за шрифтами.
- [x] **M0-11** Подключить `lucide-svelte`; создать `IconButton.svelte` (40×40, `aria-label` обязателен, focus-ring из токенов).

### 1.3 Каркас UI (на моках, без RTC)

- [x] **M0-12** Создать state machine `src/lib/stores/session.svelte.ts`: `idle | joining | connected | reconnecting | error`, поля `roomCode`, `userId`, `error`, `peers`; unit-тест переходов.
- [x] **M0-13** Собрать `App.svelte`: переключение Join/Room по состоянию, глобальный контейнер, `prefers-reduced-motion`.
- [x] **M0-14** Собрать `JoinScreen.svelte` по `DESIGN.md` §4.1: логотип, поле кода (uppercase, группы по 4), «Войти», «Создать комнату», зона ошибки; состояния `idle/joining/error`.
- [x] **M0-15** Собрать `RoomScreen.svelte` на мок-данных: top bar (код, копировать, `N/8`, качество), сетка 1–8 плиток, отступы и брейкпоинты из `DESIGN.md`.
- [x] **M0-16** Собрать `PeerTile.svelte`: аватар-инициалы, имя, статус, mute-иконка, кольцо речи (заглушка через prop `speaking`), состояние `lost`.
- [x] **M0-17** Собрать `ControlBar.svelte`: mic, PTT, settings, leave; 64px, hairline сверху; disabled-состояния.
- [x] **M0-18** Собрать `SettingsDialog.svelte`: селекты устройств (моки), поле хоткея, версия; закрытие Esc/overlay, focus trap. ✅ нативный `<dialog>` c Esc/overlay; hotkey показан текстом; выходной селект пока не подключён к `setSinkId` (M3-08).

### 1.4 Аудио

- [x] **M0-19** Реализовать `src/lib/rtc/media.ts`: `getUserMedia` с параметрами из `docs/path-a.md` §7.1 (mono, 48 kHz, AEC/NS/AGC); вернуть `MediaStream`.
- [x] **M0-20** Проверить в WebView2: запрос доступа к микрофону появляется и поток выдаётся. Если wry авто-отклоняет — реализовать `PermissionRequested` через `webview2-com` в `setup()`. ✅ prompt появляется, после Allow поток идёт: 48 kHz, mono, AEC/NS/AGC, устройство Brio 90. Проверено через CDP (`edge://permission-request-dialog` → allow). Fallback не нужен.
- [x] **M0-21** Реализовать маппинг ошибок микрофона: denied / not found / busy / insecure context → человеческие тексты, без кодов.
- [x] **M0-22** Реализовать `src/lib/rtc/levels.ts`: `AnalyserNode` (fftSize 512), RMS раз в 100 мс, гистерезис −38/−45 dBFS, сглаживание 300 мс; чистую функцию порога покрыть unit-тестами.
- [x] **M0-23** Добавить «Проверить микрофон» в Settings: локальный monitor-toggle (по умолчанию off) + live meter; предупреждение про наушники/эхо.
- [x] **M0-24** Проверить loopback: с включённым monitor слышно себя, meter реагирует, при mute — тишина. ✅ Пользователь подтвердил loopback и физический mute FIFINE K678; monitor исправлен — теперь открывает выбранный микрофон, а не устройство по умолчанию.

### 1.5 Первая сборка

- [x] **M0-25** Собрать `npm run tauri build -- --no-bundle`; замерить размер `zhako.exe`, записать в `docs/path-a.md` или отдельный `docs/build-notes.md`. ✅ **4.57 MB** (4 795 904 байт), записано в `docs/build-notes.md`.
- [x] **M0-26** Пройти ручной чек-лист M0: запуск exe, join-экран, микрофон, monitor, meter, settings, закрытие, повторный запуск. ✅ Все пункты подтверждены; чек-лист в `docs/build-notes.md`.
- [x] **M0-27** Зафиксировать известные проблемы M0 (WebView2 permission, Linux, размер) в `docs/build-notes.md`. ✅ создан `docs/build-notes.md`.

**Gate M0:**

- [x] Микрофон работает в WebView2 (или есть рабочий fallback). — prompt + поток 48 kHz mono подтверждены.
- [x] Loopback слышен, mute работает, meter адекватный. — подтверждено пользователем.
- [x] UI-каркас соответствует `DESIGN.md` (один акцент, без теней/градиентов). — проверено по скриншотам join-экрана.
- [x] Размер exe измерен и укладывается в бюджет ≤ 9 МБ. — 4.57 MB.
- [x] `npm run check` и unit-тесты зелёные. — 0 errors, 12 тестов passed.

---

## 2. M1 — Trystero, две сессии, звук между ними

- [x] **M1-01** Установить `trystero@0.27.x`, `@noble/hashes` (blake3), `vitest`; проверить фактический API (`joinRoom`, `getSelf`, `onPeerStream`, `getPeers`) на установленной версии. ✅ `trystero@0.27.0` (реэкспорт `@trystero-p2p/nostr`), `@noble/hashes@2.5.0`; API проверен по типам и исходникам.
- [x] **M1-02** Реализовать `src/lib/rtc/code.ts`: нормализация (trim/lower/пробелы/дефисы), генерация 5×4 base32 (алфавит без `0/O/1/I/L`), форматирование и парсинг; unit-тесты (включая невалидные коды). ✅ 6 тестов.
- [x] **M1-03** Реализовать `roomId = hex(blake3("zhako:room:" + code))[..16]` в `code.ts`; unit-тест на стабильность и разные коды. ✅
- [x] **M1-04** Реализовать `src/lib/rtc/room.ts`: обёртка над `joinRoom({appId:'zhako', password, maxUsers:8}, roomId)`, `getSelf`, `leave`, типизированные callbacks; без ручных offer/answer. ✅
- [x] **M1-05** Подключить room lifecycle к session store: `joining` → `connected` после self + первого peer; `onError` → `error`; `leave` → `idle`. ✅ Вход в пустую комнату разрешён сразу после `getSelf` — так можно создать комнату и ждать гостей.
- [x] **M1-06** Добавить локальный stream в комнату (`addStream`), обработать `onPeerStream` с `{replay:true}`, создавать `<audio>` на каждого peer, удалять при leave. ✅ Плюс `addStream(..., {target})` на `onUserJoin`: 0.27.0 не запоминает поток для поздних пиров.
- [x] **M1-07** Реализовать roster: `onUserJoin/onUserLeave` + `getPeers()`; store `peers: Map<userId, {connection, direct, hops}>`; очистка ресурсов при выходе. ✅ Плюс `onPeerLeave` fallback и reconcile раз в 2 с: `onUserLeave` иногда не приходит.
- [x] **M1-08** Подключить mute к `track.enabled = false/true` (без `stop()`), синхронизировать UI и иконку. ✅ Mute синхронизируется через `makeUserState('zhako-presence')`.
- [x] **M1-09** Подключить PTT-кнопку: hold → enabled, release → disabled; без глобального хоткея (он в M3). ✅
- [x] **M1-10** Подключить индикатор речи для удалённых потоков: отдельный `AudioContext`/`AnalyserNode` на поток, RMS → store → кольцо в `PeerTile`. ✅ Один общий `AudioContext` на все потоки, `SpeakingDetector` на пира.
- [x] **M1-11** Тест «две сессии»: два таба Vite (Chrome/Edge) в одной комнате; затем два Tauri-инстанса (в dev временно обойти `single-instance`, иначе второй процесс завершится). ✅ Два профиля Chrome через CDP + связка Tauri release ↔ Chrome. Два Tauri-инстанса делят WebView2 user data/userId, поэтому заменены на Tauri + браузер.
- [x] **M1-12** Проверить обмен: оба слышат друг друга, mute одного виден/слышен у другого, leave убирает плитку и освобождает audio. ✅ RTP audio в обе стороны, mute/PTT, leave.
- [x] **M1-13** Добавить базовый `stats.ts`: `pc.getStats()` раз в 2 с, RTT и packet loss; вывести компактно в top bar. ✅ `0 ms` на локальной машине; loss показывается при ≥0.1%.

**Gate M1:**

- [x] Две сессии в одной комнате слышат друг друга. — RTP `inbound-rtp`/`outbound-rtp` audio в обе стороны.
- [x] Roster и плитки совпадают с реальными участниками. — 2/8, имена из userId, leave очищает.
- [x] Mute/PTT/индикатор речи работают в обе стороны. — mute-иконка и PTT подтверждены; remote speaking через AnalyserNode.
- [x] Leave не оставляет «висячих» audio/соединений. — `remoteAudio.detach` + reconcile.
- [x] Нет утечек микрофона после выхода из комнаты. — RoomScreen cleanup `audio.stop()`, треки останавливаются.

---

## 3. M2 — две машины через интернет

- [x] **M2-01** Собрать debug-exe для второй машины (`tauri build --no-bundle` или dev-сборка), передать без установки. ✅ Windows native exe 5.31 MB + Mac Chrome dev.
- [x] **M2-02** Тест в одной LAN: обе машины в комнате, звук в обе стороны; зафиксировать типы ICE-кандидатов (host/srflx/relay). ✅ 2/8, звук в обе стороны, mute/PTT, stats; ICE host/host UDP (Tauri + Chrome).
- [x] **M2-03** Тест через интернет (разные сети): вход по коду, соединение, замер RTT и потерь. ✅ 11.12.2026 Windows + Mac (iPhone hotspot): 2/8, звук в обе стороны, `srflx/srflx` UDP, RTT 60/69 ms, loss 0–0.32%, jitter 3–6 ms.
- [x] **M2-04** Проверить поведение при неудачном ICE: таймаут, понятная ошибка, кнопка «повторить», возврат в `idle`. ✅ join timeout 20 с (`joinTimeout`, поздний room закрывается), ICE `failed/closed` → плитка «нет связи», `connected` → восстановление; после ошибки JoinScreen сохраняет код и кнопку для повторного входа. Ограничение: Trystero резолвит room даже при мёртвом релее, поэтому сценарий «1/8 и тишина» остаётся на диагностику/подсказку.
- [x] **M2-05** Сравнить стратегии сигналинга (default / nostr / mqtt): время входа, стабильность, доступность релеев; выбрать основную. ✅ Nostr проверен в LAN и разных сетях; MQTT не сравнивался, оставлен как fallback. 13.12.2026: добавлен `refreshSignaling` при 1/8 (переподключение сокетов и повторная подписка), пул pinned-релеев расширен до 8.
- [x] **M2-06** Записать результаты (RTT, loss, candidate types, выбранные релеи) в `docs/build-notes.md`. ✅ раздел M2.

**Gate M2:**

- [x] Две машины в разных сетях соединяются и слышат друг друга. ✅ Windows + Mac (iPhone hotspot), 2/8, звук в обе стороны.
- [x] Есть замер RTT/loss и понимание, когда нужен TURN. ✅ `srflx/srflx` UDP; RTT 60/69 ms, loss 0–0.32%; TURN нужен при symmetric NAT/CGNAT.
- [x] Ошибка соединения объясняется пользователю, а не молчаливому зависанию. ✅ 20-секундный таймаут с текстом, `room-full`, «нет связи» при ICE failed, SAS/диагностика и подсказка про код комнаты; повторный вход с того же экрана.

---

## 4. M3 — mesh 4–6, лимит, устройства, глобальный PTT

- [x] **M3-01** Включить `maxUsers: 8` как реальный лимит; обработать `room-full` и показать «В комнате уже 8 участников». Проверено: 9-я сессия получает сообщение примерно через 16 с, 8 существующих остаются в комнате.
- [x] **M3-02** Подключить реальный roster к `RoomScreen`: счётчик `N/8`, сортировка (говорящие выше/стабильная), пустые слоты не рисуем.
- [x] **M3-03** Довести `PeerTile`: speaking ring от `--level`, mute, lost, connection quality (success/warning/danger + текст).
- [x] **M3-04** Провести mesh-тест на 4–6 сессиях (табы/машины): звук, CPU, RAM, джиттер; зафиксировать деградацию. Фактически проверено 8/8: RTT 0–1 ms, loss 0%, jitter 0–2 ms, bitrate 19–32 kbps, CPU ~5.2% от 24 ядер, RAM WebView2 ~517 MB.
- [x] **M3-05** Проверить пароль: неверный код не входит; в релее нет открытого кода; время входа с PBKDF2 замерено. Код — это и есть идентификатор комнаты (`roomId = blake3`), поэтому «неверный» код открывает другую пустую комнату, а не показывает ошибку. PBKDF2 600k ≈ 95 ms; SDP/ICE шифруются ключом из кода. Прямой дамп Nostr-релея не делали.
- [x] **M3-06** Подключить `tauri-plugin-global-shortcut`: PTT `Ctrl+Shift+Space` press/release из любого окна; конфликт хоткея → понятная ошибка, fallback на кнопку. Проверено реальным `SendKeys` при фокусе на другом окне: Pressed/Released приходят, mute восстанавливается. ACL: `allow-register`, `allow-unregister`, `allow-is-registered`.
- [x] **M3-07** Реализовать смену входного устройства: `enumerateDevices` → `getUserMedia({deviceId:{exact}})` → `room.replaceTrack(old, new)` без пересоздания PC; проверить, что соединение не рвётся. Проверено на FIFINE K678 во время звонка.
- [x] **M3-08** Реализовать смену выходного устройства: `setSinkId` на всех `<audio>`; если не поддержано — скрыть/disable с пояснением. WebView2 поддерживает; проверено переключение на Realtek.
- [x] **M3-09** Добавить панель stats по каждому peer (RTT, loss, jitter, bitrate) в dev-режиме или по клику на индикатор. Диалог открывается кнопкой Activity; исправлен ключ статистики (peer connection id → userId).
- [x] **M3-10** Добавить unit-тесты: state machine (все переходы), VAD-порог, код/roomId; прогнать `npm run check`. 28 тестов, 4 файла.
- [x] **M3-11** Исправить найденные баги M3 и обновить `docs/path-a.md` §7/§8, если поведение отличается от плана. Обновлены path-a, build-notes, README.

**Gate M3:**

- [x] Комната на 5 человек стабильно работает 10+ минут. Проверено на 8 сессиях: roster 8/8 остаётся стабильным более 10 минут, remote audio live, RTT 0–1 ms.
- [x] 9-й получает `room-full`, а не зависает.
- [x] Смена mic/speaker не рвёт звонок.
- [x] Глобальный PTT работает в фоне и не залипает.
- [ ] CPU/RAM в рамках: RAM < 150 МБ, CPU без устойчивых 100%. CPU — да (~5.2% от 24 ядер). RAM — нет: WebView2-дерево ~517 MB (Chromium-база). Это ограничение выбранного стека; для RAM < 150 МБ нужен путь B (нативный Rust).

---

## 5. M4 — ссылки, настройки, reconnect, SAS

- [x] **M4-01** Подключить `tauri-plugin-deep-link`: регистрация `zhako://join/<code>`, парсинг кода, открытие Join с предзаполненным полем; учесть, что для portable-exe регистрация ручная. Сделано: `register_all()` при каждом старте (HKCU), `getCurrent` + `onOpenUrl`, разбор `zhako://join/...`.
- [x] **M4-02** Подключить `tauri-plugin-single-instance`: второй запуск передаёт аргументы первому и выходит; проверить deep link через второй запуск. Сделано: плагин 2.5.5 с feature `deep-link`, окно поднимается и фокусируется.
- [x] **M4-03** Подключить `tauri-plugin-store`: сохранять устройства, хоткей, последний код; выбрать расположение (рядом с exe для portable, fallback AppData) и задокументировать. Сделано: `zhako-settings.json` рядом с exe, probe на запись, fallback `%APPDATA%\dev.zhako.desktop`.
- [x] **M4-04** Реализовать reconnect: peer вернулся → повторный `addStream`/attach; потеря сети → `reconnecting`, восстановление → `connected`; не дублировать плитки. Сделано: `online/offline`, `ZhakoRoom.resync()`, reconcile не удаляет пиров офлайн.
- [x] **M4-05** Реализовать `src/lib/rtc/sas.ts`: `blake3(roomId + ":" + userId)` → 4 байта → 4 эмодзи (таблица 64, 6 бит); unit-тесты на фиксированных векторах. Сделано: 64 эмодзи, фиксированные векторы.
- [x] **M4-06** Показать SAS в `PeerTile` (hover/клик) + короткий `userId` (6 base32); добавить «печать состава» `blake3(sorted userIds)` → 4 эмодзи в top bar. Сделано: tooltip по hover/click/focus, seal с roomId.
- [x] **M4-07** Реализовать копирование invite-ссылки и кода; предупреждение «ссылка содержит ключ комнаты, не публикуйте». Сделано: отдельная кнопка ссылки и toast-предупреждение.
- [x] **M4-08** Довести `SettingsDialog`: реальные устройства, смена хоткея, версия, сброс настроек; сохранение и восстановление. Сделано: capture-хоткей с модификатором, reset, версия из Tauri, путь хранения.
- [x] **M4-09** Accessibility-проход: focus по Tab, `aria-label` у иконок, `aria-live` на join/leave/lost, контраст ≥ 4.5:1, цели ≥ 40 px, reduced motion. Сделано: aria-live announcements, focus-visible, hit-area 40px, `ink-tertiary` поднят до 4.5:1.
- [x] **M4-10** Централизовать строки RU в одном модуле (без i18n-фреймворка), чтобы позже добавить EN без переписывания компонентов. Сделано: `src/lib/i18n/ru.ts`.
- [x] **M4-11** Проверить сценарий «перезапуск пира»: вышел/вернулся, roster и звук восстановились, SAS совпадает у всех. Проверено на Tauri + Chrome: 2/8 без дублей, 27–30 kbps после возврата.

**Gate M4:**

- [x] Перезапуск участника возвращает его в комнату без дублей.
- [x] SAS и печать состава совпадают у всех участников.
- [x] Настройки переживают перезапуск приложения.
- [x] Deep link открывает Join с кодом (там, где зарегистрирован).
- [x] Клавиатурная навигация проходит весь основной сценарий (Tab по 11 элементам комнаты).

---

## 6. M5 — полировка, portable, README, CI

- [x] **M5-01** Аудит состояний: пустая комната, 1 участник, 8 участников, потеря сети, отказ микрофона, `room-full`, долгий вход (PBKDF2) — везде текст и выход. ✅ 1/8, 8/8, offline/online toast, отказ микрофона («Доступ к микрофону запрещён…»), `room-full` при полной комнате ~1.9 с; PBKDF2 ~95 ms.
- [x] **M5-02** Визуальный QA по `DESIGN.md`: только токены, один акцент, нет теней/градиентов/glass, корректные радиусы и типографика. ✅ join/room/settings/stats; компактный режим >6 плиток; `ink-tertiary` #848993.
- [x] **M5-03** Профилировка: 6 пиров, 10 минут; убрать лишние ре-рендеры, проверить, что AnalyserNode не грузит UI, audio-элементы переиспользуются. ✅ 6 Chrome-пиров, 10 минут: roster 6/8 стабилен, JS heap 11.4–12.6 MB, DOM 215 узлов, 5 peer connections, `<audio>` не растут, утечек нет; CPU ~3.3% от 24 ядер.
- [x] **M5-04** Release-профиль: `opt-level=3`, `lto=fat`, `codegen-units=1`, `panic=abort`, `strip`; `RUSTFLAGS=-C target-feature=+crt-static`; собрать и проверить размер. ✅ exe 5 314 048 байт; `dumpbin` без VC++ DLL.
- [x] **M5-05** Проверить portable-сценарий: exe на флешке/в пустой папке, настройки рядом, нет записи в реестр (кроме deep link), нет установки. ✅ portable:true; read-only → AppData; реестр только `HKCU\Software\Classes\zhako`.
- [ ] **M5-06** Тест на чистой Windows 11 VM без Rust/Node/VS: exe запускается, микрофон работает, входящий звонок возможен. ⛔ заблокировано: Hyper-V есть, VM/ISO нет; ручная проверка.
- [x] **M5-07** Обновить README: что это, как запустить, ограничения (8 человек, NAT/TURN, SmartScreen, WebView2, Linux experimental), сборка, лицензия. ✅
- [x] **M5-08** CI GitHub Actions `windows-latest`: `npm ci`, кэш cargo/npm, `npm run check`, unit-тесты, `tauri build --no-bundle`, артефакт exe, проверка размера ≤ 9 МБ. ✅ CI проверен пользователем (зелёный); добавлен `release.yml` на теги `v*` — portable exe + SHA256 в GitHub Release.
- [x] **M5-09** Добавить third-party notices: Tauri (MIT/Apache-2.0), Trystero (MIT), Svelte (MIT), Tailwind (MIT), Lucide (ISC), Inter/JetBrains Mono (OFL). ✅ `THIRD_PARTY_NOTICES.md`.
- [x] **M5-10** Финальный чек-лист MVP и версия `0.1.0`; тег/релиз — по команде. ✅ `CHANGELOG.md`, версия 0.1.0 во всех манифестах.
- [x] **M5-11** Обновить `docs/path-a.md` по факту реализации (что оказалось иначе, какие версии, какие ограничения). ✅

**Gate M5:**

- [ ] Один exe запускается на чистой Win11 и работает без установки. ⛔ ручная проверка (нет VM), локально portable проверен на текущей Win10/11.
- [x] Размер ≤ 9 МБ; CI workflow готов и проверяет размер; фактический запуск CI на GitHub не выполнялся.
- [x] README честно описывает ограничения.
- [x] Нет сетевых запросов за шрифтами/ассетами: шрифты и иконки в бандле.

---

## 7. M6* — TURN fallback (опционально, после MVP)

- [ ] **M6-01** Решить, нужен ли TURN: собрать статистику, у скольких пользователей symmetric NAT/CGNAT.
- [ ] **M6-02** Поднять coturn (или взять managed TURN), добавить ICE-серверы в конфиг Trystero/PC, хранить креды вне репозитория.
- [ ] **M6-03** Проверить пира за symmetric NAT: соединение через relay, звук, задержка; показать в UI «через relay».
- [ ] **M6-04** Описать стоимость/трафик и политику «TURN видит только шифрованный SRTP» в README.

**Gate M6:** пир за симметричным NAT подключается; в UI понятно, идёт ли трафик напрямую или через relay.

---

## 8. Сквозные задачи

- [x] **X-01** Вести `docs/build-notes.md`: версии, размеры, результаты замеров, известные баги. Заполняется на M0, M1, M3.
- [x] **X-02** На каждом Gate перечитывать риски из `docs/path-a.md` §13 и отмечать, что подтвердилось/изменилось. Риски WebView2/эха/PBKDF2 проверены; RAM-риск подтвердился.
- [x] **X-03** Security-проход перед M5: CSP, capabilities, отсутствие кода комнаты в логах, `track.enabled` при mute, очистка stream при leave. ✅ CSP без `unsafe-eval`; capabilities без fs/http/shell; код комнаты не логируется; mute через `track.enabled=false`; leave останавливает room/audio/mic.
- [x] **X-04** Список post-MVP (не делать сейчас): TURN по умолчанию, супернода/mix-minus, forwarding, EN-локаль, запись, screen share, мобилки. ✅ зафиксирован в `docs/path-a.md` §15.
- [x] **X-05** Ник участника и аватарки: `displayName` в настройках, presence `{ muted, name }`, фолбэк «Гость XXXX», live-обновление; цвет аватарки — FNV-1a от `userId` → 10 приглушённых цветов. Проверено двумя Chrome, скриншот `.artifacts/name-avatars.png`.

---

## Порядок выполнения

`ENV → M0 → M1 → M3 → M4 → M5 → M2 (проверка) → (M6*)`

M2 проверяется сейчас на Windows + MacBook Air M1 (Chrome). LAN, reconnect и разные сети (iPhone hotspot) пройдены; настройки после перезапуска исправлены.
M0 и M1 можно частично параллелить по UI/аудио, но Gate M0 закрывается до M2.
M3 формально зависит от M2, но реализован и проверен локально на 8 сессиях; M4 — от M3; M5 — от M4.

## Текущая точка

ENV, M0, M1, M3, M4, M5 и M2 закрыты. M2-03 пройден 11.12.2026: Windows + Mac через iPhone hotspot, 2/8, `srflx/srflx` UDP, RTT 60/69 ms, loss 0–0.32%. M2-04 реализован: join timeout 20 с, ICE failed/closed → «нет связи», повторный вход. 12.12.2026 добавлены ники и аватарки (X-05). 13.12.2026 добавлен discovery-watchdog (`refreshSignaling`) и нормализация кода внутри `ZhakoRoom.connect`; pinned-пул расширен до 8 релеев, добавлены ephemeral-чат, показ экрана без звука и fullscreen. 14.12.2026 выпущен **0.5.0**: SQLite-история чата, вложения с прогрессом/GIF-паузой, комнаты и общие имена, soundboard, аватарки, эмодзи/ссылки, показ экрана со звуком, диагностика экрана, resize/copy чата, фоновая музыка с CC0-атмосферой (дождь/камин/ветер). 14.12.2026 выпущен **0.5.1** (UI-полировка): поиск по недавним комнатам больше не обрезает placeholder, окно настроек расширено до 560 px, панели soundboard и фоновой музыки получили ту же изменяемую ширину, что и чат (общий `PanelResizeHandle`, drag/клавиатура/expand-collapse, persisted `soundboardWidth`/`musicWidth` в настройках). Проверки: `check` 0/0, **191 тест / 30 файлов**, Prettier/cargo fmt clean; release exe 0.5.1 был **8 848 384 байта**, SHA256 `9D2429B84864745E7B37099DC7235D15B566BA0F3757E335FA1F2122AE4FCA2D`. 15.12.2026 выпущен **0.5.2** (новый логотип zhako от knbik). 17.12.2026 выпущен **0.5.3**: PIN (закреплённые сообщения, снимки в SQLite, popover, JUMP) и SEARCH (поиск по тексту/автору/вложению, результаты с подсветкой, JUMP); `check` 0/0, **222 теста / 35 файлов**, Rust **21 passed**, Prettier/cargo fmt clean; release exe 0.5.3 **9 095 680 байт**, SHA256 `374F72A6A6A9F7B31C3AF893BF3BA4D185962F5246AA7CCAAED6E8EEB0D64B28`, FileVersion 0.5.3 (бюджет `9MB` проходит). M5-06 (чистая Win11 VM) и SEARCH-5.2 (стресс 10k/50 МБ) остаются ручными. 18.12.2026 выпущен **0.5.4**: убрана задержка 2 с между звуками soundboard (`SOUNDBOARD_RATE_MS`/`lastPlayAt` удалены), ошибка воспроизведения показывает «Не удалось воспроизвести звук.»; версия поднята до 0.5.4. Следующая задача: тег **v0.5.4** и/или **M6-01** (TURN).
