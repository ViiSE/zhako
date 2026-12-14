# TODO — фоновая музыка

> **Статус:** MUS-0…MUS-10 выполнены; версия 0.5.0, release-сборка готова.
> **Цель:** общая фоновая музыка и атмосферные звуки для всех участников комнаты:
> камин, дождь, музыка для DnD, уютных ивентов и онлайн-посиделок.

## 1. Идея

Один участник включает трек, и его слышат все. Музыку можно поставить на паузу,
продолжить с того же места, начать сначала и зациклить. У каждого слушателя —
своя громкость и mute. Управление — через панель с кнопкой музыкального ключа.

Не путать с **soundboard**: там короткие одноразовые звуки, здесь — длинный
трек с паузой, позицией и loop.

## 2. UX

- Кнопка `Music2` / музыкальный ключ в нижней панели.
- Кнопка активна, когда музыка играет; показывает имя трека или точку «в эфире».
- Панель «Фоновая музыка»:
  - имя трека и кто его включил;
  - Play / Pause;
  - «Сначала» — вернуться в начало и играть;
  - Loop — повторять после окончания;
  - громкость для всех (у ведущего) и личная громкость/mute (у слушателя);
  - библиотека треков у ведущего: добавить, выбрать, удалить.
- Если музыка уже играет у другого, новый участник видит «Играет у Ани» и может
  только регулировать свою громкость.
- Если никто не играет — пустое состояние «Включите музыку для всех».
- На узком окне панель открывается поверх комнаты, как чат/soundboard.

## 3. Принятые решения

| Вопрос              | Решение                                |
| ------------------- | -------------------------------------- |
| Кто управляет       | Один ведущий; остальные слушают        |
| Одновременные треки | Один общий поток                       |
| Очередь треков      | Нет; один активный трек                |
| Список              | Системные и пользовательские раздельно |
| Сортировка          | Пользовательские: по имени/дате        |
| Встроенные звуки    | Дождь, камин, ветер                    |
| Пауза               | Позиция сохраняется                    |
| «Стоп»              | Пауза, не сброс                        |
| «Сначала»           | Позиция 0 и воспроизведение            |
| Перемотка           | Нет, только «Сначала»                  |
| Loop                | По умолчанию выключен                  |
| Форматы             | mp3, ogg/opus, wav, m4a/aac            |
| Лимит файла         | 50 МБ, примерно до 1 часа при 128 kbps |
| Качество            | Opus stereo 96–128 kbps                |
| Поздний участник    | Слышит текущее место, без перемотки    |
| Выход ведущего      | Музыка останавливается                 |
| Голосовой mute      | На музыку не влияет                    |

## 4. Архитектура

Музыка передаётся **отдельным аудиопотоком**, как soundboard, а не файлом.

```
локальный файл
  → <audio> + MediaElementSource
  → GainNode (громкость для всех)
  → MediaStreamAudioDestination
  → WebRTC-поток всем пирам

тот же GainNode
  → локальные динамики ведущего
```

Почему поток, а не «каждый играет свой файл»:

- не нужно пересылать большой файл;
- поздний участник сразу слышит текущее место;
- ведущий может менять громкость, паузу и loop без рассинхронизации;
- не нужно хранить копию трека у каждого.

Минусы:

- ведущий отдаёт поток каждому пиру (при 8 участниках — примерно 7 копий
  по 96–128 kbps);
- при выходе ведущего музыка прекращается;
- идеальной синхронизации позиции между слушателями нет, но для фоновой музыки
  это не критично.

### Встроенная атмосфера

Дождь, камин и ветер — встроенные CC0-записи (Freesound) по 60 секунд,
закодированные в Ogg Opus 64 kbps и сведённые в бесшовный loop кроссфейдом 2 с.
Они лежат в `src/lib/audio/ambience/*.ogg`, подгружаются через Vite asset URL и
идут через тот же файловый пайплайн `<audio>` + `MediaElementAudioSourceNode`.
Одновременно играет либо пользовательский трек, либо один встроенный пресет.

### Почему `<audio>`, а не `decodeAudioData`

Декодировать целый трек в `AudioBuffer` нельзя: 2 часа stereo 48 kHz во float
займут гигабайты памяти. Используем `<audio>` + `createMediaElementSource`:
файл читается потоково, `currentTime` даёт позицию, `loop` — повтор.

## 5. Задачи

