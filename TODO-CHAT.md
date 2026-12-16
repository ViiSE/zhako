# TODO — текстовый чат (ephemeral, без истории)

> Статус: базовый чат реализован 13.12.2026; затем добавлены локальная история (SQLite), вложения, эмодзи и ссылки. **17.12.2026 PIN (закреплённые сообщения, разделы 11 и 13) и SEARCH (поиск по чату, раздел 12) реализованы и проверены в Chrome и Tauri release.** Решения по вопросам приняты (раздел 14); открыт только замер SEARCH-5.2 на 10k/50 МБ.
> Основа: [`docs/path-a.md`](docs/path-a.md), [`DESIGN.md`](DESIGN.md). Транспорт — тот же P2P mesh, без нового сервера.

> Ниже разделы 1–10 — исторический план первой версии чата (ephemeral). Актуальная история хранится локально в `zhako-data/history.sqlite3`, загружается страницами по 200 в окно до 1000 сообщений; PIN и SEARCH опираются на это хранилище.

## 1. Цель и границы

Добавить в комнату простой текстовый чат:

- сообщения отправляются всем участникам комнаты;
- история не сохраняется: при выходе/перезапуске сообщения исчезают;
- поздние участники не получают старые сообщения;
- без файлов, картинок, реакций, редактирования и удаления;
- без отдельного бэкенда, аккаунтов и модерации;
- работает в Tauri и в веб-версии (Chrome), потому что это frontend + WebRTC DataChannel.

Не делаем сейчас:

- историю, offline-доставку, очередь при разрыве;
- шифрование поверх DTLS, MLS и т.п.;
- упоминания, ответы, треды, поиск;
- уведомления ОС и звук;
- мобильную вёрстку как отдельный сценарий.

## 2. UX

### Точка входа

- Кнопка `MessageCircle` в top bar комнаты (рядом со stats/settings).
- Бейдж непрочитанных: число или точка.
- Панель чата — справа, ширина ~300 px; на узком окне — overlay поверх сетки.
- Закрытие: X, Esc, повторный клик по кнопке.

### Панель

- Заголовок «Чат» + подпись «Только текущая сессия».
- Список сообщений: свои справа, чужие слева; имя/аватар, время `HH:MM`.
- Пустое состояние: «Сообщений пока нет. Напишите первым.»
- Поле ввода: одна строка/textarea, Enter — отправить, Shift+Enter — перенос.
- Кнопка отправки, disabled при пустом/слишком длинном тексте или rate limit.
- Автоскролл вниз, только если пользователь уже внизу; иначе показать «новые сообщения».
- `aria-live="polite"` для входящих, когда панель открыта; без спама при закрытой панели — только unread.

### Визуал

- Только токены `DESIGN.md`: surface-1/2/3, hairline, ink, primary.
- Без градиентов, теней, glass. Радиусы 8/12.
- Свои сообщения — surface-3 с primary-полосой или primary/10; чужие — surface-2.
- Длинные слова/ссылки переносятся, без автолинков и HTML.

## 3. Транспорт

Trystero уже держит DataChannel на каждого пира. Использовать action:

```ts
// точную форму API сверить с типами trystero 0.27
const [sendChat, receiveChat] = room.makeAction<ChatWire>("zhako-chat");
```

- `ChatWire = { id: string; at: number; text: string }`.
- Отправка: `sendChat(wire)` — всем текущим пирам.
- Приём: `receiveChat((wire, peerId) => ...)`.
- Отправитель определяется по `peerId`/`userId` из callback, не по полю в сообщении.
- Если DataChannel ещё не открыт, сообщение не ставим в очередь: показываем «сообщение не отправлено» (MVP).
- Никаких новых relay/серверов.

Проверить в `node_modules/trystero`:

- форма `makeAction` (массив `[send, receive, onProgress]` или объект);
- reliable/ordered у action;
- лимит размера сообщения;
- поведение при late join (истории нет by design).

## 4. Модель и состояние

```ts
type ChatMessage = {
  id: string;
  at: number;
  text: string;
  userId: string;
  self: boolean;
};
```

`ChatStore` (runes):

- `messages: ChatMessage[]` — максимум 200 в памяти;
- `unread: number`;
- `open: boolean`;
- `send(text)` / `receive(wire, userId)`;
- `markRead()` / `clear()` / `reset()` при выходе из комнаты;
- `canSend`, `rateLimited`.

Правила:

- trim; пустое не отправлять;
- максимум **1000 символов**;
- убрать `\0` и управляющие символы, кроме `\n`/`\t`;
- rate limit: не более 5 сообщений за 3 секунды;
- ID — `crypto.randomUUID()`;
- время — `Date.now()`;
- не логировать текст сообщений;
- сообщения не сохранять в localStorage/JSON.

## 5. Файлы (предполагаемые)

Новые:

- `src/lib/rtc/chat.ts` — типы, валидация, `ChatWire`, `chatText`/`normalizeChatText`.
- `src/lib/stores/chat.svelte.ts` — `ChatStore`, singleton `chat`.
- `src/lib/components/ChatPanel.svelte` — панель.
- `src/lib/components/ChatMessage.svelte` — сообщение (или внутри панели).
- `src/lib/rtc/chat.test.ts` — unit-тесты.

Изменяемые:

- `src/lib/rtc/room.ts` — action `zhako-chat`, `sendChat`, callback `onChat`.
- `src/App.svelte` — связать callback с `chat.receive`, очистка при leave.
- `src/lib/components/RoomScreen.svelte` — кнопка, unread, панель.
- `src/lib/i18n/ru.ts` — строки чата.
- `DESIGN.md` — компонент сообщения/панели, если нужно.
- `README.md`, `docs/build-notes.md` — фича и ограничения.

## 6. Задачи

### CH-0 — API и решение

