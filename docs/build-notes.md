# zhako — заметки по сборке и проверкам

Обновлено: 2026-12-21. Этап: **0.6.0; улучшения soundboard (папки, DnD-сортировка, поиск, пакетная загрузка, session-only mute звуков участника), SQLite-история, комнаты, аватарки, вложения, звук при шаринге экрана, фоновая музыка с CC0-атмосферой, PIN/JUMP, SEARCH и пасхалка placeholder имени**.

## Окружение

| Компонент                        | Версия / путь                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------ |
| Rust                             | stable 1.93.1, host `x86_64-pc-windows-msvc`                                   |
| MSVC                             | 14.44.35207 (VS Build Tools 2022)                                              |
| Windows SDK                      | 10.0.26100.0                                                                   |
| Node.js                          | v24.11.1                                                                       |
| npm                              | 11.6.2                                                                         |
| WebView2 Runtime                 | 158.0.4370.61                                                                  |
| Tauri                            | 2.13.0                                                                         |
| Svelte                           | 5.60.2                                                                         |
| Vite                             | 8.4.2                                                                          |
| Trystero                         | 0.27.0 (пакет `trystero` теперь реэкспортирует `@trystero-p2p/nostr`)          |
| @noble/hashes                    | 2.5.0 (blake3)                                                                 |
| @sapphi-red/web-noise-suppressor | 0.4.2 (RNNoise WASM, MIT; внутри @shiguredo/rnnoise-wasm 2022.2.0, Apache-2.0) |

## Команды

```powershell
npm install
npm run dev            # Vite на http://127.0.0.1:1420
npm run check          # svelte-check
npm test               # vitest
npm run fmt            # prettier
npm run tauri dev      # Tauri + Vite
npm run tauri build -- --no-bundle
```

Release-exe: `src-tauri/target/release/zhako.exe`.

## Размер сборки (M5)

| Артефакт                             | Размер                       |
| ------------------------------------ | ---------------------------- |
| `zhako.exe` (release, `--no-bundle`) | **5.31 MB** (5 314 048 байт) |
| JS-бандл                             | 291.67 kB (gzip 103.02 kB)   |
| CSS-бандл                            | 26.76 kB (gzip 8.22 kB)      |

Бюджет ≤ 9 MB выполнен. WebView2 не входит в exe: на Windows 10 1803+ и Windows 11 рантайм является частью ОС. Static CRT убирает зависимость от VC++ Redistributable.

### Размер сборки (NS-3, 12.12.2026)

| Артефакт                             | Размер                                                      |
| ------------------------------------ | ----------------------------------------------------------- |
| `zhako.exe` (release, `--no-bundle`) | **5.55 MB** (5 551 616 байт; +237 056 к baseline NS-1/NS-2) |
| JS-бандл                             | 297.88 kB (gzip 104.99 kB)                                  |
| CSS-бандл                            | 26.76 kB (gzip 8.22 kB)                                     |
| RNNoise worklet                      | 64.47 kB                                                    |
| RNNoise wasm (fallback)              | 152.65 kB                                                   |
| RNNoise wasm (SIMD)                  | 157.23 kB                                                   |

Итого новых ассетов ~374 kB; в WebView2 158 используется SIMD-вариант. Бюджет ≤ 9 MB и прирост ≤ 1.5 MB выполнены.

### Размер сборки (чат, 13.12.2026)

| Артефакт                             | Размер                                     |
| ------------------------------------ | ------------------------------------------ |
| `zhako.exe` (release, `--no-bundle`) | **5.56 MB** (5 556 224 байт; +3 584)       |
| JS-бандл                             | 314.81 kB (gzip 109.80 kB)                 |
| CSS-бандл                            | 30.24 kB (gzip 8.87 kB)                    |
| RNNoise worklet / wasm               | 64.47 / 152.65 / 157.23 kB (без изменений) |

Новых зависимостей нет; чат использует уже входящий Trystero DataChannel. Бюджет ≤ 9 MB выполнен.

### Размер сборки (экран без звука, 0.2.1, 13.12.2026)

| Артефакт                             | Размер                                     |
| ------------------------------------ | ------------------------------------------ |
| `zhako.exe` (release, `--no-bundle`) | **5.56 MB** (5 559 808 байт; +3 584)       |
| JS-бандл                             | 328.96 kB (gzip 113.56 kB)                 |
| CSS-бандл                            | 31.06 kB (gzip 9.00 kB)                    |
| RNNoise worklet / wasm               | 64.47 / 152.65 / 157.23 kB (без изменений) |

Новых зависимостей нет: screen share использует WebRTC video track и уже входящий Trystero. Бюджет ≤ 9 MB выполнен.

## Что проверено

### M0

- `npm run build` — успешно.
- `npm run check` — 0 errors, 0 warnings.
- `npm test` — тесты проходят (на M1: 21 тест, 3 файла).
- `cargo check` — успешно.
- Release-exe собирается и запускается, окно открывается.
- Join-экран снят через Win32 `PrintWindow`: тёмная тема, токены `DESIGN.md`, локальные шрифты. Скриншоты: `.artifacts/m0-join.png`, `.artifacts/m0-join-dark.png`.
- Тёмная тема нативного title bar и `backgroundColor: #0b0c0f` применены; белая вспышка при старте устранена.
- **Микрофон проверен через WebView2 CDP:** при первом входе появляется системный запрос «Сайт http://tauri.localhost хочет использовать микрофон»; после «Разрешить» `getUserMedia` отдаёт поток `48 kHz`, `channelCount: 1`, `echoCancellation: true`, `noiseSuppression: true`, `autoGainControl: true`, устройство Brio 90. Список устройств и метки корректны.
- **Meter работает:** в настройках уровень показывал 19%, статус «Сигнал есть — вас слышно».
- **Monitor проверен:** после исправления monitor открывает выбранный микрофон, а не устройство по умолчанию. Пользователь подтвердил loopback и работу физической кнопки mute на FIFINE K678.
- **Сетка комнаты исправлена:** при 720×560 2×2 плитки помещаются без скролла, плитки тянутся по высоте (`auto-rows-fr`), скриншот `.artifacts/m0-cdp-room.png`.
- Настройки открываются/закрываются, устройства перечислены, скриншот `.artifacts/m0-settings.png`.

### M1

- `roomId = hex(blake3("zhako:room:" + code))[..16]` — unit-тесты на стабильность и разные коды.
- Комната на Trystero 0.27.0, `appId: "zhako"`, `password: code`, `maxUsers: 8`; релеи — Nostr (пакет `trystero` теперь реэкспортирует `@trystero-p2p/nostr`).
- **Две независимые сессии:** два профиля Chrome (`--user-data-dir`) через CDP. Оба видят roster 2/8, `direct: true`, RTP-пакеты идут в обе стороны (`inbound-rtp`/`outbound-rtp`, audio).
- **Tauri ↔ браузер:** release-exe создал комнату, Chrome подключился; roster 2/8 с обеих сторон, RTT 0 ms, Tauri видит браузер, браузер видит Tauri.
- **Mute:** выключение микрофона в одном клиенте меняет плитку у другого на «микрофон выключен»; PTT временно включает микрофон и возвращает прежнее состояние.
- **Leave:** после выхода плитка исчезает, счётчик возвращается к 1/8; reconcile-таймер подстраховывает пропущенные события Trystero.
- **Stats:** `RTCPeerConnection.getStats()` раз в 2 с, RTT и потери; в top bar показывается `0 ms` для локального соединения.
- Автоматизация: `.artifacts/cdp-eval.mjs` + Chrome с `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream`; для Tauri — `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9335`.

### M3

- **Mesh 8/8:** 8 независимых профилей Chrome с fake media, комната `ABCD-EFGH-JKMN-PQRS-TUVW`. Roster 8/8, `direct: true`, RTT 0–1 ms, loss 0%, jitter 0–2 ms, bitrate 19–32 kbps, remote `<audio>` playing (`readyState 4`), VAD/ring работают. Roster 8/8 остаётся стабильным более 13 минут.
- **Девятый участник:** получает «Комната заполнена — максимум 8 участников.» примерно через 16 с; остальные 8 остаются в комнате. `room-full` теперь обрабатывается и после `connected` (`handleRoomFull`: очистка room, remote audio, микрофона).
- **PBKDF2:** 600 000 итераций SHA-256 в WebView2 — **~95 ms** (бенчмарк `crypto.subtle.deriveBits`). Код комнаты в `roomId` не попадает: `roomId = hex(blake3("zhako:room:" + code))[..16]`.
- **Глобальный PTT:** `CommandOrControl+Shift+Space` через `tauri-plugin-global-shortcut`. Проверено реальным `SendKeys('^+ ')` при фокусе на другом окне: `Pressed` размьючивает, `Released` возвращает mute. ACL исправлен на `allow-register` / `allow-unregister` / `allow-is-registered` (у `global-shortcut:default` прав нет).
- **Смена микрофона:** FIFINE K678 во время звонка через `getUserMedia` + `room.replaceTrack`; PC не пересоздаётся, у второго пира входящий поток ~14 kbps. Ошибка откатывает новый поток.
- **Смена выхода:** `setSinkId` в WebView2 поддерживается; переключение на Realtek прошло без ошибок, выбор сохраняется. При отсутствии поддержки селект disabled с пояснением.
- **Диагностика:** диалог по кнопке Activity показывает по каждому пиру качество, RTT, loss, jitter, bitrate. Исправлен баг: статистика ключевалась по id peer connection, а UI искал по `userId`.
- **CPU/RAM:** 8 Chrome + Tauri, 24 логических ядра — **~5.2% суммарно (~1.25 ядра)**. RAM дерева `zhako.exe` + его WebView2 — **~517 MB** (renderer ~135, main WebView ~135, GPU ~107, network ~46). Это выше цели 150 MB.
- `npm run check` — 0 errors/0 warnings; `npm test` — 28 тестов, 4 файла; `npm run fmt:check` — clean.

### M4

- **Deep link:** `tauri-plugin-deep-link` 2.6.3, схема `zhako` в конфиге, `register_all()` при старте (HKCU). Проверено: cold start с аргументом `zhako://join/MNPQ-...` заполняет поле кода; ссылка при работающем приложении приходит через `onOpenUrl`. Кириллица/формат ссылки разбираются `parseJoinDeepLink`, unit-тесты.
- **Singleton:** `tauri-plugin-single-instance` 2.5.5 + feature `deep-link`, зарегистрирован первым. Второй запуск не создаёт процесс, поднимает и фокусирует окно. Проверено по `Get-Process` (один pid).
- **Настройки:** `tauri-plugin-store` 2.5.1. Путь `zhako-settings.json` рядом с exe (probe на запись), fallback `%APPDATA%\dev.zhako.desktop\settings.json`. Сохраняются `inputId`, `outputId`, `pttShortcut`, `lastCode`; переживают перезапуск. После reset файл возвращается к дефолтам.
- **Reconnect:** `online/offline` переводят state в `reconnecting`/`connected`; `ZhakoRoom.resync()` повторно отправляет stream и mute. Reconcile-таймер не удаляет пиров, пока `navigator.onLine === false`. Проверено synthetic `offline`/`online`: статус «Переподключение» → P2P.
- **SAS и seal:** `sas.ts` — 4 эмодзи из 64; short id 6 base32; seal по отсортированному roster с `roomId`. Фиксированные векторы в тестах. На Tauri + Chrome seal совпал (`🐼🐗🐎🦓`), per-user SAS совпал в обе стороны.
- **Перезапуск пира:** Chrome закрыт → Tauri остался 1/8; Chrome запущен снова → 2/8, дублей нет, SAS тот же, stats 27–30 kbps. Удаление пира после kill заняло ~10 с (WebRTC detect), это зафиксировано.
- **Смена хоткея:** capture Ctrl/Alt/Shift + клавиша; `Ctrl+Alt+P` зарегистрирован и сохранён. Reset сначала перерегистрирует дефолт, затем чистит store — проверено `is_registered`: custom false, default true.
- **Accessibility:** Tab проходит 11 элементов комнаты (копирование, статистика, SAS, mute, PTT, настройки, выход); `aria-live` на join/leave/lost и счётчик; цели иконок расширены hit-area; `ink-tertiary` поднят до `#848993` — 4.53:1 на surface-3, 5.08:1 на canvas.
- **i18n:** все основные строки вынесены в `src/lib/i18n/ru.ts`.
- `npm run check` — 0 errors/0 warnings; `npm test` — **39 тестов, 6 файлов**; `npm run fmt:check` — clean.

### M5

- **Release-профиль:** `opt-level=3`, `lto="fat"`, `codegen-units=1`, `panic="abort"`, `strip=true`; `.cargo/config.toml` добавляет `-C target-feature=+crt-static` для `x86_64-pc-windows-msvc`.
- **Static CRT:** `dumpbin /dependents` не показывает `VCRUNTIME140.dll` / `MSVCP140.dll`; только системные DLL и `api-ms-win-crt-*` (UCRT входит в Windows 10/11).
- **Portable:** exe скопирован в пустую `.artifacts/portable-m5`; запускается, `settings_path` → `portable: true`, файл `zhako-settings.json` создаётся рядом. Реестр: только `HKCU\Software\Classes\zhako\shell\open\command` с путём к exe.
- **Read-only:** папка с запретом записи → `settings_path` возвращает `%APPDATA%\dev.zhako.desktop\settings.json`, `portable: false`; приложение запускается.
- **UI QA:** join/room/settings/stats сняты через CDP (`.artifacts/m5-join2.png`, `m5-room8.png`, `m5-settings.png`, `m5-stats.png`, `m5-tauri-room7.png`). Только токены; сырой `white` в спиннере заменён на `on-primary`; 8 плиток в 720×560 переключаются в компактный режим (аватар 40, имя 13, статус 10, short id 9).
- **Профиль 6 пиров, 10 минут:** roster 6/8 стабилен; JS heap 11.4–12.6 MB (в начале 11.1–13.9 MB), `performance.memory` 25.7–27.0 MB, DOM 215 узлов, 5 peer connections, audio-элементы не растут (0 в DOM), `hidden:false`. Роста памяти/узлов нет. CPU 6 Chrome-профилей — ~3.3% от 24 ядер (0.8 ядра).
- **Состояния:** ошибка входа фокусирует поле и исчезает при вводе; offline/online показывают toast «Соединение потеряно…» / «Соединение восстановлено»; 1/8 и 8/8 рендерятся; 9-й получает `room-full`. Чистый прогон: все 8 сессий видят `8/8` и по 7 peer connections; при полной комнате `room-full` приходит за ~1.9 с.
- **CI:** `.github/workflows/ci.yml` — windows-latest, npm/Rust cache, check, tests, prettier, cargo fmt, release build, размер ≤ 9 MB, artifact `zhako-windows-x64`; проверен пользователем, зелёный. `.github/workflows/release.yml` — по тегу `v*` проверяет версию, собирает portable exe, считает SHA256 и публикует GitHub Release.
- **Документы:** README переписан, `CHANGELOG.md` 0.1.0, `THIRD_PARTY_NOTICES.md`, версия 0.1.0 во всех манифестах.
- **M5-06 (чистая Win11 VM)** — заблокировано: Hyper-V есть, но VM/ISO нет; отметить как ручную проверку.
- `npm run check` — 0 errors/0 warnings; `npm test` — **39 тестов, 6 файлов**; `npm run fmt:check` — clean; `cargo fmt --check` — clean.