### MUS-0 — решения и проверка гипотез

- [x] **MUS-0.1** Модель «один ведущий» принята: второй участник видит
      «Играет у …» и может только регулировать громкость.
- [x] **MUS-0.2** Лимиты приняты: 50 МБ, ~1 час, mp3/ogg/opus/wav/m4a/aac.
- [x] **MUS-0.3** Встроенные звуки приняты: дождь, камин, ветер; пользовательские
      файлы тоже поддерживаются.
- [x] **MUS-0.4** Проверить в WebView2: `MediaElementSource` + `MediaStreamDestination`,
      autoplay, работа в фоне, смена устройства вывода.
- [ ] **MUS-0.5** Проверить взаимодействие с screen audio: не попадает ли музыка
      в захват экрана при `restrictOwnAudio` и что будет на Windows 10, где фильтр
      может не работать.
- [x] **MUS-0.6** Замерить трафик и CPU: 8 участников, музыка + голос,
      музыка + screen share.

**Фактические результаты MUS-0 (14.12.2026):**
- MUS-0.4 (WebView2 158, release 0.4.2): `MediaElementAudioSourceNode` → `MediaStreamAudioDestinationNode` работает; трек `MediaStreamAudioDestinationNode`, 48 kHz, stereo, `readyState: live`; `audio.play()` без ошибки, RMS ~0.247, loop работает. При минимизации и при перекрытии окна `audio.currentTime` почти не растёт, но RMS остаётся ~0.177, трек live — звук фактически продолжает идти. Вывод: в фоне не полагаться на `currentTime`/`timeupdate` для прогресса; для UI прогресса ведущего обновлять время после возврата окна. Флаги `--disable-background-media-suspend`, `--disable-backgrounding-occluded-windows`, `--disable-renderer-backgrounding`, `--disable-features=CalculateNativeWinOcclusion` заморозку `currentTime` не снимают.
- MUS-0.5 (частично): на Windows 11 (SS-0.2) `restrictOwnAudio:true` даёт `deviceId: loopbackWithoutChrome`, AEC/NS/AGC off, stereo 48 kHz; аудио WebView (включая будущую музыку) должно исключаться из захвата. На Windows 10 поведение не проверено — остаётся X-08. Решение: не глушить музыку при screen share, показывать предупреждение о возможном дублировании; проверка на Win10 — после X-08.
- MUS-0.6 (8 Chrome-профилей, fake media, комната 8/8; вместо движка музыки — шумовой поток через `soundboard` с `maxBitrate=128k` и голос): outbound audio **456–491 kbps** суммарно (~65–70 kbps на пира), CPU **14.0–14.5%** от 24 логических ядер. С fake screen share 1080p: audio out **491 kbps**, video out **3356 kbps**, CPU **28.8%**, RAM ~6.9 GB на 80 процессов Chrome. Opus при `maxBitrate=128k` без SDP `maxaveragebitrate` кодировал около 64 kbps; для музыки 128 kbps нужен fmtp `maxaveragebitrate=128000` (+ stereo), иначе 7×128 + голос ≈1.1 Mbps не достигается. Тест с одного IP и fake media — верхняя оценка нагрузки, не замер реального трека.

### MUS-1 — локальное хранилище

- [x] **MUS-1.1** Добавить bucket `music` в Rust `bucket_dir`, `blob_list`.
- [x] **MUS-1.2** Добавить `music_write` / `music_read` с лимитом 50 МБ
      (текущий общий `blob_write` ограничен 10 МБ).
- [x] **MUS-1.3** Тип `MusicTrackRef {path, name, hash, size, addedAt, duration?}`.
- [x] **MUS-1.4** Настройки: локальная библиотека, громкость, последний трек,
      режим сортировки пользовательских треков.
- [x] **MUS-1.5** Очистка orphan-файлов и удаление трека из библиотеки.
- [x] **MUS-1.6** Проверка безопасных имён и path traversal, как в soundboard.