- [x] **CH-0.1** `makeAction<ChatWire>("zhako-chat")` возвращает объект с `send`/`onMessage`; используется reliable/ordered DataChannel Trystero. Отправка при закрытом канале не ставится в очередь.
- [x] **CH-0.2** Сообщения только текущим пирам, без очереди и истории; лимит 200 в памяти.
- [x] **CH-0.3** Отдельный namespace `zhako-chat`; presence/mute (`zhako-presence`) не затронуты, проверено двумя Chrome-пирами.

### CH-1 — Модель и валидация

- [x] **CH-1.1** `ChatWire`/`ChatMessage`, `normalizeChatText`: trim, 1000 code point, control chars, LF-нормализация.
- [x] **CH-1.2** `ChatStore`: send/receive/unread/open/clear/reset, лимит 200, дедупликация по `id`.
- [x] **CH-1.3** Rate limit 5/3 с, `canSend`, таймер снятия блокировки.
- [x] **CH-1.4** Unit-тесты: пустое, граница 1000 (emoji), control chars, unread, self, reset, rate limit, дубликаты.

### CH-2 — Транспорт

- [x] **CH-2.1** В `ZhakoRoom` action `zhako-chat`, `sendChat(wire)` и callback `onChat`.
- [x] **CH-2.2** В `App.svelte` сообщения принимаются с `userId` из Trystero и пишутся в `chat`.
- [x] **CH-2.3** При leave/room-full/ошибке входа `chat.reset()`.
- [x] **CH-2.4** Ошибка отправки показывается inline в панели, без очереди; оптимистичное сообщение удаляется.

### CH-3 — UI

- [x] **CH-3.1** Кнопка чата + unread badge в `RoomScreen`; число входит в aria-label.
- [x] **CH-3.2** `ChatPanel`: список, empty state, textarea, send, Enter/Shift+Enter.
- [x] **CH-3.3** Свои/чужие, имя/аватар, время `HH:MM`, `pre-wrap` + перенос длинных строк.
- [x] **CH-3.4** Автоскролл только если внизу; кнопка «Новые сообщения» при скролле вверх.
- [x] **CH-3.5** Панель 300 px / overlay, Esc, автофокус поля, `aria-live` и unread-анонс.
- [x] **CH-3.6** При открытой панели сетка переключается на 1–2 колонки; проверено на 720×560 с 2 пирами, скриншот `.artifacts/chat-tauri.png`.

### CH-4 — Проверки

- [x] **CH-4.1** Два Chrome-пира: сообщения в обе стороны, имена/инициалы/цвета совпадают.
- [x] **CH-4.2** Tauri release ↔ Chrome: «Привет из Tauri» дошло до Chrome, unread badge появился у закрытой панели.
- [x] **CH-4.3** Поздний третий участник видит пустую панель, история не пересылается.
- [x] **CH-4.4** Выход и повторный вход в ту же комнату: история и unread очищены.
- [x] **CH-4.5** Unit-тесты + runtime: пустое, 1000 emoji, control chars, многострочное, `<b>bold</b>` остаётся текстом.
- [x] **CH-4.6** 5 сообщений проходят, шестое блокируется с предупреждением; inline-ошибка отправки без очереди.
- [x] **CH-4.7** `npm run check` 0/0, `npm test` 84/84, `fmt:check` clean; release build 0.2.0, exe 5 556 224 байт.

### CH-5 — Документация

- [x] **CH-5.1** README: чат ephemeral, без истории и файлов; ограничение описано.
- [ ] **CH-5.2** `docs/build-notes.md`: проверки, размер, known issues — заполняется после финальной сборки.
- [x] **CH-5.3** `DESIGN.md`: добавлен раздел 4.8 Chat panel.
- [x] **CH-5.4** `TODO-CHAT.md`: отмечает фактические результаты.

## 7. Gate

- [x] Два пира обмениваются текстом в обе стороны (Chrome ↔ Chrome, Tauri ↔ Chrome).
- [x] Поздний участник не получает историю (ожидаемо): панель пуста.
- [x] Выход/перезапуск очищает сообщения.
- [x] Нет HTML/скриптов, нет автолинков, длина/rate limit соблюдаются.
- [x] Чат не ломает сетку, mute/PTT/NS/SAS/статистику (проверено на 720×560 с 2 пирами; сетка 1–2 колонки).
- [x] Размер exe остаётся ≤ 9 MB: 5 556 224 байт (+3 584 к 0.1.2), новых зависимостей нет.

## 8. Риски

1. **Нет доставки при разрыве.** Сообщение, отправленное в момент закрытого DataChannel, теряется. Для MVP показываем ошибку, не очередь.
2. **Нет истории.** Пользователи могут ожидать, что поздний участник увидит переписку; в UI пишем «Только текущая сессия».
3. **Спам/флуд.** Rate limit и max length; без модерации.
4. **XSS.** Только текст, Svelte escaping, никакого `{@html}`.
5. **Privacy.** Текст виден всем пирам комнаты; DTLS защищает от релеев, но не от участников. Не логировать.
6. **API Trystero.** Форма `makeAction`/поведение DataChannel может отличаться; проверить до UI.
7. **Layout 720×560.** Панель не должна перекрывать критичные кнопки; overlay + закрытие.
8. **Масштаб.** 8 пиров — 7 копий каждого сообщения; для текста незначительно.

## 9. Открытые вопросы

- Нужен ли счётчик непрочитанных, или достаточно точки?
- Одна строка или textarea с Shift+Enter?
- Нужен ли звук/тост при новом сообщении при закрытой панели?
- Сохранять ли последние N сообщений в памяти при сворачивании панели? (Да, в памяти сессии.)
- Нужен ли ник в сообщении, если он уже в плитке? (Да, для читаемости.)

## 10. Текущая точка (первая версия)

Реализовано 13.12.2026. Остались финальный прогон проверок/сборки и запись размера в `docs/build-notes.md`.

---

## 11. Feature — закреплённые сообщения (PIN)

**Идея:** в контексте комнаты пользователь закрепляет нужные сообщения, чтобы не искать их в истории. У каждого участника свой локальный набор закреплённых; другие пользователи его не видят, по сети ничего не рассылается.