### M2 (11.12.2026)

- **LAN:** Windows native exe + MacBook Air M1 Chrome, одна Wi-Fi/Ethernet — 2/8, звук в обе стороны, mute/PTT, stats. Работает хорошо.
- **Reconnect:** отключение Wi-Fi на 5–10 с → «Переподключение», затем возврат в P2P. Работает.
- **Настройки после перезапуска:** найден race — `settings.init()` ставил `ready=true` до восстановления `audio.selectedInputId`, persist-эффект перезаписывал сохранённые ID пустыми. Исправлено `settingsRestored` + `settingsReady`; `join()` ждёт restore. Проверено: FIFINE и Realtek подхватываются, `getUserMedia` использует `deviceId:{exact:FIFINE}`, JSON не затирается.
- **iPhone hotspot / разные сети:** ✅ 11.12.2026 повторный тест прошёл: Windows native exe + MacBook Air M1 Chrome, 2/8, звук в обе стороны. Диагностика с обеих сторон: одинаковый `roomId` `d6e1142723cf2517`, взаимные `userId`, `direct:true`, `hops:1`, ICE `srflx/srflx` UDP, RTT 60/69 ms, loss 0–0.32%, jitter 3–6 ms, quality good. Релеи: 3–4 OPEN, один CONNECTING, один CLOSED. Первый неудачный прогон был сигналингом (каждый 1/8), не ICE; помогла подсказка «один создаёт комнату, остальные входят по коду».
- **Диагностика (M2-04):** в StatsDialog кнопка «Скопировать диагностику» копирует JSON: версия, `roomId` (хэш), userAgent/platform/online, selfId, peers (direct/hops, stats, ICE local/remote type, protocol, RTT), relay sockets, выбранные устройства. Без кода комнаты/пароля/SDP. Проверено на Tauri + Chrome: ICE host/host в LAN и srflx/srflx через интернет, UDP, direct, 5 relay-сокетов.
- **CI formatting:** причина — CRLF на windows-latest при Prettier `endOfLine:lf`. Добавлены `.gitattributes` (`* text=auto eol=lf`), `.editorconfig`, `endOfLine:"lf"` в Prettier; `git add --renormalize .` выполнен.
- **Таймаут и ICE watchdog:** `join()` гоняет `ZhakoRoom.connect` через `Promise.race` с 20-секундным таймаутом; поздний room закрывается, ошибка `joinTimeout` показывается на JoinScreen, код сохраняется для повторного входа. Presence-таймер каждые 2 с смотрит `connectionState`: `failed/closed` → «нет связи», `connected` → восстановление; `disconnected` не трогаем. Проверка с мёртвым WebSocket: Trystero всё равно создаёт room и показывает 1/8, поэтому этот сценарий остаётся на диагностику, а не таймаут.
- **Размер M2:** exe 5 314 048 байт (SHA256 `05D428C5…693692`); JS 291.67 kB (gzip 103.02), CSS 26.76 kB (gzip 8.22).

### M2-05 (13.12.2026) — signaling refresh при 1/8

- **Симптом:** Windows ↔ Windows через разные сети, одинаковый `roomId`, у обоих `peers: []` и 1/8; все 4 pinned-релея OPEN. LAN работал, Mac ↔ Windows работал.
- **Воспроизведение локально:** две Chrome-сессии, pinned-релеи. Первый клиент ждал в комнате один ~30 с, второй входил позже и видел 2/8, а первый оставался 1/8. Reload первого сразу находил второго. То есть signaling-подписка первого «протухала», хотя WebSocket показывал OPEN.
- **Причина:** Nostr WebSocket периодически закрывается с кодом 1006 (без `CLOSED`-сообщения от релея); Trystero переподключается, но клиент, который уже в комнате, может не получать новые announcements, пока не переподпишется. `roomId` и пароль при этом совпадают.
- **Исправление:** `App.svelte` получил discovery-watchdog. Если клиент `connected`, remote-пиров нет, окно видимо и прошло 15/30/60 с (backoff), он вызывает `refreshSignaling()`: закрывает текущие sockets из `getRelaySockets()`, Trystero переподключается и повторно подписывается/проигрывает announcements. Медиа-соединения и состав комнаты не трогаются, `selfId` сохраняется. При возврате окна (`visibilitychange`) watchdog срабатывает сразу. Пока есть remote-пиры, refresh не выполняется.
- **Дополнительно:** `ZhakoRoom.connect` нормализует код внутри себя и использует один и тот же `normalizedCode` для `password` и `roomIdForCode` (защита от форматированного/разного регистра кода). Пул pinned-релеев расширен до 8 рабочих: `nos.lol`, `relay.snort.social`, `nostr.data.haus`, `relay.mostro.network`, `relay.primal.net`, `relay.nostr.net`, `nostr.overmind.lol`, `relay.ditto.pub`; `redundancy: 6`.
- **Проверка:** локальный сценарий «первый ждёт 22 с → второй входит» теперь даёт 2/8 у обоих в течение ~10 с; refresh виден в консоли. `npm run check` 0/0, 67 тестов, Prettier/cargo fmt clean.
- **Размер:** сборка 0.1.2, exe 5 552 640 байт (SHA256 `56E19DC0…B78E6457`); JS 302.79 kB (gzip 106.08), CSS 28.26 kB (gzip 8.48).

### Чат (13.12.2026)

- Транспорт: `room.makeAction<ChatWire>("zhako-chat")` поверх DataChannel Trystero; `sendChat(wire)` и `onChat(userId, wire)` в `ZhakoRoom`. Presence/mute не затронуты.
- Модель: `normalizeChatText` (LF, удаление control chars, trim, 1000 code points), `isValidChatWire`, rate limit 5 сообщений / 3 с, максимум 200 сообщений в памяти, дедупликация по `id`.
- История не сохраняется и не пересылается поздним участникам; `chat.reset()` на входе, выходе, room-full, ошибке и destroy.
- UI: кнопка `MessageCircle` + unread badge в top bar; панель 300px, на узком окне overlay; свои сообщения `primary/10`, чужие `surface-2`; имя/инициалы/цвет, время `HH:MM`, `pre-wrap`, без HTML; Enter/Shift+Enter; автоскролл только у нижней границы, иначе кнопка «Новые сообщения»; Esc и aria-live.
- Проверки: два Chrome-пира в обе стороны; Tauri release ↔ Chrome; поздний третий участник видит пустой чат; выход/повторный вход очищает историю; `<b>bold</b>` рендерится текстом; 5 сообщений проходят, шестое блокируется; 84 теста / 13 файлов; check 0/0, Prettier/cargo fmt clean.
- Размер: exe 5 556 224 байт, SHA256 `E32BBB923E2CF2EC26245F77BFF670F3352A82BD7CDD83585F5731EBE856B124` (0.2.0); JS 314.81 kB (gzip 109.80), CSS 30.24 kB (gzip 8.87).

### Демонстрация экрана без звука (13.12.2026)

- **Транспорт:** `getDisplayMedia({video:true,audio:false})` → отдельный `MediaStream`; `room.addStream(stream,{metadata:{kind:"screen",hasAudio:false}})`, `room.removeStream(stream)`; состояние ведущего — `makeUserState("zhako-screen",{active,hasAudio:false})`.
- **Маршрутизация:** `onPeerStream` смотрит metadata; экран идёт в `ScreenStore`, микрофон — в `remoteAudio`. Экран не создаёт `<audio>` и не попадает в VAD/статистику голоса.
- **Late join/resync:** на `onUserJoin` активный screen-поток досылается с metadata; `resync()` после сети повторяет mic + screen; `onScreenState` с `replay:true` поднимает сцену у поздних участников.
- **UI:** сцена 16:9 на всю доступную ширину/высоту + полоса чипов 56px; свой preview muted, label «Вы показываете экран», кнопка «Остановить»; у остальных — `MonitorUp` disabled с именем ведущего. Один ведущий. Кнопка `Maximize2` и двойной клик по сцене включают native fullscreen (`100vw × 100vh`, `object-contain`, Esc/`Minimize2` — выход).
- **Fullscreen QA:** Chrome 1920×1080 fake capture; native fullscreen занял viewport 2560×1440, видео осталось 16:9 с letterbox, label и кнопка выхода видимы; скриншот `.artifacts/screen-fullscreen.png`.
- **Захват:** 1920×1080/15, `contentHint="detail"`, sender `maxBitrate 2 Mbps`, `maxFramerate 30`, `degradationPreference="maintain-resolution"`; `track.onended` останавливает показ.
- **Ошибки:** NotAllowed/NotFound/NotReadable/Abort/Security/TypeError → русские сообщения; при ошибке добавления потока показ откатывается.
- **Проверки Chrome:** два пира — экран 1920×1080 виден обоим; поздний третий участник получает поток через ~3 с; stop убирает сцену у всех; выход ведущего очищает сцену (аварийный kill — до обнаружения потери).
- **Проверки Tauri WebView2 158 ↔ Chrome:** нативный capture с `--auto-select-desktop-capture-source=Entire screen` вернул 1920×1080; Chrome видит «Экран · Гость HO4S», Tauri — свой preview и кнопку stop. `getStats`: видео 1920×1080, аудио отдельно 32 kbps, экран в `remoteAudio` не попадает.
- **Тесты:** `screen.test.ts` (metadata, ошибки, constraints), `screen-store.test.ts` (state machine, presenter, detach). Fullscreen проверен вручную через CDP `Input.dispatchMouseEvent` (синтетический `.click()` не даёт user activation). Всего 93 теста / 15 файлов; check 0/0, Prettier/cargo fmt clean.
- **Ограничения:** только видео, один ведущий; 8 зрителей с видео не нагрузочно тестировались; системный звук — этап B, требует проверки audio track в WebView2.
- **Размер 0.2.1:** exe **5 559 808 байт**, SHA256 `FDF87FD7C396667962A2A89C4DA8F2F3FC4427441019C46561110AAD5AFCD7BD`; JS 330.66 kB (gzip 113.96), CSS 31.22 kB (gzip 9.05). Новых зависимостей нет.

### NS-0.1 (11.12.2026)

- **WebView2 158, Brio 90:** `getSupportedConstraints()` заявляет `noiseSuppression`, `echoCancellation`, `autoGainControl`, `voiceIsolation` — все `true`.
- **processed:true:** `getSettings()` → `channelCount:1`, `sampleRate:48000`, AEC/NS/AGC `true`, `voiceIsolation:false`, `latency:0.01`; устройство Brio 90.
- **processed:false (monitor):** `channelCount:2` (constraint 1 не exact), AEC/NS/AGC `false` — обработка реально отключается.
- **voiceIsolation:** запрос `true` не меняет `getSettings()` (`false`); полагаться нельзя, оставляем `standard` NS.
- **Вывод:** встроенный NS уже работает; для `off` нужно явно ставить `noiseSuppression:false`; `enhanced` остаётся RNNoise WASM.

### NS-0.2 (11.12.2026) — baseline

- Записи через `MediaRecorder` (webm/opus, 48 kHz mono) в Tauri WebView2: `Brio 90` ambient standard RMS 0.0341 / off 0.0259; `FIFINE K678` standard 3.1e-5 / off 5.6e-5. Уровни не сравнимы между устройствами из-за разного gain/AGC.
- Реальная речь (FIFINE, 30 с): standard `ns-user-speech-standard.webm` — RMS 0.0612, peak 1.0 (клиппинг); off `ns-user-speech-off.webm` — RMS 0.0386, peak 0.547. `noiseSuppression` в `getSettings()` соответствует режиму. Standard RMS выше из-за AGC/NS, а не обязательно из-за лучшего качества.
- Попытка автоматически записать речь/музыку через TTS и `SoundPlayer` не удалась: вывод уходил в наушники/был не слышен микрофону, записи дали RMS ~1e-6.
- Для полноценного NS-0.2 нужна ручная запись внешней музыки и субъективное сравнение standard/off на слух; текущие файлы — ambient + речь. RMS с AGC не показывает качество подавления.

### NS-1/NS-2 (11.12.2026)

- Добавлен `NoiseMode = off|standard|enhanced`; default `standard`; `enhanced` скрыт/disabled до NS-3.
- `SettingsValues.noiseMode` сохраняется в portable JSON, валидируется при загрузке, восстанавливается при старте; сброс возвращает `standard`.
- `SettingsDialog`: select «Шумоподавление» (Стандартное/Выключено), живое переключение через `audio.setNoiseMode` → новый поток + `replaceTrack`.
- `getMicStream` принимает `noiseMode`: `off` → `noiseSuppression:false`, AEC/AGC остаются `true`; `standard` → все три `true`.
- Проверено на release exe: `off` реально даёт `getSettings().noiseSuppression === false`; `standard` — `true`; при обоих AEC/AGC `true`, deviceId FIFINE сохраняется.
- Persistence: off → restart → off; standard — default/после reset.
- Live-переключение проверено в комнате 1/8 (без второго пира): поток пересоздаётся, ошибок нет; тест с реальным пиром остаётся для Gate NS-2.
- Exe 5 314 560 байт; JS 294.01 kB (gzip 103.73), CSS 26.76 (gzip 8.22); 7 файлов / 43 теста.

### NS-3 (12.12.2026) — enhanced RNNoise