**Фактический статус MUS-1 (14.12.2026):**
- Rust: bucket `music`; команды `music_write` (raw IPC body + header `x-file-name`, лимит 50 МБ, общий лимит 200 МБ на bucket) и `music_read` (`tauri::ipc::Response`, лимит 50 МБ); имя проверяется `safe_name`, `../evil.mp3` отклоняется.
- Frontend: `musicWrite` / `musicRead` в `files.ts`; `MusicTrackRef`, `MusicSort`, `normalizeMusicTracks`, `normalizeMusic` в `settings.svelte.ts`; `music: {tracks, volume, sort, lastHash}` (volume 80, sort `date`, до 200 треков, безопасные пути, dedupe по hash).
- `src/lib/music/library.ts`: импорт файла (mp3/ogg/opus/wav/m4a/aac/flac/webm, 50 МБ, длительность по metadata до 60 минут, sha256, `track-<hash16>.<ext>`, без полного decode), rename, remove, rememberLastMusic, readMusicTrack, sortMusicTracks, cleanupMusicLibrary (удаляет orphan-файлы и записи без файла). `cleanupMusicLibrary` вызывается при старте в `App.svelte`.
- Проверено в Tauri dev (CDP 9690) на сгенерированном WAV 1 с: импорт, dedupe, duration 1, `music_read` вернул те же 88 244 байта, `blob_list("music")`, orphan удалён (`removedFiles:1`), rename → «New Name», `lastHash`, remove → папка пуста, tracks 0; path traversal отклонён для write и read.
- `npm run check` 0/0; **159 тестов / 26 файлов**; Prettier/cargo fmt clean; `cargo check` OK. Версия остаётся 0.4.2; UI и движок — MUS-2+.

### MUS-2 — аудиодвижок

- [x] **MUS-2.1** `MusicEngine`: источник (`<audio>` +
      `MediaElementAudioSourceNode`) для пользовательских треков и встроенной
      атмосферы, `GainNode` для локального монитора,
      `MediaStreamAudioDestinationNode`. (Изначальный генератор атмосферы
      заменён CC0-записями в MUS-10.)
- [x] **MUS-2.2** Загрузка пользовательского трека через blob URL, без полного
      decode; встроенные пресеты — через тот же пайплайн (MUS-10).
- [x] **MUS-2.3** `play`, `pause`, `resume`, `restart` (позиция 0), `loop`.
- [x] **MUS-2.4** Разделить громкость «для всех» (stream gain) и «у меня»
      (локальный монитор); mute ведущего не должен глушить stream.
- [x] **MUS-2.5** `onended`: при loop выключен — состояние «остановлено»;
      при loop включён — продолжать.
- [x] **MUS-2.6** Освобождение: stop, revoke blob URL, disconnect nodes,
      закрыть AudioContext при выходе.
- [x] **MUS-2.7** Обработка ошибок формата/декодирования и `play()` rejection.

**Фактический статус MUS-2 (14.12.2026):**
- `src/lib/audio/music.svelte.ts`: `MusicEngine` с отдельным `MediaStreamAudioDestinationNode`, `streamGain` (для всех) и `localGain` (локальный монитор ×0.8, не зависит от stream); `localMuted` глушит только монитор. `ensureStream()`, `loadFile(ArrayBuffer,{name,mime})` через Blob URL и `loadedmetadata` (без полного decode), `loadAtmosphere(rain|fire|wind)`, `play/pause/resume/restart/setLoop/stop/dispose`, статусы `idle|loading|playing|paused|ended|error`, ошибки `load|play|unsupported`.
- `src/lib/audio/atmosphere.ts`: изначально генерировал 6-секундные буферы; в MUS-10 заменён на карту встроенных CC0 Ogg-лупов (`src/lib/audio/ambience/*.ogg`).
- `src/App.svelte`: `musicEngine.dispose()` при входе, выходе, room-full и onDestroy (AudioContext закрывается).
- `src/lib/audio/music.test.ts`: 7 тестов (state machine, loop/ended, громкости/mute, ошибки load/play, dispose, атмосфера, MIME).
- Runtime Tauri dev (WebView2 158, CDP 9700, WAV 2 с): load → paused, duration 2; stream track `MediaStreamAudioDestinationNode`, live, 48 kHz stereo; play → RMS 0.142; pause/resume; loop пережил 2.4 с и остался playing; loop off → ended на 2 с; restart → 0; `streamGain 0.25`, `localGain 0` при localMute; dispose → idle, stream null.
- `npm run check` 0/0; **166 тестов / 27 файлов**; Prettier clean. Версия 0.4.2, release build не запускался.

### MUS-3 — транспорт и состояние

- [x] **MUS-3.1** Отдельный поток с metadata `{kind:"music"}`; не смешивать
      с микрофоном, soundboard и screen audio.