### Границы и решения

- Закреплённые принадлежат **локальной установке/профилю** и комнате (`roomId`), а не нику: смена имени не сбрасывает закреплённые. В комнате с другим `roomId` — другой набор.
- Хранятся локально в `zhako-data/history.sqlite3` (таблица `pins`), в браузерной версии — fallback в `localStorage` (как история).
- Закрепление переживает перезапуск, выход/повторный вход, догрузку старых страниц и trim истории за счёт **снимка сообщения**, а не только ссылки на `messages.id`.
- Одна кнопка-иконка `Pin` в шапке панели чата открывает список закреплённых; у каждого элемента есть «Перейти» и «Открепить». Переход — через общий механизм JUMP (раздел 13): открыть чат при необходимости, догрузить контекст, прокрутить к сообщению и подсветить его.
- Закреплять можно и сообщение без текста (например, только изображение): в списке показывается заглушка «Изображение»/имя файла, «Перейти» ведёт к самому сообщению.
- Лимит: **100 закреплённых на комнату**; порядок — недавно закреплённые сверху (решение 17.12.2026).
- Новых сетевых action/зависимостей нет; всё локально. Отдельного звука/тоста на закрепление не требуется (можно короткий тост/aria-live, без звука).

### Модель

```ts
type PinnedMessage = {
  messageId: string;
  at: number;                 // время сообщения
  pinnedAt: number;           // время закрепления (для сортировки)
  userId: string;
  authorName: string;         // имя на момент закрепления
  text: string;               // снимок текста (≤1000 code points)
  attachmentName?: string;    // если было вложение без текста/с текстом
  attachmentMime?: string;
};
```

Таблица SQLite (миграция `user_version` 1 → 2):

```sql
CREATE TABLE pins (
  room_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  pinned_at INTEGER NOT NULL,
  at INTEGER NOT NULL,
  user_id TEXT NOT NULL,
  author_name TEXT NOT NULL,
  text TEXT NOT NULL,
  attachment_name TEXT,
  attachment_mime TEXT,
  PRIMARY KEY (room_id, message_id)
);
CREATE INDEX pins_room_pinned_at ON pins(room_id, pinned_at DESC);
```

### Решение PIN-0.1 (17.12.2026)

**Фактическая схема сейчас (`src-tauri/src/history_db.rs`):**
- `messages(id TEXT PRIMARY KEY, room_id TEXT NOT NULL, at INTEGER NOT NULL, body TEXT NOT NULL, attachment_path TEXT)`; индексы `idx_messages_room_at(room_id, at)` и `idx_messages_at(at)`; `meta(key, value)`; `PRAGMA user_version = 1`.
- `open()` при каждом открытии ставит `busy_timeout=5s`, `journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`, затем вызывает `init_schema(&Connection)`.
- **Важно:** текущий `init_schema` выполняет `CREATE TABLE IF NOT EXISTS ...` и затем безусловно пишет `PRAGMA user_version = 1`. Для v2 это надо заменить на версионный мигратор, иначе он будет откатывать версию уже обновлённой БД.
- `history_db_clear`/`trim` удаляют только строки `messages`; `pins` не должны иметь FK на `messages`, чтобы снимки переживали очистку. `cleanup_attachments` смотрит только на `messages.attachment_path` и не затрагивается.
- Страницы сейчас читаются `ORDER BY at DESC LIMIT`, без tie-break по `id`; для JUMP-контекста и стабильной пагинации стоит использовать `(at, id)` (учесть в JUMP-2).

**Как делать общую миграцию v2 (PIN + SEARCH):**
1. В `open()` после pragmas вызывать `migrate(&mut connection)` вместо `init_schema`; `open()` возвращает `Connection`, соединение делаем `mut`.
2. Читать `PRAGMA user_version`; ветки:
   - `0` (новая БД) — создать итоговую схему v2 целиком (`messages` сразу с `search_text`, индексы, `meta`, `pins`, `pins_room_pinned_at`) и выставить `user_version = 2`; через v1 не ходить.
   - `1` — `BEGIN IMMEDIATE` (rusqlite `TransactionBehavior::Immediate`), внутри транзакции перечитать версию, затем одной транзакцией: `ALTER TABLE messages ADD COLUMN search_text TEXT NOT NULL DEFAULT ''`, `CREATE TABLE IF NOT EXISTS pins (...)`, `CREATE INDEX IF NOT EXISTS pins_room_pinned_at ...`, backfill `search_text`, `PRAGMA user_version = 2`, commit. При ошибке — rollback, БД остаётся v1; повторный запуск безопасен.
   - `2` — no-op (обязательно не сбрасывать версию и не выполнять DDL; при желании проверить наличие объектов).
   - `> 2` — вернуть ошибку «БД новее приложения», не изменять файл.
3. Для устойчивости к частично созданной/старой схеме внутри миграции использовать `CREATE TABLE/INDEX IF NOT EXISTS` и проверять колонку через `PRAGMA table_info(messages)` перед `ALTER TABLE`; backfill идемпотентен (повторный `UPDATE ... SET search_text = ?` по всем строкам безопасен).
4. Конкурентные открытия: каждый Tauri-command открывает своё соединение, поэтому v1→v2 идёт через `BEGIN IMMEDIATE` и повторное чтение `user_version` под write-lock; `busy_timeout=5s` ждёт соседний процесс/поток, после захвата второй мигрант видит v2 и выходит.
5. Backfill `search_text` (для SEARCH) — в Rust: `serde_json::from_str::<Value>(body)`, взять `text` (string), `name` (string), `attachment.name` (string), склеить через `\n`, нормализовать `NFC + to_lowercase()` и записать в `search_text`. Нужна зависимость `unicode-normalization` (в Rust std нет NFC); для этого добавить точную версию в `src-tauri/Cargo.toml` при SEARCH-1.1. Битый JSON/нестроковые поля → `search_text = ''`, строку не удалять.
6. `history_db_usage`: `dbBytes` включает размер БД с `pins` автоматически; `textBytes`/`messageCount`/лимиты истории по-прежнему считаются только по `messages`. Лимит 100 pin-записей на комнату проверяется в `history_db_pin`.
7. **Тесты миграции:** собрать в памяти БД v1 вручную (без `init_schema` v2), вставить сообщения с JSON `body`, вызвать `migrate`, проверить `user_version=2`, колонку `search_text`, таблицу `pins`, backfill (текст/имя/вложение/кириллица/битый JSON); повторный `migrate` — no-op; новая БД сразу v2; `user_version=3` → ошибка без изменений; ошибка внутри транзакции откатывает всё.