- **Пакет:** `@sapphi-red/web-noise-suppressor` **0.4.2** (MIT, © 2022 翠 / green). Даёт готовый `RnnoiseWorkletNode`, `rnnoiseWorklet.js` и SIMD/не-SIMD wasm; внутри `@shiguredo/rnnoise-wasm` 2022.2.0 (Apache-2.0) и xiph/rnnoise (BSD-3-Clause). `@shiguredo/rnnoise-wasm` напрямую не выбран: 4.8 MB распакованных файлов и нет готового AudioWorklet.
- **Пайплайн:** `src/lib/rtc/denoise.ts` — `createDenoisedStream(mediaStream)` создаёт `AudioContext({ sampleRate: 48000, latencyHint: "interactive" })`, 1-канальный `MediaStreamAudioDestinationNode`, worklet с `maxChannels: 1`; возвращает `{ stream, track, dispose }`. `dispose` отключает узлы, вызывает `destroy()`, останавливает выходной трек и закрывает контекст.
- **Интеграция:** в `audio.svelte.ts` добавлен `prepareStream()`; в enhanced микрофон запрашивается с `noiseSuppression:false`, AEC/AGC `true`, затем строится RNNoise. `audio.stream` — это выход worklet; именно он уходит в `ZhakoRoom.connect`, `room.media.current` и `replaceTrack`. Исходный поток хранится в `captureStream` и останавливается вместе с обработкой.
- **Fallback:** ошибка worklet/wasm/AudioContext → исходный поток останавливается, микрофон переоткрывается в `standard`, `noiseWarning` показывает inline-ошибку в настройках и toast в комнате. Проверено имитацией отказа `AudioWorklet.addModule` в release: select вернулся на standard, предупреждение видно, статус микрофона «Сигнал есть».
- **CSP:** в `tauri.conf.json` добавлен `script-src 'self' 'wasm-unsafe-eval'` (dev: `'self' 'unsafe-inline' 'wasm-unsafe-eval'`); `connect-src` не расширялся. В release worklet и wasm грузятся с `http://tauri.localhost/assets/...`.
- **Release smoke (WebView2 158, fake media):** enhanced выбирается (option не disabled), сохраняется в JSON и восстанавливается после перезапуска; при старте в enhanced загружаются `/assets/workletProcessor-*.js` и `/assets/rnnoise_simd-*.wasm`, `getUserMedia` получает `noiseSuppression:false`, AEC/AGC `true`; live-переключение enhanced→standard закрывает отдельный AudioContext, mode=standard, ошибок нет.
- **Задержка:** worklet-буфер 128 сэмплов, кадр 480, выходная задержка 640 сэмплов = **13.3 ms**; `AudioContext.baseLatency` в WebView2 158 = **10 ms**; итого ~**23.3 ms** добавки — в бюджете ≤ 30 ms.
- **CPU:** release, fake media, комната 1/8, speaking-ring animation отключена: enhanced ~17.5% vs standard ~13.8% одного ядра (Ryzen 9 5900X), т.е. ~3.7% добавочно. Это выше цели 3%, но замер шумный и сделан не на реальном голосе; при включённой анимации UI разница больше (до ~13%), поэтому цифру нельзя считать чистым CPU RNNoise.
- **Тесты:** `denoise.test.ts` (mock AudioWorklet) проверяет граф mic→worklet→mono destination, dispose и отказ при отсутствии AudioWorklet/загрузке модуля; `noise.test.ts` — маппинг режимов и fallback. Всего 47 тестов, 8 файлов.
- **Сборка:** exe 5 551 616 байт, JS 297.88 kB (gzip 104.99), CSS 26.76 (gzip 8.22), новые ассеты ~374 kB. `npm run check` 0/0, `npm test` 47 passed, `npm run fmt:check` clean.

### M5 security-проход

- CSP: `default-src 'self'`, `connect-src 'self' https: wss:`, `media-src 'self' blob:`, `font-src 'self' data:`; `unsafe-inline` только для стилей, `unsafe-eval` нет. Dev CSP отдельно разрешает localhost и inline script только в dev.
- Capabilities: `core:default`, `core:event:default`, `deep-link:default`, `store:default`, `global-shortcut:allow-register/unregister/is-registered`; нет `fs`, `http`, `shell`, `process`.
- Код комнаты не логируется; в консоли только ошибка регистрации PTT.
- Mute — `track.enabled = false`; при выходе останавливаются remote audio, микрофон и комната.
- Голос идёт через DTLS-SRTP; сигналинг Trystero шифруется паролем (AES-256-GCM), идентичность привязана к DTLS-сертификату.
- Остаточные риски: ICE раскрывает IP пирам (без TURN), Nostr-релеи видят метаданные подключения, E2E-схема mesh без микширования.

### Ник и аватарки (12.12.2026)

- **Ник:** `SettingsValues.displayName` (default `""`) сохраняется в portable JSON/localStorage и восстанавливается до входа. Нормализация: trim, схлопывание пробелов, удаление control/format-символов, максимум 32 code point; пустое значение означает «без ника». Поле «Ваше имя» есть на join-экране и в настройках; сохранение — debounce 500 мс, blur и принудительно при входе.
- **Presence:** namespace `zhako-presence` не менялся, payload расширен до `{ muted, name }`. Late joiners получают имя из replay/handshake; live-переименование приходит через `onChange`; старый клиент без `name` даёт «Гость XXXX», новый клиент понимает старый `{ muted }`. Своя плитка показывает ник или «Вы», вторая строка — `(Это Вы) · <статус>`.
- **Аватарки:** `avatar.ts` — FNV-1a от `userId` → 10 приглушённых цветов; цвет одинаков у всех пиров, метаданные не передаются. Инициалы остаются, контраст каждого фона с `ink` ≥ 4.5:1 (unit-тест).
- **Smoke (2 профиля Chrome, fake media):** A «Аня» + B «Борис» видят ники и одинаковые цвета аватарок; live-смена A → «Аня Петрова» сразу видна B; пустое имя B → «Гость CDZI» у A; reload A восстановил «Аня Петрова». Скриншот: `.artifacts/name-avatars.png`.
- **Проверки:** `npm run check` — 0/0; `npm test` — **67 тестов, 11 файлов**; `npm run fmt:check` и `cargo fmt --check` — clean. Новая зависимость не добавлялась.
- **Сборка:** exe **5 552 640 байт** (SHA256 `92FBBB01…F271EF3`), JS 301.65 kB (gzip 106.23), CSS 28.26 kB (gzip 8.48).

## Звуки и локальное хранилище (13.12.2026)

- ST-01: Rust `app_paths`, `zhako-data/` рядом с portable exe (fallback AppData), команды blob/history/sound, лимиты 10 МБ на файл и 200 МБ на данные, атомарная запись, JSONL-история.
- ST-02: настройки `schemaVersion: 2`; нормализация и миграция старых полей; секции `sounds`, `emoji`, `rooms`, `history`, `avatar`, `links`.
- ST-03: один WebAudio `AudioContext`; cues chat/join/leave/screenStart/screenStop; throttle; custom `AudioBuffer`; unlock по gesture.
- UI: секция «Звуки» в настройках — master switch, громкость, отдельные события, «Проверить», «Только когда чат закрыт», reset.
- Триггеры: входящий чат только при закрытой панели; join/leave только для реально известных пиров; screen start/stop только при смене ведущего; initial replay подавляется окном 1.5 с до connect.
- Проверки: `check` 0/0, **104 теста / 17 файлов**, Prettier и `cargo fmt` clean; release 0.2.1.
- Exe: **5 589 504 байта**, SHA256 `566CF2822DE21ABD00C71DAE049EF5D17B111E4E99A93135FDE79E75DB09F20B`.
- Ограничение: реальный аудиовыход в release не инструментировался (проверены policy-тесты, UI и persist); `SET-SND-06` (не играть при неактивном окне) не решён.

## Soundboard (13.12.2026)

- Локальная библиотека `zhako-data/user-sounds/`: mp3/ogg/wav/m4a до 5 МБ и 30 секунд, add/rename/delete, дубликаты по sha256.
- Отдельный аудиопоток `kind:"soundboard"` с metadata; Play слышат все, включая автора; файлы пирам не передаются.
- Action `zhako-soundboard` даёт toast «Имя: название». Громкость 0–100, Stop, rate limit 2 секунды.
- Проверено: Tauri + Chrome, 8/8, late join (участник вышел/вернулся и получил новый звук), stop/volume/rate.
- Exe **5 606 912 байт**, SHA256 `488466DE02F6B437E1EC6CAB295DBACA70AC87E9A85F4CE986649178F29B3C1E`; check 0/0, 105 тестов.
- Не проверялись: одновременный Play нескольких участников, leave во время звука, отдельная инструментация слышимости.

## Emoji и безопасные ссылки (13.12.2026)

- Панель эмодзи: локальный набор ~250 символов, поиск RU/EN, недавние 24 с очисткой, grid 8, стрелки/Enter/Esc, вставка в позицию курсора/выделения с лимитом 1000 code points.
- Runtime release: в `abc` с курсором после `a` выбран 🦜 → `a🦜bc`, курсор на позиции 3, фокус вернулся в textarea; недавние сохранились в `zhako-settings.json` и очищаются.
- Ссылки: только `http`/`https`, `www.` → https, обрезка `.,;:!?)]}`, сегменты без `{@html}`; `javascript:`/`data:`/`file:` не становятся ссылками.
- Tauri opener 2.7.3 с scope `http://*`/`https://*`; браузерный fallback `window.open`. Runtime: в пузыре одна ссылка `https://example.com/path`, `rel="noopener noreferrer"`, WebView не ушёл на URL; прямой `open_url` для https успешен, `file://` отклонён ACL.
- Exe **5 742 080 байт**, SHA256 `1A1FFD2B15CC1CB59633403514A11AE0FFC7475E7143D217C7B312F084EA79AD`; JS 382.25 kB (gzip 131.30), CSS 34.90 kB (gzip 9.54).
- Проверки: `check` 0/0, **123 теста / 19 файлов**, Prettier и cargo fmt чистые.

## Аватарки, ST-04 и логотип (13.12.2026)

- ST-04: `SettingRow`, `SettingSwitch`, `SettingSlider`, `FilePicker`, `ImageCropper`, `ConfirmDialog`; используются в `AvatarSettings` и кроппере.
- AVT: PNG/JPEG/WebP до 2 МБ → canvas 128×128 WebP (~1.3 КБ), файл в `zhako-data/avatars/`; fallback — цветные инициалы.
- Транспорт: action `zhako-avatar` с data URL и hash; presence несёт `avatarVersion`; отправка при join/смене, late join получает актуальную; удаление шлёт clear.
- Рендер: PeerTile, PeerChip, ChatPanel, StatsDialog.
- BRD: новый `assets/app-icon.svg` и все иконки через `npx tauri icon`; логотип 32px на join-экране.
- Проверено: PNG 400×400 → 128×128 (1284 байта), live-передача Tauri ↔ Chrome, удаление очищает файл и live-сбрасывает у пира; join-скриншот `.artifacts/avatar-join.png`.
- Exe **5 750 272 байта**, SHA256 `A6766417CDD6CB63111CD637F2ABF9B6FADA4D755BC1F3D5F761A4A07F84E50B`; check 0/0, 128 тестов, fmt/cargo fmt clean.
- Замена `icons/icon.ico` не попадает в exe при инкрементальной сборке: `tauri-build` не перезапускается сам. Нужно обновить mtime `src-tauri/build.rs` (или `cargo clean -p zhako`) и пересобрать; Explorer/taskbar могут ещё показывать кэш старой иконки.
- Не проверялись: аватарка в сообщениях чата/статистике визуально, live-смена аватарки без повторного join (код есть), GIF/SVG (запрещены), Windows SmartScreen.

## Изображения и GIF в чате (13.12.2026)

- Одно вложение на сообщение, до 5 МБ: PNG/JPEG/WebP/GIF; SVG и неизвестные форматы отклоняются по magic bytes.
- Статические изображения: проверка до 40 МП, resize до 1920 px, перекодирование в WebP 0.85 с удалением EXIF; GIF передаётся байт-в-байт.
- `ChatWire.attachment` содержит имя/MIME/размер/размеры/sha256; байты идут отдельным бинарным action `zhako-attachment`. Чанки — встроенный bulk-транспорт Trystero, своего ACK/отмены нет.
- Получатель проверяет размер, magic и sha256 перед созданием Blob URL.
- UI: ImagePlus, paste, drag/drop, превью, thumbnail, loading/error и lightbox (Esc/клик вне). Drag/drop принимает файл на всей панели чата, показывает overlay «Отпустите изображение» и блокирует навигацию WebView на файл.
- Runtime: два Chrome, PNG 400×400, PNG 133 КБ, GIF 30×30; lightbox. Исправлен баг: `receive` не spread'ил `attachment` из wire.
- CSP `img-src` расширен `blob:`: без этого собственные blob-превью в Tauri показывались сломанной картинкой (alt = имя файла).
- `check` 0/0, **136 тестов / 21 файл**, Prettier/cargo fmt clean.
- Exe **5 752 832 байта**, SHA256 `CA132F88C04F44FDAD057B838EE6BD6A6B1094355102587FF2C78E2E0904272E`; JS 412.75 kB (gzip 140.19), CSS 36.53 kB (gzip 9.80).
- Для реального drag/drop из Explorer в `tauri.conf.json` окна стоит `"dragDropEnabled": false`: иначе Tauri перехватывает системный drop и HTML5 `drop` не получает файл.
- Проверено в release: Blob URL картинки загружается, CSP `img-src ... blob:` работает; synthetic drop 64×64 на панель чата даёт превью `drop-64.png` (64×64, 590 Б).
- Не сделано: прогресс/отмена/retry, пауза GIF и `prefers-reduced-motion`, лимит одновременных загрузок. Decompression-bomb защита добавлена; вложения сохраняются в историю (IMG-13).

## История чата: SQLite (14.12.2026)