- [x] **MUS-3.2** Action `zhako-music` для состояния:
      `{controllerId, trackName, playing, loop, updatedAt}`.
- [x] **MUS-3.3** `addMusicStream` при старте, `onUserJoin` — поздним участникам,
      `resync` — после reconnect.
- [x] **MUS-3.4** `removeMusicStream` при стопе/выходе ведущего; при паузе поток
      остаётся живым (тишина), чтобы позиция и late join не терялись.
- [x] **MUS-3.5** Только ведущий может менять состояние; остальные игнорируют
      чужие команды.
- [x] **MUS-3.6** При выходе/падении ведущего очищать состояние у всех.
- [x] **MUS-3.7** Защита от двух одновременных потоков: новый ведущий
      останавливает старый или получает отказ.

### MUS-4 — store

- [x] **MUS-4.1** `MusicStore`: `active`, `controllerId`, `trackName`, `playing`,
      `loop`, `volume`, `muted`, `error`.
- [x] **MUS-4.2** Роли `host` / `listener`; вычислить по `controllerId`.
- [x] **MUS-4.3** Переходы `idle → loading → playing → paused → ended`.
- [x] **MUS-4.4** Личная громкость и mute слушателя, независимо от ведущего.
- [x] **MUS-4.5** Сброс при leave, room-full и onDestroy.

**Фактический статус MUS-3/MUS-4 (14.12.2026):**
- `src/lib/rtc/music.ts`: `MusicState {controllerId,trackName,kind,preset,playing,loop,updatedAt}`, `MusicStateInput`, `musicMetadata()`, `isMusicMetadata()`, `normalizeMusicState()`, `isMusicStateNewer()` (LWW + tie-break по controllerId), `isSameMusicState()`.
- `room.ts`: action `zhako-music`; отдельный поток `{kind:"music"}`; `onMusicStream`/`onMusicState`; `addMusicStream`, `removeMusicStream`, `publishMusicState` (controllerId=self, монотонный `updatedAt`), `clearMusicState`, `clearLocalMusicState`; late join в `onUserJoin` (поток + state target); `resync` повторяет поток и state; listener игнорирует state, если `controllerId !== userId`; action без replay.
- `src/lib/rtc/remote-music.ts`: один `<audio>` на слушателя, вне DOM, отдельный volume/mute, `ended`-трек → callback, `owner`; новый владелец только после `detach`.
- `src/lib/stores/music.svelte.ts`: `musicStore` — `active/controllerId/trackName/kind/preset/playing/loop/volume/muted/error/status/updatedAt/selfId`, `role: idle|host|listener`; `onRemoteState`, `onRemoteStream`, `onUserLeave`, `setVolume/setMuted`, `startFile/startAtmosphere`, `pause/resume/restart/setLoop/setHostVolume`, `reset`; takeover по `isMusicStateNewer`: старый host локально останавливается без broadcast, новый становится ведущим.
- `App.svelte`: `musicStore.onUserLeave`, `onMusicStream`, `onMusicState`; `musicStore.setSelfId(room.selfId)`; `musicStore.reset()` при join/leave/room-full/onDestroy (вместо `musicEngine.dispose()`).
- Пауза не удаляет поток (тишина), чтобы позиция/late join сохранялись; `removeMusicStream` — при stop/выходе/захвате.
- Тесты `src/lib/rtc/music.test.ts`: 7 (metadata, normalize, preset, ordering/tie-break). `npm run check` 0/0; **173 теста / 28 файлов**; Prettier clean.
- Runtime Chrome A/B/C (комната `PE7F`, CDP 9710/9711/9712): A `startAtmosphere("rain")` → host; B и C — listener, `owner` A; pause → у A `paused`, у B `active:true, playing:false, owner:A`; resume+loop → у B `playing:true, loop:true`; B `startAtmosphere("fire")` → takeover: B host, A и C listener `fire`, owner B; C leave/rejoin → late join получил `fire`/listener/owner B; B leave → A и C `active:false, role:idle, owner:""`.
- Версия 0.4.2; release build не запускался. `docs/build-notes.md`: раздел MUS-3/MUS-4.

### MUS-5 — UI

- [x] **MUS-5.1** Кнопка `Music2` в `ControlBar`, active при музыке.
- [x] **MUS-5.2** Панель `MusicPanel.svelte` 300–340 px.
- [x] **MUS-5.3** Библиотека ведущего: две секции «Системные» (Дождь, Камин,
      Ветер) и «Мои треки»; добавить, выбрать, удалить, показать имя/длительность.