### Задачи

- [x] **PIN-0.1** Сверена текущая схема `history_db.rs` и принято решение по общей миграции v2 (см. «Решение PIN-0.1» выше).
- [x] **PIN-0.2** Решено (17.12.2026): закреплённые остаются как снимки и **не удаляются** при trim/retention/«Очистить комнату»/«Очистить всё»; если сообщение исчезло из истории, текст виден в списке, а «Перейти» показывает «Сообщение больше не в истории» (см. раздел 14).
- [x] **PIN-1.1** Rust: миграция v2 (`migrate`, общая с SEARCH-1.1) — таблица `pins`, индекс `pins_room_pinned_at`, `search_text` в `messages` + backfill; проверка `PinnedMessage` (id ≤128, user_id ≤128, автор ≤64, текст ≤1000 code points, вложение ≤255, mime ≤100, пустой снимок запрещён), лимит 100 закреплённых на комнату через `ensure_pin_limit` (проверяется в `history_db_pin` на PIN-1.2). `unicode-normalization` 0.1.26; `history_db_append`/JSONL-импорт заполняют `search_text`. `cargo test --lib`: 11 passed.
- [x] **PIN-1.2** Rust-команды `history_db_pin(room, pin)`, `history_db_unpin(room, message_id) -> u64`, `history_db_pins(room) -> Vec<PinnedMessage>`, `history_db_pin_count(room) -> i64` добавлены и зарегистрированы в `lib.rs`. `history_db_pin`: `validate_room` + `validate_pin_snapshot`, `BEGIN IMMEDIATE`, проверка существования пары `(room_id, message_id)` (повторный pin — no-op, снимок не перезаписывается), `ensure_pin_limit` только для новой записи, `INSERT`, commit. `unpin` возвращает число удалённых строк (0 если не было), валидирует `message_id`; `pins` сортирует `pinned_at DESC, message_id ASC`, camelCase JSON. `cargo test --lib`: **15 passed** (добавлены roundtrip/порядок/идемпотентность/unpin, изоляция комнат и сохранение pin после удаления messages, лимит 100 только для новых pin, валидация до вставки).
- [x] **PIN-1.3** TS-обёртки `historyDbPin`, `historyDbUnpin`, `historyDbPins`, `historyDbPinCount` и тип `HistoryPin` добавлены в `src/lib/storage/files.ts`; в `src/lib/chat/pins.ts` — `PinnedMessage = HistoryPin`, `normalizePinnedMessage`/`normalizePinnedMessages`, `sortPinnedMessages`, `PinError` (`invalid`/`limit`/`storage`) и константы лимитов. Валидация зеркалит Rust: id/userId ≤128 байт, автор ≤64 code points, текст ≤1000 code points и ≤1 МиБ, вложение ≤255, mime ≤100, trim автора/вложения/mime, пустой снимок запрещён; лимит `PINS_MAX_PER_ROOM = 100`.
- [x] **PIN-1.4** Browser fallback в `pins.ts`: `localStorage`-ключ `zhako-pins-v1:<roomId>`, `loadPinnedMessages`, `pinMessage` (идемпотентно, повторный pin возвращает существующий снимок, лимит 100 только для нового id), `unpinMessage` (возвращает число удалённых), `pinCount`. Нормализация/дедупликация/сортировка/кэп при чтении, битый JSON → `[]`, ошибки `localStorage.setItem` → `PinError("storage")`, комнаты изолированы. Tauri-путь использует команды PIN-1.2 и маппит `limit reached` → `PinError("limit")`.
- [x] **PIN-1.5** Rust-тесты в `history_db.rs` (**16 passed**): миграция v1→v2 с backfill, идемпотентность, v3 reject, валидация снимка, лимит по комнатам, roundtrip/порядок/idempotent pin/unpin, изоляция комнат и сохранение pin после удаления messages, спецсимволы/кириллица/эмодзи и `message_id` `../weird:"id\{}[]` не ломает JSON. TS-тесты `src/lib/chat/pins.test.ts` (10 тестов; всего **201 тест / 31 файл**): нормализация/лимиты, сортировка/дедуп/кэп, browser fallback, лимит только для новых, битый JSON, ошибки storage.
- [x] **PIN-2.1** `ChatStore`: поля `pins`, `pinsOpen`, `pinsLoading`, `pinError`, `isPinned(id)`, `loadPins()`, `pinMessage(message)`, `unpinMessage(id)`, `togglePin(message)`, `clearPinError()`; `setHistoryContext` сбрасывает и запускает `loadPins()` до проверки `history.enabled`; `reset()` и `closePanel()` очищают in-memory состояние; загрузка проверяет актуальность `historyRoomId`.
- [x] **PIN-2.2** Снимок из `ChatMessage` (`pinSnapshot`): `id`, `at`, `pinnedAt`, `userId`, имя через `messageAuthorName` (`message.name` / self `displayName` / peer / fallback «Гость XXXX»), `text`, `attachment.name`/`mime`; работает для своих/чужих и исторических сообщений.
- [x] **PIN-2.3** `loadPins`/`pinMessage` работают при `history.enabled=false` (снимок идёт в `pins`/localStorage, не в `messages`); звук/PTT не задействованы. Проверено unit-тестом.
- [x] **PIN-2.4** `room.ts` не изменялся: pin/unpin только локальные, сетевых action/presence нет.
- [x] **PIN-3.1** В `ChatPanel` у ряда сообщения добавлен `data-message-id={message.id}`; JUMP ищет DOM-узел перебором `dataset.messageId` (без `CSS.escape`), подсветка — `ring-1 ring-z-primary/50 + bg-z-primary/10`.
- [x] **PIN-4.1** Кнопка `Pin`/`PinOff` в строке имени/времени каждого сообщения (рядом с копированием): hover/focus, на touch видна всегда, `aria-label`/`aria-pressed`; у закреплённого всегда `primary`-маркер. Реализовано 17.12.2026.
- [x] **PIN-4.2** Кнопка `Pin` в шапке `ChatPanel` с badge-счётчиком, `aria-label` «Закреплённые сообщения: N», `aria-expanded`, `aria-controls`; popover закрывается по Esc, клику вне, повторному клику и при закрытии чата (сброс `pinsOpen` в store). Проверено в Chrome.
- [x] **PIN-4.3** Popover 300px `left-2 right-2 top-[60px] sm:left-3 sm:w-[300px]`, `max-h min(60vh,380px)`, `surface-3` + `hairline-strong`; автор/время/превью `line-clamp-3`/«Изображение · имя», «Перейти» и «Открепить», пустое состояние, loading, `role="alert"`. Проверено 984×609 и 720×560 (rect 413..713, низ 272.8); скриншот `.artifacts/pin4-compact.png`.
- [x] **PIN-4.4** «Перейти» вызывает `chat.jumpToMessage`, при успехе закрывает popover и подсвечивает строку (2 с); при отсутствии сообщения popover остаётся открыт и показывает «Сообщение больше не в истории.» (`role="alert"`). Проверено после очистки истории и перезагрузки A: pin сохранился, alert появился (`.artifacts/pin4-missing.png`).
- [x] **PIN-4.5** Строки в `ru.ts` (pin/unpin/pinned/empty/goTo/attachment/loading), только токены `DESIGN.md`; `DESIGN.md` §4.8 дополнен закреплёнными и переходом; новых анимаций нет.
- [x] **PIN-5.1** Unit-тесты: `src/lib/chat/pins.test.ts` (10) и `src/lib/stores/chat-pins.test.ts` (4) + `chat-jump.test.ts` (5) покрывают закрепление/открепление, дедупликацию, лимит, снимок без текста/с вложением, порядок, изоляцию комнат, битый snapshot, fallback localStorage, выключенную историю и JUMP.
- [x] **PIN-5.2** Runtime (Chrome A/B + Tauri release, комната `CCGD-KFQP-T6YM-R4PH-2CGG`, 17.12.2026): A (Tauri) закрепил сообщение — B (Chrome) видит 0 и popover не открывается; после перезапуска A в списке 2 пина из SQLite (живой + `seed-0` из истории); «Перейти» к `seed-0` (вне последних 200): загружено окно 101 сообщение, строка подсвечена, есть «К последним сообщениям»; возврат — последние 200 (seed-249 есть, seed-0 нет), счётчик 2; после `history_db_clear` пин остался, «Перейти» → alert «Сообщение больше не в истории.», popover открыт. Screen share B→A во время теста работает (`Экран ·`, видео 1920×1080), голос/2-8 не сломаны. Скриншоты `.artifacts/pin52-tauri-jump.png`, `pin52-tauri-pins.png`, `pin52-tauri-missing.png`. Release exe 9 085 952 байт, SHA256 `993552F3…DDC56356`.
- [x] **PIN-6.1** `README.md` (bullet закреплённых), `CHANGELOG.md` (раздел Unreleased: pinned messages + history schema v2), `docs/build-notes.md` (PIN-5.2/PIN-6.1), `TODO-CHAT.md` обновлены; фактический статус PIN закрыт.