- `rusqlite` 0.44.0 bundled; БД `zhako-data/history.sqlite3`, WAL, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5s`.
- Схема `messages(id, room_id, at, body, attachment_path)`, индексы `(room_id, at)` и `(at)`, `PRAGMA user_version=1`. `body` — JSON записи истории.
- Rust-команды: append/insert-or-ignore, page (до 500, DESC+reverse), count, usage (db/text/attachments), trim (retention + oldest 10%), clear room/all + `VACUUM`, migrate JSONL.
- UI: последние 200 сообщений, «Показать более старые»; divider «История»; select 50/100/200/500/1000/без лимита и 0/7/30/90/365 дней; usage «Текст / Вложения»; очистка с подтверждением.
- Миграция: `history/*.jsonl` импортируется в SQLite и переименовывается в `*.migrated`; битые строки пропускаются.
- Проверено в release: 1 сообщение → restart → divider; миграция fixture → `.migrated`; 251 сообщение → 200 + «Показать старые» → все 250; usage; очистка комнаты и всего (`messageCount:0`, `textBytes:0`, `attachmentBytes:0`); select 30 дней / 50 МБ.
- IMG-полировка: `probeImageSize` читает PNG/GIF/JPEG/WebP-заголовки до `createImageBitmap`; >40 МП отклоняется до decode.
- Exe **7 518 208 байт**, SHA256 `5C9651B790D7AF14911C9D4B8B4202F3D389DC55710E74EA6D9145134EF99CFF`; check 0/0, **142 теста / 22 файла**, Prettier/cargo fmt clean.
- Ограничения: append-trim только каждые 50 сообщений; 500 МБ, повреждённая БД и WAL-reopen не stress-тестировались; браузерный fallback — localStorage; таблица `rooms` оставлена для ROOM; GIF pause/reduced-motion и progress/retry не сделаны.

## Комнаты: недавние и общее имя (14.12.2026)

- `settings.rooms` хранит `{roomId,code,name,lastJoinedAt}`, максимум 50; join делает upsert, имя по умолчанию «Комната XXXX».
- JoinScreen: до 6 недавних комнат, поиск при >3, клик подставляет код, корзина удаляет запись. Список переживает reload.
- Имя комнаты: `makeUserState("zhako-room", {name,updatedAt,updatedBy})`, last-write-wins по `updatedAt`, tie-break по `userId`; max 32, trim/control chars.
- Имя видно в шапке (кнопка с `Pencil`) и в `document.title`; диалог переименования 420px.
- Runtime Chrome (2 клиента): A→«Вечерний созвон», B увидел; B→«Другое имя», A увидел; повторный вход/late join получил имя; reload сохранил недавнюю комнату; удаление записи очистило список.
- Tauri runtime: имя в шапке/`document.title`, запись в `zhako-settings.json`, после restart недавняя комната и клик по ней. Исправлен возврат к имени по умолчанию при входе без пиров: `join()` берёт имя из `settings.rooms` с `updatedAt:0`, живое состояние его перекрывает. После фикса повторный вход без пиров сохранил «Тест Tauri 2».
- Exe: **7 519 744 байта**, SHA256 `87C3DFBF2CB6063A21A9E581A5F2E08489BDF31991092047E612B1AC92384EC7`; 150 тестов, check 0/0, Prettier/cargo fmt clean.
- `check` 0/0, **150 тестов / 24 файла**, Prettier/cargo fmt clean.

## X: финальный QA (14.12.2026)

- X-01: звуковой движок не захватывает микрофон; в `sounds.ts` нет `getUserMedia`/`createMediaStreamSource`, preview при патче счётчика дал 0 вызовов. Soundboard использует только `createMediaStreamDestination`.
- X-02: screen 1920×1080, `readyState=4`, `<audio>` в DOM 0; видео идёт в `screen`, микрофон — в `remoteAudio`.
- X-03: portable-папка с exe/settings/`zhako-data`: `app_paths` вернул новые пути, `portable:true`, имя и история сохранились. Read-only: `portable:false`, fallback `%APPDATA%\dev.zhako.desktop`.
- X-04: 8 Chrome-профилей, 8/8; чат + вложение 400×400 + аватарка + screen 1080p. CPU ~23.46% от 24 логических ядер, RAM ~7176 МБ на 8 Chrome (без Tauri-хоста). Это верхняя граница mesh; на реальных 8 машинах нагрузка распределена.
- При 8 клиентах с одного IP один Nostr-релей ответил `rate-limited: too many events (120/60s)`; соединение уже было установлено, 8/8 сохранилось. Для реальных пользователей с разных IP это менее вероятно; refresh-подписки остаются страховкой.
- X-06: exe **7 519 744 байта**, SHA256 `87C3DFBF2CB6063A21A9E581A5F2E08489BDF31991092047E612B1AC92384EC7`; `MpCmdRun -Scan -DisableRemediation` — `found no threats`.
- X-07: коммит/тег — вручную пользователем после Gate.

## IMG-09/11: прогресс, отмена, GIF-пауза (14.12.2026)

- `ChatMessage` хранит `attachmentTransfer` (`sending|error|canceled`) и `attachmentProgress`; `ChatStore` — исходящие пакеты и `AbortController` на сообщение.
- `room.sendAttachment` отправляет каждому пиру отдельно, обновляет progress и проверяет `AbortSignal`; 0 пиров даёт 100%.
- UI: progressbar + процент, «Отмена», при ошибке/отмене — «Повторить»; retry переиспользует сохранённые байты.
- GIF: `GifImage` с Pause/Play; пауза замораживает текущий кадр через canvas в `data:image/png`, Play возвращает анимированный `<img>`.
- `prefers-reduced-motion: reduce` ставит GIF на паузу при монтировании.
- Runtime Chrome (9601/9602): GIF 30×30 отправлен и получен, pause дал `data:image/png`, reduced-motion стартовал на паузе.
- `check` 0/0, **151 тест / 24 файла**, Prettier clean; release build успешен, JS 445.04 kB (gzip 149.10), CSS 37.75 kB (gzip 10.00).
- Exe: **7 521 280 байт**, SHA256 `EA27F823FFFB3127AD3F6A35A7B73137F847AEBB35E9C0CCF8073C4D51692FE9`.

## SS-0.2: системный звук в WebView2 (14.12.2026)

- WebView2 158, Windows 11: `getDisplayMedia({video:true,audio:true})` открывает picker с вкладками «Окно» / «Весь экран» и переключателем «Демонстрация со звуком системы» (по умолчанию Off).
- С включённым переключателем и `audio: {restrictOwnAudio:true, echoCancellation:false, noiseSuppression:false, autoGainControl:false, channelCount:2}` получен трек **System Audio**: `deviceId: loopbackWithoutChrome`, stereo 48 kHz, AEC/NS/AGC off, `restrictOwnAudio: true`.
- Без `restrictOwnAudio`: `deviceId: loopback`, mono, AEC/NS/AGC on — в захват попадает и звук самого zhako (эхо).
- `restrictOwnAudio: true` исключает аудио Chromium/WebView, включая голоса участников; звуки других приложений и уведомления остаются. Chrome — тот же Chromium; tab audio есть только в браузере, в WebView2 вкладок нет.
- Решение: этап B делать с opt-in, подсказкой включить звук в picker и fallback video-only. Скриншот picker: `.artifacts/ss02-picker.png`.

## SS-2: показ экрана со звуком (14.12.2026)

- `startScreenCapture(withAudio)` использует `audio: {restrictOwnAudio:true, echoCancellation:false, noiseSuppression:false, autoGainControl:false, channelCount:2}`; video без звука — `audio:false`.
- Audio входит в тот же screen-поток, metadata `hasAudio`; при late join/resync передаётся актуальный флаг. Пустой audio track не отправляется.
- У зрителя отдельный `<audio>` (`remoteScreenAudio`), видео остаётся muted; громкость 0–100 и mute локальные для каждого зрителя, не влияют на ведущего.
- UI: диалог «Показ экрана» с checkbox «Поделиться системным звуком» (off), hint про переключатель picker, warning про эхо; бейдж «Со звуком»; при отсутствии audio track — видео без ошибки и toast.
- Opus: stereo, `maxBitrate=96 kbps`; DTX отдельно не форсировали.
- Runtime Tauri 0.3.0 + Chrome: screen 1920×1080, audio track `remote audio` live, badge, volume 80→35, mute label, stop; video-only дал 0 audio tracks и без badge; late join C (3/8) получил видео + audio + badge.
- Оговорка: в автоматическом тесте WebView2 использовался fake audio. Реальная слышимость системного звука требует ручной проверки с музыкой; `restrictOwnAudio` исключает голоса zhako, но не другие приложения/уведомления.
- Exe: **7 523 328 байт**, SHA256 `C4323E859A6A977624615FB3572AE5C5B30BAB52575FA913637A328EDD251D1F`; check 0/0, 151 тест, Prettier/cargo fmt clean.
- Диагностика экрана: кнопка в StatsDialog копирует JSON с `active/presenter/hasAudio/volume/audioMuted`, полями audio/video track (`label/deviceId/restrictOwnAudio/readyState/muted`) и RMS/peak/dBFS. Проверено в Chrome: активный показ даёт `active:true` и `rms ~0.215`, без показа — `active:false`, `track:null`.
- Размер сцены: три кнопки у ведущего и зрителя — «Меньше» (520 px), «Больше» (760 px), «Вся область» (100%); native fullscreen остаётся отдельно. Runtime Chrome 1084×700: area 1036×329, small 520×293, large 760×329; `aria-pressed` переключается.

## Чат: ширина панели и копирование (14.12.2026)

- Ширина панели 280–640 px, default 320, не шире `viewport − 360`; хранится в `settings.chatWidth`.
- Resize handle на левой границе: pointer drag, `role="slider"`, ArrowLeft/ArrowRight/Home/End, двойной клик — 320. Кнопка в шапке переключает 320 ↔ 520.
- Копирование текста сообщения: только при непустом `text`, raw-текст с переносами, `navigator.clipboard` + `execCommand` fallback, `Check` на 1.5 с и `aria-live`.
- Soundboard: кнопка стала toggle — повторное нажатие закрывает панель; открытие чата закрывает soundboard.
- Runtime Chrome: drag 320→440 с сохранением в localStorage, collapse 320, expand 520; скопировано `Первая строка\nВторая строка`; soundboard open/close и закрытие при открытии чата проверены.
- Exe 0.4.2: **7 524 864 байта**, SHA256 `8068C27A6BB9E8AE63323C36B464DDD59B2FED5839FA610C6394185EB706D30A`; JS 460.18 kB (gzip 153.28), CSS 39.92 kB (gzip 10.31); check 0/0, **154 теста / 25 файлов**, Prettier/cargo fmt clean.

## Фоновая музыка: MUS-1 — локальное хранилище (14.12.2026)

- Rust: bucket `music`; `music_write` принимает raw IPC body + имя в заголовке `x-file-name`, лимит 50 МБ; `music_read` возвращает `tauri::ipc::Response` (ArrayBuffer во frontend), лимит 50 МБ; общий лимит bucket 200 МБ; `safe_name` отклоняет `../evil.mp3` для write/read.
- `src/lib/music/library.ts`: импорт mp3/ogg/opus/wav/m4a/aac/flac/webm до 50 МБ и 60 минут (длительность читается из metadata, без полного decode), sha256, `track-<hash16>.<ext>`, dedupe, rename, remove, `rememberLastMusic`, `readMusicTrack`, `sortMusicTracks`, `cleanupMusicLibrary` (orphan-файлы + записи без файла).
- Settings: `music: {tracks, volume:80, sort:"date", lastHash}`; валидация путей/размера/hash, dedupe, cap 200; `cleanupMusicLibrary()` вызывается после restore в `App.svelte`.
- Runtime Tauri dev (CDP 9690), WAV 1 с: импорт → `track-716125b5dd044ab9.wav` 88 244 байта, duration 1; dedupe вернул тот же hash; `music_read` вернул те же байты; orphan удалён (`removedFiles:1`); rename «New Name»; `lastHash` сохранился; remove очистил папку и список; path traversal отклонён.
- `npm run check` 0/0; **159 тестов / 26 файлов**; Prettier/cargo fmt clean; `cargo check` OK. Версия 0.4.2; UI/движок — MUS-2+.

## Фоновая музыка: MUS-2 — аудиодвижок (14.12.2026)

- `src/lib/audio/music.svelte.ts`: `MusicEngine` (`musicEngine` singleton). Граф: `<audio>` + `MediaElementAudioSourceNode` (для файлов и встроенной атмосферы после MUS-10) → `streamGain` → `MediaStreamAudioDestinationNode` и `localGain` → `context.destination`.
- Громкости разделены: `streamGain = streamVolume/100` уходит пирам, `localGain = localVolume/100 × 0.8`, `localMuted` обнуляет только локальный монитор. `setStreamVolume/setLocalVolume/setLocalMuted`.
- Файл: `loadFile(ArrayBuffer,{name,mime})` через Blob URL, `preload="auto"`, ожидание `loadedmetadata` (таймаут 10 с), без полного `decodeAudioData`; `duration` из метаданных. `play/pause/resume/restart/setLoop/stop/dispose`; статусы `idle|loading|playing|paused|ended|error`; ошибки `load|play|unsupported`; при `ended` без loop — `ended`, с loop — продолжает.
- Атмосфера: изначально `atmosphere.ts` синтезировал 6-секундные буферы; в MUS-10 заменено на встроенные CC0 Ogg-лупы (см. раздел MUS-10 ниже).
- `src/App.svelte`: `musicEngine.dispose()` вызывается при входе, выходе, room-full и onDestroy; `stop()` освобождает трек/Blob URL/узлы, но оставляет поток для паузы.
- Тесты `src/lib/audio/music.test.ts` (7, fake WebAudio): state machine, loop/ended, громкости/mute, load/play rejection, dispose, атмосфера, MIME.
- Runtime Tauri dev (WebView2 158, CDP 9700, `custom-test.wav` 2 с): load → paused/duration 2; трек `MediaStreamAudioDestinationNode` live, 48 kHz stereo; play → RMS ~0.142; pause/resume; loop пережил 2.4 с (playing), loop off → ended на 2 с; restart → 0; `streamGain 0.25`, `localGain 0` при localMuted; dispose → idle, stream null.
- `npm run check` 0/0; **166 тестов / 27 файлов**; Prettier clean. Версия 0.4.2, release build не запускался; UI и транспорт — MUS-3+.

## Фоновая музыка: MUS-3/MUS-4 — транспорт и store (14.12.2026)

- `src/lib/rtc/music.ts`: `MusicState` + нормализация/LWW (`updatedAt`, tie-break по `controllerId`), metadata `{kind:"music"}`.
- `room.ts`: action `zhako-music`, отдельный поток, `addMusicStream`/`removeMusicStream`, `publishMusicState`/`clearMusicState`/`clearLocalMusicState`; late join и `resync` отправляют поток и state; state принимается только от `controllerId`.
- `src/lib/rtc/remote-music.ts`: один `<audio>` на слушателя, личные volume/mute, `ended` → очистка.
- `src/lib/stores/music.svelte.ts`: `musicStore` (`host`/`listener`, takeover по LWW, pause/resume/restart/loop/volume, reset; пауза оставляет поток живым).
- `App.svelte`: обработчики `onMusicStream`/`onMusicState`, `musicStore.setSelfId`, очистка при join/leave/room-full/onDestroy.
- Тесты: **173 теста / 28 файлов**, `check` 0/0. Runtime Chrome 3 клиента (`PE7F`): rain → listener у B/C; pause/resume/loop; takeover B с `fire`; late join C; выход B → у всех idle. Версия 0.4.2, release build не запускался.

## Фоновая музыка: MUS-5 — UI (14.12.2026)

- `MusicPanel.svelte`: панель 320 px, системные пресеты (Дождь/Камин/Ветер), «Мои треки» (сортировка, импорт, rename, delete, длительность), карточка «Сейчас играет», Play/Pause, «Сначала», Loop, громкость, mute слушателя, takeover.
- `ControlBar`/`RoomScreen`: кнопка `Music2` с active при музыке, открытие панели закрывает чат и soundboard; чат/soundboard закрывают музыку.
- `musicStore.setVolume`: у хоста применяет `musicEngine.setStreamVolume/setLocalVolume`, у слушателя — `remoteMusic.setVolume`; `App.svelte` восстанавливает `settings.music.volume`.
- Chrome A/B (2/8): синхронизация Play/Pause/Loop/громкости/mute, takeover «Камин», сортировка, Esc. Tauri dev: импорт `custom-test.wav` → 0:02, Play, rename «My Track», delete (файл удалён), громкость 35 → persist в JSON.
- `check` 0/0, **173 теста / 28 файлов**, Prettier/cargo fmt clean. Версия 0.4.2, release build не запускался.
- Не проверены: 8 участников, одновременная музыка + screen audio, полный перезапуск.

## Фоновая музыка: MUS-6 — качество и микширование (14.12.2026)

- `opus-sdp.ts`: `installOpusSdpMunging()` патчит `setLocalDescription`/`setRemoteDescription`; в каждой `m=audio` Opus-секции fmtp получает `stereo=1`, `sprop-stereo=1`, `usedtx=0`, `maxaveragebitrate=128000`.
- `sender-params.ts`: `applyAudioSenderParams` ограничивает музыку 128 kbps, голос — 32 kbps; применяется при connect, late join и resync.
- `musicEngine`: `contentHint="music"`, `setLocalSinkId`; `remoteMusic`: `setSinkId`; `audio.setOutput` и restore применяют выбранное устройство вывода к голосу, музыке и локальному монитору.
- `ScreenShareDialog`: при включённом системном звуке и активной музыке показывает предупреждение о возможном дублировании на Windows 10.
- Chrome A/B, 2/8, атмосфера «Дождь»: fmtp в SDP содержит `stereo=1;sprop-stereo=1;usedtx=0;maxaveragebitrate=128000`; outbound музыка 128 kbps, голос 23 kbps, soundboard-поток 1 kbps; слушатель `active:true, playing:true`, owner A. Предупреждение в диалоге шаринга появляется после галочки «Поделиться системным звуком».
- `check` 0/0, **177 тестов / 29 файлов**, Prettier/cargo fmt clean. Версия 0.4.2, release build не запускался.
- Не проверено: активный soundboard + музыка + screen audio одновременно, limiter/ducking не добавлялись, прослушивание на реальных динамиках.

## Фоновая музыка: MUS-7 — сценарии (14.12.2026)

- Chrome A/B/C, 3/8: Pause/Resume/«Сначала» синхронизируются; Loop on пережил 7 с, Loop off → `ended` у хоста и слушателя.
- Late join: C вышел и вернулся — сразу получил активный «Дождь» и имя ведущего.
- Выход ведущего: A вышел, B/C очистили музыку (`idle`); presence-timer вызывает `musicStore.onUserLeave` и покрывает аварийный обрыв.
- Mute микрофона не влияет на музыку; два Play → takeover.
- MUS-7.8 проверен в Chrome через CDP network emulation: offline 2.5 с у слушателя и у ведущего → `reconnecting`, музыка и track live; online → `connected`, `resync()` вызван 1 раз, поток/состояние сохранились (`rain`, loop, playing), remote `<audio>` `readyState=4`, не на паузе.
- MUS-7.9 проверен: слушатель в Chrome — `remoteMusic.audio.sinkId` меняется, `readyState=4`, музыка играет; ведущий в Tauri/WebView2 — select «Устройство вывода» меняет `AudioContext.sinkId`, контекст `running`, `outputError=null`, музыка продолжает играть.
- MUS-7.10 подтверждён MUS-0: звук идёт в фоне, `currentTime` может замирать.
- `check` 0/0, **177 тестов / 29 файлов**, Prettier/cargo fmt clean. Версия 0.4.2, release build не запускался.

## Фоновая музыка: MUS-8 — тесты и нагрузка (14.12.2026)

- Добавлен `src/lib/stores/music-store.test.ts` (9 тестов): старт хоста, отказ без room/selfId, pause/resume/restart/loop с публикацией, LWW и отбрасывание старых/чужих state, takeover, stop только от контроллера, выход ведущего, natural end, clamp громкости.
- `settings.test.ts`: добавлен тест отклонения трека >50 МБ, обрезки имени до 80 code points и cap 200 треков.
- Всего **187 тестов / 30 файлов**; `check` 0/0, Prettier clean.
- 3 Chrome, `MUS8`: pause/resume/«Сначала» синхронизируются; loop on пережил 8 с, loop off → ended у хоста и слушателей; late join получил активную музыку; после выхода ведущего остальные ушли в idle.
- 8 клиентов, ведущий B: на каждого из 7 пиров уходит музыка **129.7 kbps**, голос **18.0–18.8 kbps**, soundboard idle **1.2 kbps**; суммарно **~1.04 Mbps**. У слушателя от ведущего **148.5 kbps**, loss 0, jitter 0–1 ms, `remoteMusic.audio.readyState=4`, track live.
- CPU 8 Chrome-клиентов: **12.06%** от 24 логических ядер (~2.9 ядра); RAM **6887 МБ** на 90 процессов. Все клиенты на одной машине — верхняя граница.
- Tauri host + 2 Chrome одновременно: музыка 128.4 kbps, голос 32.4 kbps, soundboard 1.2 kbps, screen video 464–483 kbps, screen audio отдельным треком. У зрителя видео 1080p `muted`, screen audio в отдельном manager (volume 0.8), `remoteAudio` содержит только голоса, soundboard-тост доходит.
- Длинный трек 30:00 (WAV 28 800 044 байт): импорт и `duration=1800`; heap сразу после импорта 88.9 МБ (временный буфер), через 72 с — 29.8 МБ, через 106 с — 29.8 МБ; WebView2 RAM 1035 → 1037 → 1038 МБ; DOM 513 узлов, `<audio>` в DOM 0, позиция растёт.
- Ограничение: screen audio в fake-capture отдал 0 kbps (трек live, источник тишины); реальный системный звук на слух не проверялся. Версия 0.4.2, release build не запускался.

## Фоновая музыка: MUS-10 — встроенная CC0-атмосфера (14.12.2026)

- Исходники: Freesound CC0 — `rain` 525046 (speakwithanimals), `fire` 729395 (HECKFRICKER), `wind` 454072 (kyles). Для каждого взят 60-секундный фрагмент, стык сведён 2-секундным equal-power кроссфейдом (loop непрерывен), громкость выровнен по ebur128, формат Ogg Opus 64 kbps stereo 48 kHz. Файлы: `src/lib/audio/ambience/{rain,fire,wind}.ogg` (416–443 КБ, всего ~1.28 МБ).
- Громкость: rain −24.6 LUFS / TP −1.1 dBFS; fire −25.7 / −0.2 (усиление +24 дБ и лимитер, исходные пики клипповали); wind −24.0 / −6.8 (исходник очень тихий, +26 дБ).
- `src/lib/audio/atmosphere.ts` теперь только константы и карта `atmosphereUrl(preset)` на Vite `?url`-ассеты; генератор шума удалён. `MusicEngine.loadAtmosphere()` асинхронно делает `fetch`, передаёт `ArrayBuffer` в `loadFile({name:preset,mime:"audio/ogg"})` и выставляет `kind:"atmosphere"`, `preset`. Атмосфера использует тот же `<audio>`/`MediaElementAudioSourceNode`, loop/pause/resume/restart/ended, что и пользовательские треки; `AudioBufferSourceNode`-путь удалён.
- Проверка dev (Chrome A/B, комната `7PF8-...-E5QV`, 2/8): Дождь/Камин/Ветер дают `duration 60.0065`, `status=playing`, `kind=atmosphere`, preset совпадает, исходящий track `live`; у B панель показывает «Сейчас играет / Дождь / Включил(а): …». Ассеты отдаются Vite `200`.
- Проверка release (WebView2, CDP 9790, сборка с тем же кодом до бампа версии): Дождь/Камин/Ветер грузятся с `http://tauri.localhost/assets/{rain,fire,wind}-*.ogg` (`200`), UI показывает «Сейчас играет», ошибок нет.
- `THIRD_PARTY_NOTICES.md`: таблица авторов, ссылок и изменений. Тесты: **188 / 30 файлов** (обновлён тест атмосферы, добавлен fetch-fail); `check` 0/0, Prettier/cargo fmt clean.
- Exe **0.5.0**: `F:\zhako\src-tauri\target\release\zhako.exe`, **8 847 360 байт (8.44 МБ)**, SHA256 `AFF90BDA26BFB84515F9BABDE2B7ECDDF66CD1814E6D4960D0F0E8028BA4E9DE`; JS 501.80 kB (gzip 163.76), CSS 40.54 kB (gzip 10.37). Бюджет ≤9 МБ соблюдён; Vite предупреждает о чанке >500 kB (не ошибка).
- Релиз 0.5.0: версия поднята в `package.json`/`package-lock.json`, `src-tauri/Cargo.toml`/`Cargo.lock`, `tauri.conf.json`, fallback `ru.ts`; CHANGELOG `[0.5.0]`, README (возможность, ограничения, тег `v0.5.0`), DESIGN §4.14, `TODO-BACKGROUND-MUSIC.md` MUS-9 и Gate закрыты. `check` 0/0, **188 тестов / 30 файлов**, Prettier/cargo fmt clean; release build 0.5.0 успешен.

## UI-полировка 0.5.1 (14.12.2026)

- `JoinScreen.svelte`: поле поиска по недавним комнатам теперь `flex-1 min-w-0` с `sm:max-w-[240px]` и явным `font-size: 11px` (универсальный сброс `input { font: inherit }` перебивал `text-[11px]`). Полный placeholder «Поиск по названию или коду» помещается: текст 157 px при доступных 166 px (Chrome, окно 1084 px, секция 420 px).
- `SettingsDialog.svelte`: ширина диалога увеличена с 480 до 560 px; на окне 1084 px `horizontalOverflow: false`, максимум `calc(100vw - 32px)` сохранён.
- Новый `PanelResizeHandle.svelte` — общий handle для чата, soundboard и музыки: drag за левый край (280–640 px, max = viewport − 360), стрелки ←/→ (шаг 16, Shift 64), Home/End, двойной клик — сброс к default, кнопка «Развернуть/Свернуть» (default ↔ 520 px).
- `src/lib/chat/panel-width.ts` обобщён: `PanelWidthSpec`, `CHAT_PANEL_WIDTH`, `MUSIC_PANEL_WIDTH`, `SOUNDBOARD_PANEL_WIDTH`, `clampPanelWidth`, `togglePanelWidth`, `isPanelWide`; старые chat-функции и константы сохранены.
- `settings.svelte.ts`: `soundboardWidth` (default 300) и `musicWidth` (default 320) добавлены в `SettingsValues`, `DEFAULTS`, `normalizeSettingsValues` (clamp 280–640); сохраняются в `zhako-settings.json`/localStorage.
- `SoundboardPanel.svelte` и `MusicPanel.svelte`: `sm:relative`, CSS-переменная ширины, handle и кнопка expand/collapse (только desktop `sm:block`); на узком окне панели остаются overlay как раньше. Новые строки `resize/expand/collapse` в `ru.soundboard` и `ru.music`.
- Runtime Chrome (CDP 9801, окно 1084 px): soundboard 300 → drag 400 → expand 520 → collapse 300; музыка 320 → drag 420 → collapse 320 → expand 520; чат 320 → drag 400 → expand 520 → collapse 320; ширины сохраняются в localStorage и переживают reload. Скриншоты `.artifacts/ui051-{join,settings,room-music}.png`.
- Тесты: `panel-width.test.ts` расширен (music/soundboard bounds, toggle, `isPanelWide`), `settings.test.ts` — дефолты/clamp/невалидные значения; всего **191 тест / 30 файлов**, `check` 0/0, Prettier/cargo fmt clean.
- Release build **0.5.1** успешен (Rust release 1m 55s): JS **504.67 kB** (gzip 164.40), CSS **40.64 kB** (gzip 10.39); Vite warning о чанке >500 kB — не ошибка. Exe: `F:\zhako\src-tauri\target\release\zhako.exe`, **8 848 384 байта (8.44 MiB / 8.85 МБ)**, SHA256 `9D2429B84864745E7B37099DC7235D15B566BA0F3757E335FA1F2122AE4FCA2D`; бюджет ≤9 МБ соблюдён.
- Tauri release smoke (WebView2, CDP 9810, окно 720 px): диалог настроек 560 px, `innerWidth 720`; музыка 320 px → клавиша ← 336 px → «Развернуть» клампится к 360 px (max = 720 − 360), кнопка expand остаётся. После теста `musicWidth` в `target/release/zhako-settings.json` возвращён на 320.

## Новый логотип (15.12.2026)

- Исходники от пользователя в `.artifacts/zhako-new-logo/`; автор изображения — [knbik](https://github.com/knbik), указан в `README.md`. Для исходника взят `zhakoicon.png` (1100×1100, ARGB, скруглённые прозрачные углы) → `assets/app-icon.png`; старый `assets/app-icon.svg` удалён.
- `npx tauri icon assets/app-icon.png` пересобрал все `src-tauri/icons/*` (Windows square/Store, 32/64/128/128@2x, `icon.ico`, `icon.icns`, Android, iOS).
- `ZhakoLogo.svelte` теперь рендерит PNG: `src/lib/assets/zhako-logo.png` (128×128, 14.55 kB в сборке) вместо инлайнового SVG; на join-экране логотип 32×32.
- Первая release-сборка не обновила Windows-ресурс иконки (инкрементальный `tauri-build` держал старый `.ico`); после обновления mtime `src-tauri/build.rs` и повторной сборки `ExtractAssociatedIcon` из exe показал новую иконку 32×32 (скриншот `.artifacts/logo-exe-icon.png`), join-экран — `.artifacts/logo-join.png`.
- Проверки: `check` 0/0, **191 тест / 30 файлов**, Prettier/cargo fmt clean. Сборка с новым лого до бампа версии: exe **8 902 144 байта (8.49 MiB)**, SHA256 `6E9B84150405D5BEFE9AAAEB5B3EAF734F4D7C699B48DCF47961E845D1476A8B`; JS 504.00 kB (gzip 163.99), CSS 40.64 kB (gzip 10.39).
- Релиз **0.5.2** (15.12.2026): версия поднята в `package.json`/`package-lock.json`, `src-tauri/Cargo.toml`/`Cargo.lock`, `tauri.conf.json`, fallback `ru.ts`; CHANGELOG `[0.5.2]` (новый логотип от knbik), README (иконка указывает на `src/lib/assets/zhako-logo.png`, автор логотипа, тег `v0.5.2`). Release build успешен (Rust release 2m 07s): exe **8 902 144 байта**, SHA256 `2C724A5F967B62840F5200CDDF9BE1ED6DC4B9735D729C92C6C89FAF0A79A6CB`, FileVersion/ProductVersion 0.5.2; иконка из exe — новая 32×32 (`.artifacts/logo-exe-icon-052.png`); JS 504.00 kB (gzip 163.99), CSS 40.64 kB (gzip 10.39).

## Закреплённые сообщения и поиск: PIN-1.1 / миграция истории v2 (17.12.2026)

- `src-tauri/src/history_db.rs`: `init_schema` заменён на версионный `migrate(&mut Connection)`. `open()` больше не сбрасывает `user_version`; читает версию, v0/v1 поднимает до v2 в `BEGIN IMMEDIATE`-транзакции с повторной проверкой версии, v2 — no-op, v>2 — ошибка без изменений.
- Схема v2: `messages.search_text TEXT NOT NULL DEFAULT ''` (v1 → `ALTER TABLE` после `PRAGMA table_info`), `pins(room_id, message_id, pinned_at, at, user_id, author_name, text, attachment_name, attachment_mime, PRIMARY KEY(room_id, message_id))`, индекс `pins_room_pinned_at(room_id, pinned_at DESC)`, существующие индексы `messages`/`meta`. `pins` без FK на `messages` — снимки переживут trim/clear.
- Backfill `search_text`: `body` JSON → `text` + `name` + `attachment.name` через `\n`, `NFC` + `to_lowercase()`; битый JSON → пустая строка, строка не удаляется. `history_db_append` и JSONL-импорт `history_db_migrate` сразу пишут `search_text`. Добавлена точная зависимость `unicode-normalization = "=0.1.26"` (Cargo.lock обновлён).
- Заготовка PIN: `PinnedMessage` (camelCase serde), `validate_pin_snapshot` (id/user_id ≤128 байт, автор ≤64, текст ≤1000 code points, вложение ≤255, mime ≤100, пустой снимок/битые control-символы запрещены), `pin_count`/`ensure_pin_limit` (лимит 100 на комнату, проверяется в `history_db_pin` на PIN-1.2). Пока `#[allow(dead_code)]` — команды PIN-1.2 ещё не добавлены.
- Проверки: `cargo fmt --check` clean, `cargo check` без предупреждений, `cargo test --lib` — **11 passed** (добавлены fresh v2, v1→v2 backfill, идемпотентность, v3 reject, валидация снимка/лимит по комнатам; старые 5 тестов сохранены). Версия 0.5.2, release build не пересобирался. `TODO-CHAT.md`: PIN-1.1, SEARCH-1.1, SEARCH-1.2 отмечены `[x]`.

## Закреплённые сообщения: PIN-1.2 — Rust-команды (17.12.2026)

- В `src-tauri/src/history_db.rs` добавлены внутренние helpers `pin_message`, `unpin_message`, `list_pins` и Tauri-команды `history_db_pin`, `history_db_unpin`, `history_db_pins`, `history_db_pin_count`; все зарегистрированы в `generate_handler!` в `src-tauri/src/lib.rs`.
- `history_db_pin(app, room, pin: PinnedMessage)`: валидирует комнату и снимок, открывает `BEGIN IMMEDIATE`-транзакцию, проверяет `EXISTS` по `(room_id, message_id)`; если pin уже есть — no-op (снимок и `pinned_at` не меняются), иначе проверяет лимит 100 на комнату, вставляет строку (автор/имя вложения сохраняются trim) и коммитит. Ошибка лимита — `pin limit reached (max 100)`.
- `history_db_unpin(app, room, message_id) -> u64`: валидирует id, удаляет строку, возвращает число удалённых (0 — если не было).
- `history_db_pins(app, room) -> Vec<PinnedMessage>`: сортировка `pinned_at DESC, message_id ASC`; `PinnedMessage` сериализуется в camelCase (`messageId`, `pinnedAt`, `authorName`, `attachmentName`, `attachmentMime`).
- `history_db_pin_count(app, room) -> i64`.
- `clear`/`trim` по-прежнему удаляют только `messages` — `pins` не затрагиваются (проверено тестом).
- Проверки: `cargo fmt --check` clean, `cargo check` без предупреждений, `cargo test --lib` — **15 passed** (новые: roundtrip/порядок/идемпотентность/unpin, изоляция комнат + сохранение после удаления messages, лимит только для новых pin, валидация до вставки). `npm run check` 0/0, `npm test` 191/191 (30 файлов), `npm run fmt:check` clean. Версия 0.5.2, release build не пересобирался. `TODO-CHAT.md`: PIN-1.2 `[x]`; следующий шаг — PIN-1.3 (TS-обёртки и `pins.ts`).

## Закреплённые сообщения: PIN-1.3–1.5 — TS-обёртки, fallback, тесты (17.12.2026)

- `src/lib/storage/files.ts`: тип `HistoryPin` и обёртки `historyDbPin(room, pin)`, `historyDbUnpin(room, messageId) -> number`, `historyDbPins(room) -> HistoryPin[]`, `historyDbPinCount(room) -> number`.
- `src/lib/chat/pins.ts`: `PinnedMessage = HistoryPin`; константы лимитов (`PINS_MAX_PER_ROOM=100`, id ≤128 байт, текст ≤1000 code points, автор ≤64, вложение ≤255, mime ≤100); `PinError` с кодами `invalid | limit | storage`; `normalizePinnedMessage`/`normalizePinnedMessages` (trim автора/вложения/mime, проверка control/whitespace, длины, пустого снимка, дедупликация по `messageId`, сортировка `pinnedAt DESC, messageId ASC`, кэп 100); `sortPinnedMessages`.
- Browser fallback (`pins.ts`): `localStorage` ключ `zhako-pins-v1:<roomId>`; `loadPinnedMessages`, `pinMessage` (идемпотентно; существующий id возвращает старый снимок; лимит 100 только для нового id), `unpinMessage`, `pinCount`. Битый JSON при чтении → `[]`; ошибка записи → `PinError("storage")`; комнаты изолированы. Tauri-путь вызывает команды PIN-1.2, `limit reached` маппится в `PinError("limit")`.
- Rust-тесты (`history_db.rs`): добавлен `pins_handle_special_characters_and_ids` — id `../weird:"id\{}[]`, userId `user/.."\\`, автор/текст с кириллицей и эмодзи, вложение с кавычками; проверка roundtrip/JSON/unpin. Всего **16 passed**.
- TS-тесты: `src/lib/chat/pins.test.ts` (10 тестов) — нормализация/валидация/лимиты, сортировка/дедуп/кэп, browser fallback, лимит только для новых pin, битый JSON, ошибка storage. `npm test` — **201 тест / 31 файл**, `npm run check` 0/0, Prettier/cargo fmt clean.
- Версия 0.5.2, release build не пересобирался. `TODO-CHAT.md`: PIN-1.3, PIN-1.4, PIN-1.5 `[x]`; следующий шаг — PIN-2.1 (`ChatStore`: `pins`, `pinsOpen`, загрузка/закрепление/открепление).

## Закреплённые сообщения: PIN-2.1–2.4 — ChatStore (17.12.2026)

- `src/lib/stores/chat.svelte.ts`: поля `pins`, `pinsOpen`, `pinsLoading`, `pinError`; методы `isPinned`, `loadPins`, `pinMessage`, `unpinMessage`, `togglePin`, `clearPinError`; `messageAuthorName` повторяет логику имени из `ChatPanel`; `pinSnapshot` собирает снимок из `ChatMessage` (id/at/pinnedAt/userId/имя/текст/вложение) и прогоняет через `normalizePinnedMessage`.
- `setHistoryContext` сбрасывает pin-состояние и вызывает `loadPins()` до раннего выхода при `history.enabled=false`; `reset()` очищает in-memory pins, `closePanel()`/закрытие чата сбрасывает `pinsOpen`. Асинхронные ответы проверяют актуальность `historyRoomId`; ошибки `PinError` попадают в `pinError`.
- PIN-2.3: закрепление при выключенной истории работает (снимок уходит в `pins`/localStorage, не в `messages`); собственный звук/PTT не задействованы. PIN-2.4: `room.ts` не менялся — pin/unpin только локальные, сетевых action/presence нет.
- Тесты: новый `src/lib/stores/chat-pins.test.ts` (4 теста) — снимок/персистентность/изоляция комнат/unpin, имя своего displayName и метаданные вложения, работа при `history.enabled=false`, пустой снимок/ошибка и `reset()` без удаления storage.
- Проверки: `npm run check` 0/0, `npm test` — **205 тестов / 32 файла**, `npm run fmt:check` clean, `cargo fmt --check` clean. Версия 0.5.2, release build не пересобирался. `TODO-CHAT.md`: PIN-2.1…2.4 `[x]`; следующий шаг — PIN-3 (JUMP) и PIN-4 (UI).

## Закреплённые сообщения: PIN-3 / JUMP (17.12.2026)

- Rust: `HistoryContext {records, hasOlder, hasNewer}`, `context_around(connection, room, message_id, before, after)` — якорь по `(room_id,id)`, выборка до/после с tie-break `ORDER BY at, id` и `LIMIT before/after + 1` для флагов, `clamp 0..500`; команда `history_db_context` (добавлена в `generate_handler!`), невалидные id/комната и отсутствующее сообщение обработаны. 2 новых Rust-теста (tie-break, границы, отсутствие/ошибки) — всего **18 passed**.
- TS: `historyDbContext`/`HistoryContextPage` в `files.ts`, `loadHistoryContext` в `history.ts` (SQLite и browser-fallback). Исправлен `parseHistory`: браузерный fallback сохраняет JSON-массив, а читал только JSONL — теперь понимает оба формата.
- `ChatStore`: `historyHasNewer`, `historyLoadingNewer`, `highlightedId`, `jumpError`; `jumpToMessage(id)` (подсветка в окне или контекст 100+100 из SQLite, живые сообщения сохраняются, проверка что цель реально в контексте), `loadNewer()` (последние 200, сброс флага), `clearJumpError()`, снятие подсветки через 2 с, токен против устаревших ответов при reset/смене комнаты; при `history.enabled=false` — только текущая сессия.
- `ChatPanel`: `data-message-id` на ряду сообщения, подсветка `ring-1 ring-z-primary/50 + bg-z-primary/10`, эффект прокрутки `scrollIntoView({block:"center"})` с учётом `prefers-reduced-motion`, кнопка «К последним сообщениям», ошибка JUMP в composer (`role=status`, warning), новые строки `ru.chat.backToLatest`/`messageUnavailable`.
- Тесты: `src/lib/stores/chat-jump.test.ts` (5 тестов) — подсветка/снятие, контекст старого сообщения + `loadNewer`, сохранение live-сообщений, отсутствующее сообщение, `history.enabled=false`, устаревший jump после reset. Итог: `npm run check` 0/0, `npm test` — **210 тестов / 33 файла**, Prettier/cargo fmt clean. Версия 0.5.2, release build не пересобирался. `TODO-CHAT.md`: PIN-3.1 и JUMP-1…7 `[x]`; JUMP-8 (gate из UI PIN/SEARCH) — после PIN-4/SEARCH-3. Следующий шаг — PIN-4 (UI закреплённых).

## Закреплённые сообщения: PIN-4 — UI (17.12.2026)

- `ChatPanel.svelte`: кнопка `Pin` в шапке чата с badge-счётчиком, `aria-expanded`/`aria-controls`, popover 300px под шапкой (на узком окне `left-2 right-2`), список с автором/временем/превью/«Изображение · имя», кнопками «Перейти»/«Открепить», empty/loading/error (`role="alert"`). У сообщения — `Pin`/`PinOff` с `aria-label`/`aria-pressed`; закреплённое помечено `primary`. Закрытие popover: Esc, клик вне (`window.pointerdown`), повторный клик, закрытие чата; спиннер на «Перейти» через `jumpingId`; ошибка JUMP показывается в popover, а вне popover — в composer.
- `ru.ts`: строки `pinMessage`, `unpinMessage`, `pinnedTitle`, `pinnedCount`, `pinnedEmpty`, `pinnedGo`, `pinnedUnpin`, `pinnedAttachment`, `pinnedAttachmentLabel`, `pinnedLoading`.
- `DESIGN.md` §4.8: описание Pin-кнопок, popover, локальности и JUMP-подсветки/возврата к последним сообщениям.
- Runtime Chrome (2 профиля, CDP 9851/9852, fake media): A создал комнату, B вошёл (2/8), A закрепил второе из трёх сообщений — A: label «Закреплённые сообщения: 1», badge 1, `aria-pressed=true`; B: label «…: 0», popover отсутствует. Popover A: 300×156.8, текст с автором/превью/кнопками; «Перейти» закрыл popover, строка получила `ring-1 ring-z-primary/50 bg-z-primary/10`, через 2.3 с подсветка снята. «Открепить» → empty state и count 0. При 720×560 popover rect 413..713 × 116..272.8, всё в viewport; скриншот `.artifacts/pin4-compact.png` проверен. После очистки истории и reload A: pin сохранился, «Перейти» оставил popover открытым с alert «Сообщение больше не в истории.»; скриншот `.artifacts/pin4-missing.png`.
- Проверки: `npm run check` — 0/0; `npm test` — **210 тестов / 33 файла**; Prettier clean. `TODO-CHAT.md`: PIN-4.1…4.5 `[x]`. PIN-5.2 (полный runtime, включая Tauri и JUMP из UI к старому сообщению) и Gate PIN остаются. Версия 0.5.2, release build не пересобирался.

## Закреплённые сообщения: PIN-5.2 runtime + PIN-6.1 документация (17.12.2026)

- **Release-сборка 0.5.2 с PIN/JUMP:** `npm run tauri build -- --no-bundle` успешен (4954 modules, Rust release 2m 10s); JS **520.84 kB** (gzip 168.05), CSS **41.29 kB** (gzip 10.52). Exe: `F:\zhako\src-tauri\target\release\zhako.exe`, **9 085 952 байта**, 17.12.2026 02:22:27, SHA256 `993552F31F457AAFFBE7EF081AF1077E98C0A8B3184D6970E7A783359DC56356`, FileVersion/ProductVersion 0.5.2. CI/release проверяют лимит `9MB` (PowerShell = 9 437 184 байта) — проходит; в десятичных МБ 9.09 (8.67 MiB).
- **Tauri release ↔ Chrome (CDP 9860/9861), комната `CCGD-KFQP-T6YM-R4PH-2CGG`, 2/8:** Tauri A закрепил живое сообщение «Tauri второе»; в SQLite засеяно 250 старых сообщений `seed-0…249` и закреплён `seed-0` («Самое старое сообщение»). После перезапуска Tauri A header показывает «Закреплённые сообщения: 2» (оба pin из SQLite), у Chrome B — 0 (наборы локальны). В popover у A два элемента; «Перейти» у `seed-0` закрывает popover и открывает контекстное окно (101 сообщение: `seed-0…seed-100`), целевое сообщение в DOM с подсветкой, доступна кнопка «К последним сообщениям». Возврат к последним: 200 сообщений (`seed-50…seed-249`), `seed-0` отсутствует, счётчик pin остаётся 2. После `history_db_clear` (удалено 250 сообщений) закреплённые сохранились; «Перейти» по `seed-0` оставляет popover открытым и показывает alert «Сообщение больше не в истории.». Скриншоты: `.artifacts/pin52-tauri-pins.png`, `pin52-tauri-jump.png`, `pin52-tauri-missing.png`.
- **Screen share sanity:** Chrome B → Tauri A показ экрана работает (`Экран ·`, видео `readyState 4`, 1920×1080), stop скрывает сцену; голос/roster 2/8 не затронуты.
- **Тесты/доки:** `npm run check` 0/0; `npm test` — **210 тестов / 33 файла**; `cargo test --lib` — **18 passed**; Prettier и `cargo fmt --check` clean. `README.md` — bullet про закреплённые сообщения; `CHANGELOG.md` — `[Unreleased]`: pinned messages + history schema v2; `TODO-CHAT.md` — PIN-5.2, PIN-6.1, Gate PIN `[x]`; JUMP-8 остаётся до SEARCH. Ограничение: при отсутствии сообщения в истории остаётся только снимок в списке, «Перейти» пишет «Сообщение больше не в истории.».

## Поиск по чату SEARCH (17.12.2026)

- Rust (`history_db.rs`): `HistorySearch {records, hasMore}`; `normalize_search_query` (trim, 2..200 code points, без control); `search_messages(connection, room, query, limit, offset)` с `instr(search_text, ?) > 0`, `ORDER BY at DESC, id DESC`, `LIMIT limit+1 OFFSET`, clamp 1..100; команда `history_db_search(app, room, query, limit, offset)` зарегистрирована в `lib.rs` после `history_db_context`. Тесты: `search_finds_text_author_and_attachment_case_insensitively`, `search_paginates_and_does_not_cross_field_boundaries`, `search_validates_query_room_and_limits`; всего `cargo test --lib` — **21 passed**.
- TS: `files.ts` — `HistorySearchPage`/`historyDbSearch`; `history.ts` — `searchHistory` (Tauri SQLite + browser localStorage по тексту/имени/вложению, newest-first, pagination); новый `src/lib/chat/search.ts` — `normalizeSearchText`, `normalizeSearchQuery`, `buildRecordSearchText`, `splitHighlight` (карта границ после NFC/lower-case), `buildSnippet` (радиус 48, «…», не рвёт emoji), `SEARCH_MIN_LENGTH=2`, `SEARCH_MAX_LENGTH=200`, `SEARCH_PAGE_SIZE=50`, `SEARCH_DEBOUNCE_MS=220`.
- `ChatStore`: `searchOpen/searchQuery/searchResults/searchLoading/searchLoadingMore/searchHasMore/searchError`; `openSearch/closeSearch/clearSearchInput/setSearchQuery/runSearch/loadMoreSearchResults`; `searchToken` отменяет устаревшие ответы, проверка room/query; при `history.enabled=false` — фильтр по `chat.messages` текущей сессии через `messageAuthorName`; `closeSearch()` при закрытии панели/смене комнаты/очистке истории/`reset()`. Юнит-тесты: `search.test.ts` (7), `chat-search.test.ts` (5). Всего `npm test` — **222 теста / 35 файлов**; `check` 0/0; Prettier/cargo fmt clean.
- `ChatPanel`: кнопка `Search` в шапке перед Pin (`data-search-toggle`, `aria-expanded`/`aria-controls`), строка `#chat-search` 40px (`role="search"`, input 12px, `X`, автофокус), замена ленты результатами: мини-аватар, подсвеченное имя (mark `primary/35`), время, сниппет 2 строки, строка вложения с `ImagePlus`, loading/empty/hint/error, «Показать ещё», `sr-only aria-live`. Открытие поиска закрывает Pin/emoji, открытие Pin/emoji закрывает поиск; Esc закрывает поиск; клик по результату вызывает `jumpToMessage`, при успехе закрывает поиск; при ошибке JUMP остаётся в области результатов (`role=alert`).
- Runtime Chrome (A/B, комната `998W-RXSU-EPF8-YXTN-QNBY`, 2/8): поиск «привет» → 1 результат с подсветкой, «аня» → 2 результата (подсветка имени), «борис» → 1 по имени, «п» → hint «Введите минимум 2 символа», «неттакого» → «Ничего не найдено», «avatar-test» → 1 с подсветкой имени вложения `avatar-test.png`; клик → поиск закрылся, target с highlight; Esc → поиск закрыт, лента видна. Скриншот `.artifacts/search-results.png`.
- Runtime Tauri release (CDP 9880, комната `6CSK-A28W-AN9M-DR8M-GVD7`): в SQLite засеяно 250 записей (`seed-0` «Самое старое совпадение», `seed-1` с `Фото.PNG`, автор «Архив»); reload + вход; поиск «самое старое» (seed-0 вне окна 200) → 1 результат, клик → `seed-0` в DOM с подсветкой, 101 сообщение, есть «К последним сообщениям»; поиск «фото.png» → подсветка `Фото.PNG`, клик → `seed-1` с подсветкой; «К последним сообщениям» → 200 сообщений (`seed-249` есть, `seed-0` нет); «архив» → 50 результатов + «Показать ещё» → 100; при 720×560 поле поиска без overflow. Скриншоты `.artifacts/search-tauri-jump.png`, `search-tauri.png`.
- Release-сборка 0.5.2 с SEARCH (до бампа версии): Vite 4955 modules, JS **533.48 kB** (gzip 170.75), CSS **41.66 kB** (gzip 10.55); exe `F:\zhako\src-tauri\target\release\zhako.exe`, **9 095 680 байт**, 17.12.2026 02:38:02, SHA256 `C551277671FE9AAB577A2BD88520C6D2DC2EAA2C4BE026E5E137A49082BB8529`; PowerShell-бюджет `9MB` (9 437 184 байта) проходит.
- **Release 0.5.3 (17.12.2026):** `npm run check` 0/0, `npm test` — **222 теста / 35 файлов**, `npm run fmt:check` и `cargo fmt --check` clean; `npm run tauri build -- --no-bundle` успешен (Rust release 2m 08s, Vite 4955 modules, JS 533.48 kB / gzip 170.75, CSS 41.66 kB / gzip 10.55). Exe `F:\zhako\src-tauri\target\release\zhako.exe`, **9 095 680 байт**, 17.12.2026 02:46:19, SHA256 `374F72A6A6A9F7B31C3AF893BF3BA4D185962F5246AA7CCAAED6E8EEB0D64B28`, FileVersion/ProductVersion 0.5.3; бюджет `9MB` проходит.
- Не выполнено: SEARCH-5.2 — отдельный замер `instr`-поиска на 10k сообщений / 50 МБ; `history.enabled=false` в runtime не проверялся (только unit-тест и подсказка в UI). SQLite-миграция v2 и `search_text` описаны в разделах PIN-1.1/PIN-3 выше.

## 0.5.4 (18.12.2026; финальная сборка после CSP-фикса — 20.12.2026)

- Soundboard: удалена задержка 2 с между воспроизведениями (`SOUNDBOARD_RATE_MS`, `lastPlayAt` и проверка в `SoundboardEngine.play`), новый звук запускается сразу и останавливает предыдущий; в `SoundboardPanel` убран блок `rateLimited`, ошибка запуска — `ru.soundboard.playFailed` («Не удалось воспроизвести звук.»). `ru.soundboard.rateLimited` удалён.
- Версия 0.5.4 поднята в `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` (пакет zhako), `src-tauri/tauri.conf.json`, `src/lib/i18n/ru.ts`; README (тег `v0.5.4`), CHANGELOG (`[0.5.4] - 2026-12-18`), `TODO-A-PLAN.md` обновлены. `docs/build-notes.md` — этот раздел.
- Проверки и release-сборка 0.5.4: `npm run check` 0/0, `npm test` — **225 тестов / 36 файлов**, Prettier/cargo fmt clean; `npm run tauri build -- --no-bundle` успешен (Vite 4957 modules, JS **534.01 kB** / gzip 171.20, CSS **41.66 kB** / gzip 10.55; Rust release 2m 07s); exe `F:\zhako\src-tauri\target\release\zhako.exe`, **9 095 680 байт**, 20.12.2026 02:00:40, SHA256 `2BFE204F4A57A05F94887C1877FA376C7AB4EC61617DF77E734903EA8E71F7DD`, FileVersion/ProductVersion 0.5.4; бюджет `9MB` проходит. Пасхалка (0.5.3): placeholder имени выбирается случайно из `src/lib/i18n/names/ru.ts` (53 имени) один раз за запуск.

### Исправление импорта фоновой музыки в release (20.12.2026)

- Симптом: при добавлении своего трека в фоновую музыку в release-сборке — «Не удалось сохранить трек на диск.». В `zhako-data/music` файл не появлялся, `music.tracks` оставался пустым.
- Причина: CSP `connect-src 'self' https: wss:` не разрешал IPC custom protocol (`http://ipc.localhost`). Tauri переходил на postMessage fallback; в консоли — `IPC custom protocol failed, Tauri will now use the postMessage interface instead`. Через fallback `invoke("music_write", Uint8Array, { headers: { "x-file-name": ... } })` не доставлял raw body, Rust возвращал `expected raw music payload`, а `MusicPanel` показывал это как `ru.music.errors.storage`. В dev через Vite raw body + header работали.
- Исправление: в `src-tauri/tauri.conf.json` в `connect-src` для `csp` и `devCsp` добавлено `ipc: http://ipc.localhost`. Проверено на release-сборке с временным identifier `dev.zhako.test` (CDP 9904): warning про IPC исчез, прямой `music_write` с `Uint8Array` + `x-file-name` вернул путь `target\release\zhako-data\music\probe-debug.bin`. После проверки identifier возвращён `dev.zhako.desktop`, release 0.5.4 пересобран.
- Для продакшена: в `CHANGELOG.md` добавлен раздел Fixed; если v0.5.4 уже опубликован на GitHub, для доставки фикса нужен новый патч-релиз (0.5.5).

### Маршрутизация звука на два устройства вывода — Windows 10 (20.12.2026)

- **Зачем:** на Windows 10 `getDisplayMedia({ audio })` не поддерживает `restrictOwnAudio` (`track.getSettings().restrictOwnAudio === false`, `deviceId: "loopback"`) и loopback захватывает весь системный вывод, включая звук самого zhako. Workaround: звук zhako направить на отдельное (не default) устройство вывода, а звук игры/музыки оставить на устройстве по умолчанию — его и захватывает loopback.
- **Что изменено:**
  - `src/lib/rtc/remote-screen-audio.ts`, `src/lib/rtc/remote-soundboard.ts` — `sinkId`, `supportsSinkId()`, `setSinkId()`, `applySink()` для `<audio>` удалённых участников (ранее шли на default).
  - `src/lib/audio/sounds.ts` — `setSinkId()` для `AudioContext` уведомлений/превью (сохраняется и применяется при создании контекста); `src/lib/audio/soundboard.svelte.ts` — `setSinkId()` для локального `AudioContext` soundboard.
  - `src/lib/stores/audio.svelte.ts` — `applyOutput()` стал публичным и применяет sink ко всем менеджерам (`remoteAudio`, `remoteMusic`, `musicEngine`, `remoteSoundboard`, `remoteScreenAudio`, `sounds`) и к `AudioContext` монитора/метра; `App.svelte` при восстановлении настроек вызывает `audio.applyOutput(outputId)`.
  - `ScreenShareDialog.svelte` + `ru.screen.shareAudioTwoOutputs` — подсказка про Windows 10 и два устройства вывода (warning при системном default, info при выбранном устройстве).
- **Проверки:** `npm run check` — 0/0; `npm test` — **225 тестов / 36 файлов**; Prettier и `cargo fmt --check` clean. Release-сборка: Vite 4957 modules, JS **536.12 kB** (gzip 171.23), CSS **41.66 kB** (gzip 10.55); Rust release 1m 59s. Exe `F:\zhako\src-tauri\target\release\zhako.exe`, **9 096 192 байта**, 20.12.2026 02:16:31, SHA256 `F6486618DA91E53B8C0EF751773A5194F8D29176F88BBFDD712E78824952A20E`, FileVersion 0.5.4. Runtime-проверка на двух устройствах вывода не выполнялась (нужны два физических выхода на Win10).

## Улучшения soundboard — 0.6.0 (21.12.2026)

- **Модель:** `SoundFolder { id, name, createdAt }`, `UserSoundRef.folderId: string | null`, `SettingsValues.soundboard: { sounds, folders, volume }`. `normalizeFolders` (NFC, trim, ≤32 code points, уникальные имена без учёта регистра, ≤30 папок), `normalizeUserSounds` (валидный `folderId` или `null`, dedupe по hash, ≤50, порядок массива сохраняется), `normalizeSoundboard`. Старые настройки без папок открываются без ошибок; `mutedUsers` в настройки не входит.
- **Организация:** `src/lib/audio/soundboard-organize.ts` — `createFolder`, `renameFolder`, `deleteFolder` (звуки → `folderId: null`), `moveSoundToFolder`, `reorderSound`, `moveSoundNextTo`, `filterSounds` (через `normalizeSearchQuery`/`normalizeSearchText` из `chat/search.ts`), `addSoundToFolder`. Unit-тесты в `soundboard-organize.test.ts`.
- **Панель `SoundboardPanel.svelte`:** поиск (2–200 code points, подсветка `<mark>`, бейдж папки, «Ничего не найдено», Esc), папки (inline создание/переименование, collapse/expand, активная папка — цель импорта, «Без папки», удаление непустой папки через диалог 380px с чек-боксом «Перенести звуки в „Без папки“» и disabled-кнопкой без него), DnD (`application/x-zhako-sound`, drop-линия, drop на папку/корень; при поиске — только перестановка, папка не меняется), `Alt+↑/↓` и `aria-live`, пакетная загрузка (`multiple`, прогресс «Импорт N из M…», итог «Добавлено / Пропущено / Ошибок», до 5 ошибок по файлам, блокировка операций на время импорта).
- **Пакетный импорт:** `importUserSounds(files, { folderId, onProgress })` в `user-sounds.ts`: последовательная обработка, ошибка/дубликат не отменяют остальные, лимит 50, цель — открытая папка или корень, новые звуки в начало целевой группы в порядке выбора; `updateSoundboard` сохраняет `folders`/`volume`; после каждого успешного файла настройки обновляются.
- **Mute участника:** `src/lib/rtc/remote-soundboard.svelte.ts` (перенесён с `.ts`): реактивный `mutedIds`, `isUserMuted`, `setUserMuted`, `toggleUserMuted`, `clearMutedUsers`, `applyMute`; `attach` применяет mute к `<audio>`, `detach`/`stopAll` mute не сбрасывают, `volume`/`sinkId` не меняются. Кнопка `Volume2`/`VolumeX` на `PeerTile` (правая колонка, включая compact) только для чужих плиток; `RoomScreen` передаёт `soundsMuted`/`onsoundstoggle`; `App.svelte` вызывает `clearMutedUsers()` в `handleRoomFull`, `join`, `leave`, `onDestroy`. Тост «Имя: название» остаётся, mute в localStorage/JSON не пишется.
- **Проверки:** `npm run check` — 0 ошибок / 0 предупреждений; `npm test -- --run` — **245 тестов / 39 файлов**; `npm run fmt:check` и `cargo fmt --check` clean. Новые тесты: `soundboard-organize.test.ts` (9), `remote-soundboard.test.ts` (2), `user-sounds.batch.test.ts` (5), блок soundboard в `settings.test.ts`.
- **Runtime Chrome (Vite dev, CDP 9940/9941, seed localStorage):** панель с папками; поиск «бараб» → 2 результата с подсветкой и бейджами; 1 символ → подсказка; «неттакого» → «Ничего не найдено»; `Alt+ArrowDown` при поиске переставил «Барабаны» после «Барабанный бой» и сохранился в localStorage, `aria-live` объявил позицию; Esc очистил поиск; создание папки «Новая папка» (активна), дубликат «розыгрыш» → ошибка; диалог удаления непустой папки: confirm disabled без чек-бокса, enabled после; mute на `PeerTile` переключил aria-label/aria-pressed и не попал в localStorage. Скриншот `.artifacts/sbimp-panel.png`.
- **Runtime Tauri dev (CDP 9950, `target/debug/zhako-data`):** папка «Розыгрыш» создана и активна; пакетная загрузка 4 файлов (`alpha.wav`, `beta.wav`, `long.wav` 31с, `broken.wav` текст) → «Добавлено: 2. Пропущено: 0. Ошибок: 2.» с причинами по файлам; файлы в `user-sounds/`, alpha/beta в папке; после сворачивания папки gamma.wav попал в корень; поиск «alp» нашёл alpha с бейджем; удаление папки с чек-боксом перенесло alpha/beta в «Без папки», все 4 файла остались; DnD синтетическими DragEvent изменил порядок [gamma, custom-test, alpha, beta] → [custom-test, alpha, beta, gamma] и сохранился в настройках. Скриншот `.artifacts/sbimp-tauri.png`.
- **Ограничения runtime:** слышимость soundboard при mute на слух не проверялась (unit-тест проверяет `audio.muted`); DnD проверен синтетическими DragEvent, не физическим перетаскиванием мышью; UI проверялся в Chrome и Tauri dev.
- **Правки UI soundboard (21.12.2026, после первого 0.6.0):** глобальная кнопка Add убрана, `Plus` добавлен в заголовок каждой папки и «Без папки» (`pickFiles(folderId)` → `openSection = folderId ?? ROOT_SECTION`, aria-label «Добавить звук в «…»»); `activeFolderId` заменён на `openSection: string | null` (`ROOT_SECTION = "__root__"`), аккордеон — открыт максимум один раздел, «Без папки» сворачивается, повторный клик закрывает; поиск: `searchScopeFolderId` = `undefined` при `null` (везде, caption «Поиск по всем папкам»), `null` при открытом корне (только «Без папки»), иначе id папки; `importSummary`/`importErrors` скрываются через 10 с (`SUMMARY_TIMEOUT_MS`, таймер очищается в `onDestroy`/новом импорте); DnD-обработчики сняты с `<section>`, оставлены на заголовках, пустых drop-зонах и строках, строки останавливают всплытие — список открытой папки больше не заменяется подсказкой и папка не «сворачивается» при перетаскивании. Runtime Chrome (CDP 9940/9941, seed localStorage, `sbimp-fixes.mjs`/`sbimp-fixes2.mjs`): изначально все секции свёрнуты, Add-кнопки у всех секций, глобальной нет; поиск «бараб» при свёрнутых → 2 результата и caption «Поиск по всем папкам»; открыта «Розыгрыш» → поиск только в ней (1 результат, caption «Розыгрыш»); открыт корень → f1 свернулась, поиск только в root (1 результат); сворачивание корня → снова поиск везде (2 результата); синтетический drag в открытой f1 + dragover на строке/секции → список из 2 строк сохраняется, `aria-expanded=true`; `npm run check` 0/0, 245 тестов/39 файлов, Prettier clean. В Tauri release (CDP 9960) проверено: в панели только кнопки «Добавить звук в «мои»» и «Добавить звук в «Без папки»» (глобальной нет); пакетный импорт `alpha.wav` + `beta.wav` → «Добавлено: 2. Пропущено: 0. Ошибок: 0.», оба в корне; через 10.8 с сводка исчезла (`hasAdded:false`), звуки остались. Тестовые alpha/beta из `target/release` удалены.
- **Правки DnD/подписи (21.12.2026):** подпись «Новые звуки — в «…»» под поиском удалена (`targetFolderName`, `ru.soundboard.importTarget`); DnD переписан на pointer events (ghost, `onDragPointerMove`, `onDragWheel`, автоскролл 36px, `data-sound-hash`/`data-drop-folder`): колесо мыши прокручивает список во время перетаскивания, после прокрутки цель drop пересчитывается. Runtime Chrome CDP (25 звуков, `sbimp-wheel2.mjs`/`sbimp-wheel3.mjs`): drag + wheel 240 → `scrollTop 240`, drop на `w6` → `w0` перемещён на позицию 7 («Звук 01» — позиция 7); drag + wheel до низа → drop на заголовок «Без папки» → `folderId:null`, f1 свёрнута, «Без папки» раскрыта (1 звук), ghost исчез; подписи «Новые звуки» в панели нет. `check` 0/0, 245 тестов/39 файлов, Prettier clean.
- **Release 0.6.0 (после правок UI и DnD/подписи, 21.12.2026):** `npm run tauri build -- --no-bundle` успешен; Vite 4958 modules, JS **564.26 kB** (gzip 179.01), CSS **43.01 kB** (gzip 10.71); Rust release 1m 59s. Exe `F:\zhako\src-tauri\target\release\zhako.exe`, **9 102 336 байт**, 21.12.2026 03:15:01, SHA256 `03AAF61334798DAFAFCF049AA6E26180BBE1A1861EF012D3BDC6C747020E0AAA`, FileVersion/ProductVersion 0.6.0; PowerShell-бюджет `9MB` (9 437 184 байта) проходит. Предыдущие сборки 0.6.0: 9 101 824 байт (`C4DFB24C…AD2777`, после первых правок UI), 9 101 312 байт (`610EC2EB…D1B35D`, до правок).

## Известные проблемы и ограничения M3–M5

1. **Микрофон в WebView2 требует одного клика.** Wry 0.58.2 без `permission_handler` оставляет нативный prompt WebView2; после «Разрешить» доступ сохраняется в user data dir. Бесшовный вариант — `on_permission_request` с `Allow` для `Microphone`, но это лишнее доверие без спроса.
2. **RAM определяется WebView2/Chromium.** Один экземпляр приложения — это несколько процессов браузера; ~400–550 MB в рабочем состоянии. Для цели «RAM < 150 MB» нужен нативный путь B (Rust UI + cpal/Opus/WebRTC без WebView). Exe при этом остаётся 5.31 MB.
3. **Monitor** использует второй поток с `processed: false`, чтобы AEC не съедал собственный голос; на динамиках возможен эхо-эффект. В UI есть совет про наушники.
4. **Trystero `addStream` не запоминает поток для будущих пиров.** В 0.27.0 вызов без текущих пиров ничего не отправляет. Решение: на `onUserJoin` вызывать `addStream(media.current, { target: userId })` — реализовано в `room.ts` (хранится актуальный `MediaStream`).
5. **`onUserLeave` иногда не срабатывает.** Добавлены fallback `onPeerLeave` и reconcile-таймер раз в 2 с в `App.svelte`; плитка исчезает максимум через ~2 с.
6. **`room-full` приходит с задержкой ~16 с.** Trystero не сообщает о переполнении мгновенно; UI показывает спиннер, затем ошибку. Для MVP приемлемо; можно предупреждать по числу известных пиров, но это не гарантия.
7. **Неверный код не даёт ошибку.** Код — это идентификатор комнаты и пароль одновременно: опечатка открывает другую пустую комнату. Это ожидаемое поведение; в UI стоит явно писать «проверьте код», если комната пустая.
8. **Linux** не проверялся: WebKitGTK и WebRTC — отдельный риск, Windows-first. **macOS** не проверялся; WKWebView системный, но .app не собирался.
9. **Deep link на Windows/Linux регистрируется вручную при старте** (`HKCU`), потому что portable exe не устанавливается. После переноса exe схема обновляется при следующем запуске. На macOS — только bundle.
10. **SmartScreen** предупреждает для неподписанного exe — трение, не зависимость.
11. **Настройки portable:** файл пишется рядом с exe, если папка доступна на запись; иначе — в `%APPDATA%`. Это не «настройки в реестре»: реестр используется только для deep-link.
12. `bundle.targets: "all"` оставлен для будущих инсталляторов; для portable используется `--no-bundle`.
13. **Смена хоткея:** если другое приложение уже заняло сочетание, `register` может не бросить ошибку (зависимость от ОС); UI показывает ошибку только при явном отказе. Для MVP приемлемо.
14. **Удаление пира после аварийного kill** занимает до ~10 с (WebRTC/Trystero не всегда шлёт leave сразу). Обычный выход через кнопку убирает плитку быстрее.
15. **RNNoise (enhanced)** режет музыку, инструменты и очень тихую речь; включать по умолчанию не стоит. Субъективное качество на реальном микрофоне ещё не записано — проверка на fake media подтверждает только работоспособность пайплайна.
16. **История чата локальная, но не сетевая.** Поздний участник не получает прошлые сообщения от пиров; история читается только с локального диска (SQLite). Сообщение при закрытом DataChannel не ставится в очередь, а показывает inline-ошибку. В памяти UI — окно до 1000 сообщений (стартует с 200), на диске — по лимиту объёма (50–1000 МБ или без лимита).
17. **Чат и сетка.** При открытой панели сетка принудительно становится 1–2-колоночной, чтобы плитки не сжимались; проверено на 720×560 с 2 пирами. Отдельный нагрузочный тест 8 пиров с открытым чатом не проводился.
18. **Double NS detection:** fake media в WebView2 игнорирует `noiseSuppression:false` (в `getSettings()` остаётся `true`), поэтому fake-media smoke не доказывает отсутствие двойной обработки. Реальные устройства (Brio/FIFINE) в NS-0.1 честно отдавали `false`; перед релизом проверить на них.
19. **CPU enhanced** в release с fake media/1/8: ~+3.7% одного ядра после отключения speaking-анимации; с включённой анимацией разница больше. Цель ≤ 3% не подтверждена на реальном голосе и 6 пирах.
20. **Задержка enhanced** ~23 ms (worklet 13.3 ms + baseLatency 10 ms) сверх обычного микрофонного пути; в mesh суммируется с jitter buffer. Для музыки/инструментов используйте `off`.
21. **CSP:** `'wasm-unsafe-eval'` добавлен только в `script-src`; это разрешает компиляцию WebAssembly, но не `eval` и не сетевые источники. `connect-src` остался прежним.

## Ручной чек-лист M0-26

- [x] exe запускается, окно открывается;
- [x] join-экран соответствует дизайну, тёмная тема;
- [x] «Создать комнату» → запрос микрофона → комната;
- [x] meter реагирует на голос (19% в тихой комнате);
- [x] monitor слышен в наушниках — подтверждено пользователем;
- [x] mute глушит monitor — подтверждено пользователем;
- [x] настройки открываются/закрываются (Esc, оверлей);
- [x] закрытие и повторный запуск без зависших процессов.

## Чек-лист M1 (автоматизировано)

- [x] две сессии в одной комнате видят roster 2/8;
- [x] RTP audio идёт в обе стороны (`inbound-rtp`/`outbound-rtp`);
- [x] mute и PTT синхронизируются через `makeUserState`;
- [x] leave убирает плитку и освобождает remote audio;
- [x] stats RTT/loss выводятся в top bar;
- [x] Tauri release ↔ Chrome: соединение и roster работают;
- [x] повторный запуск Tauri не оставляет зависших процессов (проверено вручную).

## Чек-лист M3 (автоматизировано)

- [x] 8 сессий в комнате: roster 8/8, RTT 0–1 ms, loss 0%, jitter 0–2 ms, audio live;
- [x] 8/8 остаются стабильными более 13 минут;
- [x] 9-я сессия получает `room-full`, 8 существующих не выпадают;
- [x] глобальный PTT в фоне: Pressed/Released, mute восстанавливается;
- [x] смена микрофона через `replaceTrack` не рвёт PC;
- [x] смена выхода через `setSinkId` работает в WebView2;
- [x] диалог stats по каждому пиру (RTT/loss/jitter/bitrate);
- [x] PBKDF2 600k ≈ 95 ms;
- [x] `npm run check` 0/0, `npm test` 28 passed, `npm run fmt:check` clean;
- [ ] RAM < 150 MB — не достигнуто, WebView2 ~517 MB; CPU 5.2% от 24 ядер.

## Чек-лист M4 (автоматизировано)

- [x] deep link cold start и при работающем приложении заполняет код;
- [x] второй запуск не создаёт процесс, окно фокусируется;
- [x] настройки (устройства, хоткей, lastCode) переживают перезапуск;
- [x] смена хоткея и reset перерегистрируют глобальный shortcut;
- [x] reconnect offline/online показывает `Переподключение` и возвращает P2P;
- [x] SAS и seal совпадают у Tauri и Chrome;
- [x] перезапуск пира: 1/8 → 2/8 без дублей, звук 27–30 kbps;
- [x] Tab проходит основной сценарий (11 элементов);
- [x] `npm run check` 0/0, `npm test` 39 passed, `npm run fmt:check` clean.

## Чек-лист M5 (автоматизировано)

- [x] release-профиль: `opt-level=3`, `lto=fat`, `codegen-units=1`, `panic=abort`, `strip`, static CRT;
- [x] `dumpbin /dependents` без `VCRUNTIME140.dll` / `MSVCP140.dll`;
- [x] portable: exe в пустой папке, настройки рядом, `portable:true`;
- [x] read-only папка: fallback в `%APPDATA%\dev.zhako.desktop`, `portable:false`;
- [x] реестр: только `HKCU\Software\Classes\zhako\shell\open\command`;
- [x] визуальный QA join/room/settings/stats, компактный режим для >6 плиток;
- [x] состояния: ошибка входа, offline/online toast, отказ микрофона, 1/8, 8/8, room-full;
- [x] чистый прогон 8/8: все 8 сессий видят roster 8/8, 7 peer connections;
- [x] 9-й участник получает «Комната заполнена» за ~1.9 с при полной комнате;
- [x] 6 пиров, 10 минут: roster стабилен, heap/DOM не растут, audio-элементы не накапливаются;
- [ ] чистая Win11 VM — заблокировано: Hyper-V есть, VM/ISO нет; нужна ручная проверка;
- [x] CI workflow создан; фактический запуск на GitHub не выполнялся (нет push);
- [x] README, CHANGELOG 0.1.0, THIRD_PARTY_NOTICES;
- [x] версия 0.1.0 в `package.json`, `Cargo.toml`, `tauri.conf.json`.