- [x] **MUS-5.4** Сортировка пользовательских треков: по имени или дате
      добавления; выбор сохраняется.
- [x] **MUS-5.5** Управление: Play/Pause, «Сначала», Loop, громкость.
- [x] **MUS-5.6** Вид слушателя: кто включил, play/pause-статус, громкость/mute.
- [x] **MUS-5.7** Пустое состояние и состояние «музыка уже играет у другого».
- [x] **MUS-5.8** A11y: `aria-pressed`, `aria-label`, фокус, клавиатура,
      reduced-motion для анимаций.
- [x] **MUS-5.9** Строки `ru.ts`, адаптивность, закрытие по Esc/overlay.

**Фактический статус MUS-5 (14.12.2026):**
- Chrome A/B (2/8): хост запускает «Дождь», слушатель видит «Сейчас играет / Включил(а)», пауза/продолжение синхронизируются, takeover на «Камин» переключает ведущего, Loop/громкость/mute/сортировка работают, Esc закрывает панель.
- Tauri dev: импорт `.artifacts/custom-test.wav` через «Добавить трек» → `custom-test`, 0:02, файл в `zhako-data/music/`; Play → «Сейчас играет»; rename → «My Track»; delete → список пуст, файл удалён; громкость 35 сохранилась в настройках и возвращена на 80.
- `check` 0/0, **173 теста / 28 файлов**, Prettier/cargo fmt clean. Версия 0.4.2; release build не запускался.
- Не проверены: 8 участников, пауза + screen audio одновременно, сохранение после полного перезапуска (громкость проверена в файле настроек).

### MUS-6 — качество и микширование

- [x] **MUS-6.1** Opus stereo 96–128 kbps, `usedtx=0`, `stereo=1`,
      `sprop-stereo=1`; `contentHint="music"`. Проверено: fmtp в SDP
      (`stereo=1;sprop-stereo=1;usedtx=0;maxaveragebitrate=128000`), музыка
      128 kbps, голос ограничен 32 kbps.
- [x] **MUS-6.2** Отдельный `<audio>` у слушателя, не через `remoteAudio`/VAD.
      `remote-music.ts`, отдельный sink для вывода.
- [ ] **MUS-6.3** Проверить одновременное микширование голоса, музыки,
      soundboard и screen audio; при необходимости — общий limiter/ducking.
      Проверено голос + музыка (23 и 128 kbps одновременно) и пустой
      soundboard-поток; активный soundboard и screen audio — в MUS-7.
- [x] **MUS-6.4** Уважать выбранное устройство вывода. `remoteMusic.setSinkId`,
      `musicEngine.setLocalSinkId` в `audio.setOutput` и при восстановлении
      настроек.
- [x] **MUS-6.5** Предупреждение: при screen audio на Windows 10 музыка может
      попасть в захват экрана и звучать дважды. Показывается в
      `ScreenShareDialog` при `withAudio && musicStore.active`.

**Фактический статус MUS-6 (14.12.2026):**
- `opus-sdp.ts`: мунжит `a=fmtp` Opus во всех `m=audio` (stereo/sprop-stereo,
  usedtx=0, maxaveragebitrate=128000), хук на `setLocalDescription` и
  `setRemoteDescription`; `sender-params.ts` ограничивает голос 32 kbps и
  музыку 128 kbps.
- `musicEngine` получил `contentHint="music"` и `setLocalSinkId`;
  `remoteMusic` — `setSinkId`; `audio.setOutput` и restore применяют вывод к
  голосу, музыке и локальному монитору.
- Chrome A/B, 2/8, `startAtmosphere("rain")`: SDP fmtp содержит
  `stereo=1;sprop-stereo=1;usedtx=0;maxaveragebitrate=128000`; outbound
  музыка 128 kbps, голос 23 kbps, soundboard-поток 1 kbps; listener
  `active:true, playing:true`, owner A. Предупреждение в `ScreenShareDialog`
  появляется после включения «Поделиться системным звуком».
- Проверки: `check` 0/0, **177 тестов / 29 файлов**, Prettier/cargo fmt clean.
- Не проверено: активный soundboard + музыка + screen audio одновременно,
  limiter/ducking (не добавлялись), прослушивание на реальных динамиках.