### Gate PIN

- [x] Каждый участник видит только свои закреплённые; по сети pin не уходит (B label 0, popover 0; `room.ts` без pin-action).
- [x] Закреплённые переживают перезапуск/повторный вход и не зависят от смены ника (A после restart: 2 pin из SQLite; `chat-pins.test.ts`).
- [x] Список открывается по иконке Pin; «Перейти» прокручивает к сообщению и подсвечивает его, включая сообщение вне загруженного окна (JUMP runtime: seed-0, 101 сообщение, highlight, «К последним сообщениям»).
- [x] «Открепить» и лимит работают; пустое/отсутствующее сообщение обработано (runtime missing alert; unit-тесты лимита 100 и idempotency).
- [x] UI не ломает чат-панель, сетку, чат, звук, screen share; `check`/tests/fmt зелёные; exe ≤9 МБ (9 085 952 байт; CI-лимит PowerShell `9MB` = 9 437 184 байт — проходит).

---

## 12. Feature — поиск по чату (SEARCH)

**Идея:** поиск сообщений по тексту, имени автора и названию вложения в текущей комнате. По умолчанию — по всей локальной истории комнаты (SQLite), а не только по 200–1000 загруженным в DOM сообщениям.

### Границы и решения

- Область (решение 17.12.2026): **текст сообщения**, **имя автора** и **название вложения**; содержимое изображений (OCR/визуальный поиск) не индексируется. Поиск локальный, результаты не отправляются пирам. Имя автора берётся из записи сообщения (`name` в истории/`body`), а для текущей сессии — через `messageName`-логику; переименование задним числом старые записи не меняет.
- Если `history.enabled=false` или история недоступна (браузерный localStorage без истории) — искать только по сообщениям текущей сессии в памяти (по тем же трём полям); показать подсказку «История выключена — поиск по текущей сессии».
- История хранит `messages.body` как JSON (`{id, at, text, userId, name, attachment?}`) — отдельной колонки текста сейчас нет. Для поиска нужна денормализация `search_text` (объединённые нормализованные `text`, `name`, `attachment.name`) + миграция v2 и backfill существующих строк.
- Поиск: Unicode case-insensitive подстрока. В Rust хранить `to_lowercase()` (и `NFC`-нормализацию) в `search_text`; запрос нормализовать так же и искать `instr(search_text, ?) > 0` — это работает для кириллицы, в отличие от SQLite `LIKE`/`lower()` (ASCII-only). Для MVP полнотекстовый FTS5 не обязателен; при >10k сообщений/50 МБ замерить и при необходимости перейти на FTS5 trigram/индекс.
- Запрос: trim, **минимум 2 code points, максимум 200 code points** (решение 17.12.2026); дебаунс 200–250 мс; отмена/`token` для устаревших запросов; лимит 50 результатов на страницу, «Показать ещё» через offset.
- Результат: `id`, `at`, `userId`, `name`, `text`, `attachment`; сниппет вокруг первого совпадения (±40–60 code points) с подсветкой найденной подстроки через сегменты (`<mark>`/токены), без `{@html}`. Если совпадение только в имени автора или названии вложения — подсвечивать это поле, а рядом показывать превью текста/вложения.
- UI (решение 17.12.2026): иконка `Search` в шапке `ChatPanel` открывает строку поиска; при вводе лента сообщений заменяется списком результатов; клик по результату закрывает поиск и вызывает JUMP — прокрутка к сообщению и подсветка.
- Клик по результату → закрыть поиск/строку поиска и вызвать JUMP: открыть чат (если закрыт), загрузить контекст при необходимости, прокрутить и подсветить сообщение.