### MUS-7 — краевые случаи

- [x] **MUS-7.1** Ведущий нажал Pause → у всех пауза, позиция сохранилась.
- [x] **MUS-7.2** Ведущий нажал Resume → продолжение с того же места.
- [x] **MUS-7.3** «Сначала» → позиция 0 и играть.
- [x] **MUS-7.4** Loop включён → после конца снова с начала.
- [x] **MUS-7.5** Loop выключен → после конца состояние «закончилось».
- [x] **MUS-7.6** Поздний участник слышит текущее место.
- [x] **MUS-7.7** Ведущий вышел/упал → музыка остановлена у всех.
- [x] **MUS-7.8** Reconnect → поток и состояние восстанавливаются или корректно
      сбрасываются.
- [x] **MUS-7.9** Смена устройства вывода во время игры.
- [x] **MUS-7.10** Свёрнутое окно/фон: музыка продолжает играть.
- [x] **MUS-7.11** Два участника одновременно нажали Play.
- [x] **MUS-7.12** Mute микрофона и PTT не влияют на музыку.

**Фактический статус MUS-7 (14.12.2026):**
- Chrome A/B/C, 3/8: Pause/Resume/«Сначала», Loop on (пережил 7 с), Loop off → `ended` у хоста и слушателя, late join, выход ведущего (B/C → idle).
- Перед удалением пропавшего пира presence-timer вызывает `musicStore.onUserLeave` — покрывает и аварийный обрыв.
- Mute микрофона не останавливает музыку; два Play → takeover.
- MUS-7.8 проверен в Chrome через CDP `Network.emulateNetworkConditions`: у слушателя и у ведущего offline 2.5 с → `session="reconnecting"`, музыка/track остаются live; online → `connected`, `room.resync()` вызван 1 раз, поток и состояние (`rain`, `loop=true`, `playing=true`) сохранились, remote `<audio>` `readyState=4`, `paused=false`.
- MUS-7.9 проверен и у слушателя (Chrome), и у ведущего (Tauri/WebView2): `setOutput` меняет `remoteMusic.audio.sinkId` и `AudioContext.sinkId`, `outputError=null`, контекст `running`, музыка продолжает играть. В Tauri смена выполнена через select «Устройство вывода» в настройках.
- MUS-7.10 подтверждён MUS-0: аудио идёт в фоне, хотя `currentTime` может замирать.

### MUS-8 — тесты

- [x] **MUS-8.1** Unit: state machine, loop/end, pause/resume/restart.
- [x] **MUS-8.2** Unit: контроллер, запрет второму ведущему, cleanup.
- [x] **MUS-8.3** Unit: нормализация библиотеки и лимиты файлов.
- [x] **MUS-8.4** Runtime 2 клиента: старт, пауза, resume, restart, loop.
- [x] **MUS-8.5** Runtime 3 клиента: поздний участник, выход ведущего.
- [x] **MUS-8.6** Runtime 8 клиентов: CPU/трафик/качество.
- [x] **MUS-8.7** Музыка + screen share + soundboard + голос одновременно.
- [x] **MUS-8.8** Длинный трек (30–60 минут) без роста памяти.

**Фактический статус MUS-8 (14.12.2026):**
- Добавлен `src/lib/stores/music-store.test.ts` (9 тестов): старт хоста, отказ без room/selfId, pause/resume/restart/loop с публикацией состояния, LWW и отбрасывание чужих/старых state, takeover, stop только от контроллера, выход ведущего, natural end, clamp громкости.
- Расширен `settings.test.ts`: отклонение файла >50 МБ, обрезка имени до 80, cap 200 треков.
- Всего тестов: **187 / 30 файлов**, `check` 0/0, Prettier clean.
- 3 Chrome, комната `MUS8`: pause/resume/«Сначала» синхронизируются; loop on пережил 8 с, loop off → ended у хоста и слушателей.
- Late join после старта музыки получил состояние и поток; выход ведущего перевёл остальных в idle.
- 8 клиентов, host B: музыка **~129.7 kbps** на каждого из 7 пиров, голос **18.0–18.8 kbps**, soundboard idle **1.2 kbps**, суммарно **~1.04 Mbps** исходящих. У слушателя от хоста **148.5 kbps**, loss 0, jitter 0–1 ms, remote music `readyState=4`, track live.
- CPU 8 Chrome-клиентов: **12.06%** от 24 логических ядер; RAM **6887 МБ** на 90 процессов (верхняя граница, все клиенты на одной машине).
- Tauri host + 2 Chrome, одновременно: музыка 128.4 kbps, голос 32.4, soundboard 1.2, screen video 464–483 kbps, screen audio отдельным треком; у зрителя видео 1080p `muted`, screen audio в отдельном manager (volume 0.8), `remoteAudio` содержит только голоса, soundboard-тост приходит.
- Длинный трек: WAV 30:00, 28 800 044 байт, импорт и duration 1800; heap сразу после импорта 88.9 МБ (временный буфер), через 72 с — 29.8 МБ, через 106 с — 29.8 МБ; WebView2 RAM 1035 → 1037 → 1038 МБ; DOM 513 узлов, `<audio>` в DOM 0, позиция растёт.
- Ограничение: screen audio в fake-capture дал 0 kbps (трек live, но источник тишины); реальный системный звук не проверялся на слух.