### Схема и backend

- Миграция `user_version` 1 → 2 (общая с PIN-1.1): `ALTER TABLE messages ADD COLUMN search_text TEXT NOT NULL DEFAULT ''`; backfill: для каждой строки распарсить `body` JSON, собрать `text`, `name`, `attachment.name` через разделитель (`\n`), нормализовать `NFC` + `to_lowercase()`, записать в `search_text`; новые `history_db_append` заполняют колонку из `body` тем же способом. Разделитель не даёт запросу склеиваться из конца одного поля и начала другого.
- `history_db_search(room, query, limit, offset) -> Vec<HistoryRow + attachment_path>`: `WHERE room_id=? AND instr(search_text, ?) > 0 ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`; `instr` не требует escaping `%`/`_`, но нормализация запроса обязательна. Возвращать `limit + 1`, чтобы понять `hasMore`, либо отдельный count (осторожно с двойным сканом).
- `history_db_append` меняет внутреннюю логику: парсит `body` (serde_json уже есть), извлекает `text`/`name`/`attachment.name` и пишет `search_text`; ошибки парсинга не должны ломать append (пустой `search_text` + лог).
- Browser fallback: фильтрация массива истории из localStorage по объединению `text`, `name`, `attachment.name` в lower-case; лимит результатов тот же.
- Тесты миграции: старая БД v1 с сообщениями → после открытия `search_text` заполнен, поиск находит старые сообщения по тексту, имени автора и имени вложения; повторная миграция безопасна.

### UI

- Иконка `Search` в шапке `ChatPanel` (рядом с Pin); клик открывает строку поиска/режим поиска. Поле с placeholder «Поиск по сообщениям», кнопка очистки `X`, Esc закрывает поиск и возвращает ленту.
- При непустом запросе лента сообщений заменяется списком результатов; показывать количество/«Ничего не найдено», спиннер при загрузке, ошибку при сбое БД; при пустом запросе — обычная лента.
- Каждый результат: автор (имя/инициалы/цвет как в чате), время `HH:MM` или дата для старых, сниппет с подсветкой, кнопка/клик «Перейти»; если совпадение в имени автора — подсвечивается имя; если в названии вложения — подсвечивается название вложения (например, рядом с иконкой изображения) и показывается превью сообщения. Клик по результату закрывает поиск и переходит к сообщению.
- Доступность: `role="search"`/`aria-label`, `aria-live` для количества/пустого состояния, фокус в поле при открытии, Tab/Enter/Esc; не перехватывать глобальный PTT и не менять `chat.open` без необходимости.
- UI не должен ломать изменяемую ширину панели (280–640) и компактный режим 720×560; список результатов скроллится, как лента.

### Задачи

- [x] **SEARCH-0.1** Решено (17.12.2026): искать по всей локальной истории комнаты по тексту, имени автора и названию вложения; при `history.enabled=false` — только по сообщениям текущей сессии в памяти; минимум 2 / максимум 200 code points; UI — строка поиска в шапке чата, результаты заменяют ленту (см. раздел 14).
- [x] **SEARCH-1.1** Миграция SQLite v2 (реализовано вместе с PIN-1.1): `migrate` v0/v1 → v2, колонка `search_text` + backfill из `body` (`text` + `name` + `attachment.name` через `\n`, NFC + lower-case, битый JSON → пустая строка), `CREATE ... IF NOT EXISTS`, `PRAGMA table_info` для частичных схем, `BEGIN IMMEDIATE` с повторной проверкой версии, v>2 → ошибка; тесты на v1→v2, идемпотентность, v2 no-op, v3 reject.
- [x] **SEARCH-1.2** `history_db_append` и `history_db_migrate` (JSONL) заполняют `search_text` из `text` + `name` + `attachment.name` (объединение через `\n`, Unicode lower-case + NFC); формат `body` не изменён.
- [x] **SEARCH-1.3** Rust-команда `history_db_search(app, room, query, limit, offset)` (`HistorySearch {records, hasMore}`) с `normalize_search_query` (trim, 2..200 code points, без control), `instr(search_text, ?)`, `ORDER BY at DESC, id DESC`, `LIMIT limit+1 OFFSET`, clamp limit 1..100; зарегистрирована в `generate_handler!` после `history_db_context`.
- [x] **SEARCH-1.4** TS: `HistorySearchPage`/`historyDbSearch` в `files.ts`; `searchHistory(roomId, query, limit, offset)` в `history.ts` (Tauri → SQLite, browser → фильтр localStorage по `buildRecordSearchText`: текст + имя + вложение, newest-first, pagination); `src/lib/chat/search.ts` — `normalizeSearchQuery`, `normalizeSearchText`, `buildRecordSearchText`, `splitHighlight`, `buildSnippet` (NFC/lower-case, code points, без разрыва surrogate pairs, без HTML).
- [x] **SEARCH-1.5** Rust unit-тесты: `search_finds_text_author_and_attachment_case_insensitively` (кириллица/английский/регистр, автор, вложение, `%%`/`__` как литералы, изоляция комнат), `search_paginates_and_does_not_cross_field_boundaries` (newest-first, limit/offset, hasMore, query с `\n` → ошибка), `search_validates_query_room_and_limits` (пустой/1 символ/control/201 символ/невалидная комната/clamp limit); всего в lib **21 passed**.
- [x] **SEARCH-2.1** `ChatStore`: `searchOpen`, `searchQuery`, `searchResults: ChatMessage[]`, `searchLoading`, `searchLoadingMore`, `searchHasMore`, `searchError`; методы `openSearch/closeSearch/clearSearchInput/setSearchQuery/runSearch/loadMoreSearchResults`; `closeSearch()` в `toggle` (закрытие), `closePanel`, `setHistoryContext`, `clearCurrentHistory/clearAllHistory`, `reset`.
- [x] **SEARCH-2.2** Дебаунс `SEARCH_DEBOUNCE_MS=220`; `searchToken` отменяет устаревшие ответы и проверяет room/query; при `history.enabled=false` — фильтр по `chat.messages` текущей сессии (текст, `messageAuthorName`, имя вложения), newest-first, без пагинации; один активный запрос/`searchLoadingMore`.
- [x] **SEARCH-2.3** `src/lib/chat/search.ts`: `buildSnippet(text, query, radius=48)` с «…» и `splitHighlight(field, query)` (все вхождения, NFC/lower-case с картой границ, не рвёт emoji) + `search.test.ts` (7 тестов: нормализация, 2..200, control, highlighting, snippet, emoji).
- [x] **SEARCH-3.1** `ChatPanel`: кнопка `Search` (data-search-toggle) в шапке перед Pin; строка поиска 40px (`#chat-search`, `role="search"`, `Search`, input 12px, `X`), автофокус, `aria-expanded`/`aria-controls`; открытие поиска закрывает Pin/emoji, открытие Pin/emoji закрывает поиск; Esc закрывает поиск, клик по результату закрывает поиск; закрытие панели/смена комнаты сбрасывает.
- [x] **SEARCH-3.2** Результаты в `ChatPanel`: карточка `surface-2` с мини-аватаром, подсвеченным именем (mark `primary/35`), временем, сниппетом текста (2 строки) и строкой вложения с `ImagePlus` (имя подсвечивается); loading/empty/hint/error, строка «История выключена — поиск по текущей сессии.»; `sr-only aria-live`; «Показать ещё» при `hasMore` + `searchLoadingMore`; ширина панели сохраняется.
- [x] **SEARCH-3.3** Клик по результату: `goToSearchResult` → `chat.jumpToMessage(id)` (JUMP, включая контекст старше 200) → при успехе `closeSearch()`; при ошибке поиск остаётся, `jumpError` показывается в области результатов (`role="alert"`); ошибки поиска → `searchError` (`ru.chat.searchFailed`).
- [x] **SEARCH-3.4** `ru.chat`: `searchOpen/searchClose/searchPlaceholder/searchClear/searchGo/searchHint/searchLoading/searchEmpty/searchFailed/searchSessionOnly/searchShowMore/searchResults`; `DESIGN.md` §4.8 дополнен разделом про поиск.
- [x] **SEARCH-4.1** Unit-тесты: `search.test.ts` (7) + `src/lib/stores/chat-search.test.ts` (5: дебаунс и текст/автор/вложение, устаревшие запросы/короткий запрос, пагинация 50→60 и дедуп, выключенная история только сессия, JUMP + ошибка + сброс при close). Всего **222 теста / 35 файлов**.
- [x] **SEARCH-4.2** Runtime 17.12.2026: Chrome A/B (комната `998W-RXSU-EPF8-YXTN-QNBY`) — поиск по тексту/автору/вложению, подсветка, hint, empty, JUMP, Esc; Tauri release (комната `6CSK-A28W-AN9M-DR8M-GVD7`, 250 записей SQLite) — поиск `seed-0` вне окна 200 → JUMP/подсветка/«К последним сообщениям», поиск `фото.png` с подсветкой имени вложения, «архив» → 50 + «Показать ещё» → 100, 720×560 без overflow. Скриншоты `.artifacts/search-results.png`, `search-tauri-jump.png`, `search-tauri.png`. `history.enabled=false` проверен unit-тестом (не в runtime).
- [x] **SEARCH-5.1** `README.md` (bullet поиска), `CHANGELOG.md` (`[Unreleased]` — search), `DESIGN.md` §4.8, `docs/build-notes.md` (SEARCH-1.3…4.2, release 9 095 680 байт, SHA `C5512776…BB8529`), `TODO-CHAT.md` обновлены.
- [ ] **SEARCH-5.2** Замер производительности на большой истории (например, 10k сообщений / 50 МБ): время `instr`-поиска и debounce; если >~300 мс — задача на FTS5 trigram/оптимизацию отдельным этапом. **Не выполнялся:** runtime проверен на 250 записях; SQL `instr` делает скан по комнате, отдельный стресс 10k/50 МБ остаётся.

### Gate SEARCH

- [x] Находит сообщения по тексту, имени автора и названию вложения с учётом регистра (рус/англ), в том числе вне загруженного окна, если история включена (Chrome + Tauri release `seed-0` из 250 записей SQLite; Rust/TS unit-тесты).
- [x] Клик по результату переходит к сообщению и подсвечивает его; поиск не отправляет данные пирам (только локальные SQLite/localStorage/store).
- [x] Пустой запрос/нет результатов/ошибка/история выключена обработаны понятными состояниями (hint, empty, error; история выключена — unit-тест + подсказка в UI).
- [x] Дебаунс и защита от гонок работают (unit-тесты); UI не ломает панель, PTT, звук и screen share (Chrome/Tauri runtime, 2/8; screen share проверялся в PIN-5.2).
- [x] `check`/tests/fmt зелёные; exe 9 095 680 байт проходит PowerShell-бюджет `9MB` (9 437 184 байта).