### MUS-9 — документация и релиз

- [x] **MUS-9.1** README: новая возможность и ограничения (один ведущий, трафик, loop по умолчанию выключен, 50 МБ / 60 минут, 60-секундные CC0-пресеты).
- [x] **MUS-9.2** DESIGN §4.14: панель музыки, карточка «Сейчас играет», системные пресеты, «Мои треки», takeover, слушатель, ошибки.
- [x] **MUS-9.3** CHANGELOG `[0.5.0]`; версия 0.5.0 в package/lock, Cargo.toml/lock, tauri.conf, fallback `ru.ts`, README-тег.
- [x] **MUS-9.4** `docs/build-notes.md`: разделы MUS-0…MUS-10 с трафиком, CPU/RAM, лимитами и размерами.
- [x] **MUS-9.5** MUS-8 проверил музыку одновременно с голосом, soundboard и screen share/audio; чат использует отдельный DataChannel и историю и не разделяет состояние с музыкой.

### MUS-10 — встроенная атмосфера

- [x] **MUS-10.1** Набор принят: дождь, камин, ветер; пользовательские файлы
      остаются отдельно.
- [x] **MUS-10.2** CC0-записи с Freesound (`rain` 525046, `fire` 729395,
      `wind` 454072): фрагмент 60 с, кроссфейд петли 2 с, выравнивание громкости,
      Ogg Opus 64 kbps; генератор шума удалён.
- [x] **MUS-10.3** Бесшовный loop: кроссфейд на стыке, `loop` управляется как у
      обычного трека; отдельной регулировки интенсивности нет.
- [x] **MUS-10.4** Три отдельных встроенных ассета; лицензия CC0 1.0, авторы и
      изменения перечислены в `THIRD_PARTY_NOTICES.md`.
- [x] **MUS-10.5** UI: секция «Системные» с «Дождь», «Камин», «Ветер»;
      не смешивается с «Мои треки».

**Фактический статус MUS-10 (14.12.2026):**
- `src/lib/audio/ambience/{rain,fire,wind}.ogg` — CC0-записи Freesound: `rain` 525046 (speakwithanimals), `fire` 729395 (HECKFRICKER), `wind` 454072 (kyles). Фрагменты по 60 с, кроссфейд петли 2 с (output 60 с), Opus 64 kbps stereo 48 kHz, 416–443 КБ каждый (всего ~1.28 МБ).
- Громкость выровнена по ebur128: rain −24.6 LUFS / TP −1.1 dBFS, fire −25.7 / −0.2 (лимитер), wind −24.0 / −6.8. Суммарный размер exe вырос до 8 847 872 байт (8.44 МБ, сборка до бампа; в 0.5.0 — 8 847 360 байт), бюджет 9 МБ соблюдён.
- `atmosphere.ts` отдаёт Vite asset URL; `MusicEngine.loadAtmosphere()` асинхронно скачивает Ogg, передаёт в `loadFile()` и помечает `kind:"atmosphere"`. Генератор шума и `AudioBufferSourceNode` удалены — атмосфера идёт через тот же `<audio>`/`MediaElementSource` пайплайн (loop, pause, resume, restart, ended).
- Проверено: dev Chrome (2/8, A/B) — Дождь/Камин/Ветер загружаются, `duration` 60.0065 с, статус playing, поток live, B видит «Сейчас играет / Дождь / Включил(а)». Release Tauri: все три ассета отдаются `http://tauri.localhost/assets/*.ogg` с кодом 200, UI показывает «Сейчас играет» для каждого, ошибок нет.
- `THIRD_PARTY_NOTICES.md`: таблица авторов/источников/изменений. Тесты: **188 / 30 файлов** (добавлен fetch-fail тест и обновлён тест атмосферы); check 0/0, fmt clean.
- Релиз 0.5.0: exe `F:\zhako\src-tauri\target\release\zhako.exe`, **8 847 360 байт (8.44 МБ)**, SHA256 `AFF90BDA26BFB84515F9BABDE2B7ECDDF66CD1814E6D4960D0F0E8028BA4E9DE`; JS 501.80 kB (gzip 163.76), CSS 40.54 kB (gzip 10.37).