---

## 13. JUMP — общий переход к сообщению (для PIN и SEARCH)

Один механизм, используемый списком закреплённых и результатами поиска; не дублировать в двух местах.

- [x] **JUMP-1** `ChatStore.jumpToMessage(id): Promise<boolean>`: если `id` уже в `chat.messages` — подсвечивает без запроса; иначе берёт контекст 100+100 (`loadHistoryContext`) и показывает окно вокруг цели. Живые (не historical) сообщения сохраняются в конце; при повторном `reset()`/смене комнаты устаревший ответ игнорируется.
- [x] **JUMP-2** Rust `history_db_context(room, message_id, before, after)` + `HistoryContext {records, hasOlder, hasNewer}`; якорь по `(room_id,id)`, tie-break `(at,id)` для строк с одинаковым `at`, срез в хронологическом порядке, `None` если сообщение не найдено; `before/after` clamp 0..500; команда зарегистрирована в `lib.rs`; браузерный fallback читает localStorage-историю.
- [x] **JUMP-3** `historyHasNewer`, `historyLoadingNewer`, `loadNewer()` — возвращает последние 200 и сбрасывает `historyHasNewer`; в `ChatPanel` кнопка «К последним сообщениям» над лентой. При JUMP окно заменяется контекстом (исторические + живые), `historyHasMore`/`historyHasNewer` берутся из контекста; окно ограничено `HISTORY_WINDOW_MAX`.
- [x] **JUMP-4** `ChatPanel`: `data-message-id`, эффект по `chat.highlightedId` после `tick()` находит узел, вызывает `scrollIntoView({block:"center", inline:"nearest", behavior: reduced ? "auto" : "smooth"})`; `highlightedId` снимается через 2 с, таймер очищается при reset/смене комнаты; подсветка ring + primary/10.
- [x] **JUMP-5** Если сообщение отсутствует/история выключена/комната неизвестна: `jumpError = ru.chat.messageUnavailable` («Сообщение больше не в истории.»), возврат `false`; `clearJumpError()`, ошибка показывается в composer (`role=status`, warning) и очищается при вводе; цель, не прошедшая валидацию, не показывает ложный успех.
- [x] **JUMP-6** После загрузки контекста вызывается `hydrateHistoryAttachments(historical)`; отсутствующий blob даёт существующий placeholder ошибки; `revokeHistoricalUrls()` освобождает URL заменяемых исторических сообщений.
- [x] **JUMP-7** Тесты: `src/lib/stores/chat-jump.test.ts` (5) — подсветка в окне + снятие через 2 с, контекст старого сообщения и `loadNewer()`, сохранение живых сообщений и «Сообщение больше не в истории», поиск только по текущей сессии при `history.enabled=false`, игнорирование jump после `reset()`; Rust — `context_returns_occurrences_around_target_with_tie_break`, `context_handles_missing_and_zero_neighbours` (18 тестов в lib).
- [x] **JUMP-8** Gate: переход из PIN проверен в runtime (PIN-5.2, 17.12.2026; DOM без дублей, окно 101→200); переход из SEARCH проверен в runtime (SEARCH-4.2, 17.12.2026: `seed-0` вне окна 200 → контекст 101 сообщение, подсветка, «К последним сообщениям» → 200, `seed-249` есть, `seed-0` нет).

> Примечание 17.12.2026: заодно исправлен `parseHistory` в `src/lib/chat/history.ts` — браузерный fallback сохраняет историю как JSON-массив, а читал только JSONL-строки; теперь понимает оба формата.

---

## 14. Принятые решения (17.12.2026)

1. **Судьба закреплённых при очистке истории.** Закреплённые хранятся снимками и **не удаляются** при trim/retention/«Очистить эту комнату»/«Очистить всё». Если сообщение исчезло из истории — текст виден в списке, а «Перейти» показывает «Сообщение больше не в истории». (PIN-0.2, JUMP-5.)
2. **Поиск при выключенной истории.** При `history.enabled=false` искать только по сообщениям текущей сессии в памяти и показывать подсказку; старую историю в SQLite не искать.
3. **Что ищем.** Текст сообщения, **имя автора** и **название вложения**; содержимое изображений не индексируется.
4. **UI поиска.** Иконка `Search` в шапке чата открывает строку поиска; при вводе лента заменяется списком результатов; клик по результату закрывает поиск и переходит к сообщению с подсветкой.
5. **Закреплённые: порядок и лимит.** Новые закреплённые сверху, лимит 100 на комнату, в списке автор/время/2–3 строки текста и кнопки «Перейти»/«Открепить».
6. **Минимальная длина запроса.** Минимум 2 code points, максимум 200 code points.
7. **Кто такой «пользователь» для закреплённых.** Локальная установка/профиль + `roomId`; смена ника не меняет набор, отдельного облака/аккаунта нет.

---

## 15. Порядок реализации (предложение)

1. PIN-0 (решения) → единая миграция SQLite v2 (PIN-1.1 + SEARCH-1.1) → JUMP-1…7.
2. PIN-2 → PIN-4 → PIN-5 → PIN-6.
3. SEARCH-1 → SEARCH-2 → SEARCH-3 (использует JUMP) → SEARCH-4 → SEARCH-5.
4. Финальный прогон `check`/tests/fmt/release build и запись фактического размера exe в `docs/build-notes.md`.

Зависимости: PIN → JUMP; SEARCH → JUMP, SEARCH-1.1 общая миграция с PIN-1.1; оба не требуют новых сетевых action и npm-зависимостей. Ориентир по тестам: добавить unit-тесты на storage/store/snippet/jump; runtime — Chrome A/B и Tauri release.