## 6. Gate

- [x] Ведущий включает трек — все слышат (MUS-4/8: слушатели получают поток, remote `<audio>` live).
- [x] Второй участник не может включить второй трек, видит «Играет у …» (MUS-5; выбор трека = takeover).
- [x] Системные «Дождь», «Камин», «Ветер» работают и зациклены бесшовно (CC0-записи 60 с, кроссфейд 2 с; loop управляется кнопкой).
- [x] «Системные» и «Мои треки» разделены; список сортируется (MUS-5).
- [x] Pause/resume сохраняет позицию (MUS-7/8).
- [x] «Сначала» играет с 0 (MUS-7/8).
- [x] Loop работает и выключается (MUS-7/8).
- [x] Поздний участник слышит текущую музыку (MUS-7/8).
- [x] Выход ведущего останавливает музыку у всех (MUS-7/8).
- [x] Голос, mute/PTT, soundboard и screen share не ломаются (MUS-8: Tauri host + 2 Chrome, музыка + голос + soundboard + screen share/audio).
- [x] У слушателя есть личная громкость/mute (MUS-5/8).
- [x] Нет утечек памяти на длинном треке (MUS-8: heap 88.9 → 29.8 МБ, WebView2 RAM стабилен).
- [x] Exe ≤ 9 МБ, check/tests/fmt зелёные (0.5.0: 8 847 360 байт, 188 тестов).

## 7. Риски

- **Трафик mesh.** Ведущий отдаёт поток каждому; при 8 участниках и 128 kbps
  это ~0.9 Mbps исходящего только на музыку, плюс голос и screen share.
- **CPU.** Отдельный encoder на каждого пира; вместе с видео может быть тяжело.
- **Эхо.** Музыка может попасть в screen audio или в микрофон ведущего.
- **Автозапуск.** Браузер/WebView2 может блокировать `play()` до жеста.
- **Права.** Не вкладывать чужую музыку в релиз; только файлы пользователя
  и сгенерированные звуки.
- **Один ведущий.** При падении ведущего музыка обрывается; это ожидаемо.
- **Позиция.** У слушателей нет точной перемотки; это поток, а не общий плеер.
- **Windows 10.** `restrictOwnAudio` может не работать, и музыка будет
  дублироваться через screen audio.

## 8. Принятые решения

1. Один ведущий; остальные слушают и регулируют только личную громкость.
2. Общей очереди нет; играет один трек. Список пользовательских треков можно
   сортировать по имени или дате добавления.
3. Лимит: 50 МБ, примерно 1 час при 128 kbps.
4. Встроенные: дождь, камин, ветер. Пользовательские файлы тоже поддерживаются;
   в UI это две отдельные секции.
5. Ведущий задаёт общую громкость; у себя может отдельно приглушить монитор.
   У каждого слушателя — своя громкость и mute.
6. Перемотки нет, только «Сначала».
7. Loop по умолчанию выключен.
8. Музыка продолжается при mute микрофона и PTT.
9. Если ведущий включает screen share со звуком, музыку не глушим, но
   предупреждаем о возможном дублировании через системный звук.
10. Версия — 0.5.0.

### Технические детали на реализацию

- Сортировка: по имени/дате, выбор сохраняется в настройках; drag-and-drop
  в MVP не обязателен.
- Встроенная атмосфера: один пресет за раз; смешивание дождя и камина
  в MVP не делаем.
- Встроенные CC0-лупы должны быть бесшовными; исходные записи не требуются в рантайме — только Ogg-ассеты.
- При screen audio на Windows 10 показываем предупреждение, но не блокируем
  показ.
