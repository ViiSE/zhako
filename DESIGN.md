---
version: alpha
name: zhako-design-system
description: "Dark, minimal voice-chat interface. Near-black canvas, four-step surface ladder, one chromatic accent (indigo-lavender) used only for focus, primary action and the speaking state. Inter for UI, JetBrains Mono for room codes and stats. No gradients, no glass, no decorative shadows."
colors:
  primary: "#5e6ad2"
  primary-hover: "#525dbe"
  primary-active: "#47519f"
  on-primary: "#ffffff"
  ink: "#f4f5f7"
  ink-muted: "#c2c6cf"
  ink-subtle: "#8b909b"
  ink-tertiary: "#848993"
  canvas: "#0b0c0f"
  surface-1: "#121317"
  surface-2: "#181a1f"
  surface-3: "#1f2229"
  hairline: "#262932"
  hairline-strong: "#343843"
  success: "#3fb950"
  warning: "#d29922"
  danger: "#f85149"
  overlay: "#000000"
typography:
  title-lg:
    fontFamily: Inter
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: -0.2px
  title-md:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: -0.1px
  body:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  caption:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.4
    letterSpacing: 0.1px
  button:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: 0
  mono:
    fontFamily: JetBrains Mono
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  code:
    fontFamily: JetBrains Mono
    fontSize: 16px
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 0.5px
rounded:
  xs: 4px
  sm: 6px
  md: 8px
  lg: 12px
  xl: 16px
  full: 9999px
spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  xxl: 48px
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: 8px 14px
    height: 36px
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-primary-active:
    backgroundColor: "{colors.primary-active}"
  button-secondary:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: 8px 14px
    height: 36px
  button-ghost:
    backgroundColor: transparent
    textColor: "{colors.ink-subtle}"
    typography: "{typography.button}"
    rounded: "{rounded.md}"
    padding: 8px 14px
    height: 36px
  icon-button:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    size: 40px
  icon-button-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
  room-card:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: 24px
  participant-tile:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    typography: "{typography.title-md}"
    rounded: "{rounded.lg}"
    padding: 16px
  participant-tile-speaking:
    backgroundColor: "{colors.surface-2}"
  control-bar:
    backgroundColor: "{colors.surface-1}"
    textColor: "{colors.ink}"
    height: 64px
  text-input:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.code}"
    rounded: "{rounded.md}"
    padding: 10px 12px
    height: 48px
  status-pill:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink-muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: 2px 8px
  toast:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    padding: 12px 16px
---

# zhako — DESIGN.md

Дизайн-система приложения zhako: p2p voice chat. Документ читают агенты при
генерации UI. Любое отклонение от токенов — ошибка, а не «творчество».

Источник вдохновения: Linear (коллекция awesome-design-md), адаптировано под
голосовой интерфейс: меньше маркетинга, больше состояний «говорит / молчит /
пропал».

## 1. Visual Theme & Atmosphere

**Настроение:** тихий рабочий инструмент. Тёмная комната, где единственное
яркое пятно — человек, который говорит.

- Фон почти чёрный, но не `#000000`: у него лёгкий холодный оттенок.
- Иерархия строится **лестницей поверхностей** и волосяными границами, а не
  тенями.
- Один хроматический акцент. Всё остальное — оттенки серого.
- Никаких градиентов, glassmorphism, бликов, светящихся карточек.
- Плотность средняя: воздуха много там, где нет контента (join, пустая
  комната), и минимум отступов в комнате с 8 участниками.

**Ключевые принципы:**

- Акцент = действие или речь. Больше нигде.
- Состояние никогда не передаётся только цветом: всегда иконка/текст/форма.
- Интерфейс не двигается без причины; анимация только на смену состояния.
- Ничего не мигает чаще 1 раза в секунду.

## 2. Color Palette & Roles

### Surface ladder

| Токен             | Hex       | Роль                                |
| ----------------- | --------- | ----------------------------------- |
| `canvas`          | `#0b0c0f` | Фон окна, поля ввода                |
| `surface-1`       | `#121317` | Карточки, плитки, control bar       |
| `surface-2`       | `#181a1f` | Hover, активная плитка, тосты       |
| `surface-3`       | `#1f2229` | Модалки, dropdown, вложенные панели |
| `hairline`        | `#262932` | Границы 1px, разделители            |
| `hairline-strong` | `#343843` | Граница сфокусированного поля       |

Правило: не перескакивать уровни. Карточка на `canvas` — это `surface-1`;
hover — `surface-2`; модалка поверх всего — `surface-3`.

### Text

| Токен          | Hex       | Роль                                    |
| -------------- | --------- | --------------------------------------- |
| `ink`          | `#f4f5f7` | Заголовки, имена, основной текст        |
| `ink-muted`    | `#c2c6cf` | Вторичный текст, подписи                |
| `ink-subtle`   | `#8b909b` | Мета, неактивные иконки                 |
| `ink-tertiary` | `#848993` | Disabled, подсказки; 4.5:1 на surface-3 |

### Accent

| Токен            | Hex       | Роль                                              |
| ---------------- | --------- | ------------------------------------------------- |
| `primary`        | `#5e6ad2` | Primary CTA, focus ring, «говорит»                |
| `primary-hover`  | `#525dbe` | Hover (темнее — чтобы сохранить контраст с белым) |
| `primary-active` | `#47519f` | Pressed                                           |

Акцент запрещено использовать как фон больших областей, для декора и для
второго смысла. Контраст белого текста на `primary` = 4.7:1 (AA).

### Semantic (только для статуса)

| Токен     | Hex       | Роль                               |
| --------- | --------- | ---------------------------------- |
| `success` | `#3fb950` | Хорошее соединение, «в комнате»    |
| `warning` | `#d29922` | Плохое соединение, переподключение |
| `danger`  | `#f85149` | Ошибка, «покинуть», потеря связи   |

Семантические цвета идут только точками/иконками/текстом, не заливками.

## 3. Typography

**Семейства:**

- **Inter** — весь UI. Веса 400 / 500 / 600. 700 не используем.
- **JetBrains Mono** — коды комнат, ping, проценты потерь, `userId`.
- Оба шрифта **вкладываются в приложение** (woff2, subset latin + cyrillic).
  Никаких обращений к Google Fonts в рантайме: portable-приложение не должно
  зависеть от сети.

**Шкала:**

| Токен      | Размер            | Вес | Где                               |
| ---------- | ----------------- | --- | --------------------------------- |
| `title-lg` | 20px / 1.3 / -0.2 | 600 | Заголовок экрана, имя комнаты     |
| `title-md` | 16px / 1.4 / -0.1 | 600 | Имя участника, заголовок карточки |
| `body`     | 14px / 1.5        | 400 | Основной текст, кнопки-подписи    |
| `body-sm`  | 13px / 1.5        | 400 | Вторичные подписи, тосты          |
| `caption`  | 12px / 1.4 / +0.1 | 400 | Мета, статусы, счётчик            |
| `button`   | 14px / 1.2        | 500 | Все кнопки                        |
| `mono`     | 13px / 1.5        | 400 | Stats, технические значения       |
| `code`     | 16px / 1.4 / +0.5 | 500 | Код комнаты (tablular)            |

**Правила:**

- Не использовать больше трёх размеров на одном экране.
- Числа в статистике — `font-variant-numeric: tabular-nums`.
- Код комнаты всегда моноширинный, uppercase, с разбивкой на группы
  (`XXXX-XXXX-XXXX-XXXX-XXXX`).
- Длинные имена обрезаются `text-overflow: ellipsis`, без переноса.

## 4. Components

### 4.1 Join screen

- Один центрированный блок шириной **420px**, вертикальный ритм 16px.
- Логотип-текст `zhako` — `title-lg`, без иконки.
- Поле кода: `text-input`, моноширинный, 48px, uppercase, автоформатирование
  группами, вставка из буфера.
- Primary: «Войти» на всю ширину блока.
- Secondary: «Создать комнату» — ghost-кнопка под primary.
- Подсказка под полем: `caption`, `ink-subtle`; ошибка — `danger` + иконка.

Состояния: `idle` → `joining` (кнопка disabled, спиннер 16px, текст
«Подключаемся…») → `error` (тост + возврат в `idle`).

### 4.2 Room screen

Сверху — top bar (56px): код комнаты в `status-pill`, кнопка «копировать»,
счётчик `3/8`, индикатор соединения. Снизу — control bar (64px).

Центр — сетка плиток:

- 1 участник: одна плитка максимум 320px.
- 2–4: 2 колонки.
- 5–8: 3–4 колонки, `auto-fit minmax(140px, 1fr)`.
- Плитка квадратная, `rounded.lg`, `surface-1`, отступ 16px.

### 4.3 Participant tile

- Аватар: круг 56px, `surface-3`, инициалы `title-md`.
- Имя: `title-md`, одна строка, ellipsis.
- Статус: `caption`, `ink-subtle` («говорит», «молчит», «нет связи»).
- Mute: иконка 16px, `ink-tertiary`; не цветом единым.
- **Speaking:** кольцо 2px `primary` вокруг аватара + фон плитки
  `surface-2`. Интенсивность кольца может следовать за уровнем через
  CSS-переменную `--level` (0..1), но без резких скачков.
- **Lost:** плитка `opacity: .6`, статус `warning`, иконка разрыва.
- Hover: `surface-2`, 140ms; курсор только если есть действие.

### 4.4 Control bar

- Высота 64px, `surface-1`, верхняя граница `hairline`.
- Кнопки 40×40, `rounded.md`, отступ между 8px.
- Микрофон: `icon-button`; выключен — `surface-2` + `danger` иконка,
  включён — `icon-button-active`.
- Push-to-talk: отдельная кнопка с подписью `PTT`, активна только пока
  зажата; хоткей показывается в tooltip.
- «Покинуть» — справа, `danger`, текстовая кнопка; подтверждение не нужно,
  но действие обратимо только новым входом.
- Настройки — иконка, открывает модалку `surface-3`.

### 4.5 Buttons

| Тип         | Фон                    | Текст        | Когда                          |
| ----------- | ---------------------- | ------------ | ------------------------------ |
| Primary     | `primary`              | `on-primary` | Одно главное действие на экран |
| Secondary   | `surface-1` + hairline | `ink`        | Альтернатива                   |
| Ghost       | transparent            | `ink-subtle` | Третичное действие             |
| Icon        | `surface-2`            | `ink`        | Управление в комнате           |
| Danger text | transparent            | `danger`     | Выход, удаление                |

Высота 36px, padding 8×14, радиус 8px, `button` 14/500.
Focus: `outline: 2px solid primary; outline-offset: 2px` — всегда, даже на
тёмном.

### 4.6 Inputs

- `text-input`: фон `canvas`, граница 1px `hairline`, 48px, радиус 8px.
- Focus: граница `hairline-strong` + внешнее кольцо `primary` 2px.
- Ошибка: граница `danger`, текст ошибки `caption` под полем.
- Placeholder — `ink-tertiary`, не исчезает при фокусе (не заменяет label).

### 4.7 Toasts и модалки

- Toast: `surface-2`, радиус 8px, 12×16, тень отсутствует, живёт 4 с,
  `aria-live="polite"`.
- Модалка: `surface-3`, радиус 12px, overlay `rgba(0,0,0,.6)`, ширина 480px.
  Закрытие — Esc и клик по overlay.

### 4.8 Chat panel

- Вход — иконка `MessageCircle` в top bar комнаты; бейдж непрочитанных —
  маленький круг `ink`/`canvas`, не второй акцент.
- Панель справа, 280–640px (default 320), `surface-1` + левая граница
  `hairline`; на узком окне — overlay на всю высоту с кнопкой закрытия.
  Ширина меняется drag-handle (280–640, не шире `viewport − 360`), стрелками
  клавиатуры и кнопкой «Развернуть/Свернуть» (320 ↔ 520); сохраняется.
- Заголовок «Чат» + `caption` «Только текущая сессия»; закрытие — X, Esc,
  повторный клик по иконке.
- Своё сообщение — `primary/10` с границей `primary/25`, справа; чужое —
  `surface-2` с `hairline`, слева. Имя/инициалы, время `HH:MM` моноширинным.
  У сообщения с текстом — маленькая кнопка `Copy` (hover/focus, на touch
  всегда), после копирования `Check` на 1.5 с и `aria-live`.
- Длинный текст переносится, `white-space: pre-wrap`; HTML не поддерживается.
- Поле — textarea 2 строки, Enter отправляет, Shift+Enter переносит; кнопка
  отправки disabled при пустом тексте или rate limit.
- Автоскролл только если пользователь внизу; иначе — кнопка «Новые сообщения».
  Входящие объявляются через `aria-live="polite"` при открытой панели.
- Вложение: кнопка `ImagePlus` в composer, превью 48×48 с именем/размером и
  удалением; drag/drop и paste. В пузыре — thumbnail до 220px, `loading=lazy`;
  загрузка — `Loader2`, ошибка — `danger` текстом.
- Lightbox: `canvas/95` на весь экран, изображение `object-contain`, X/Esc/клик
  вне; без новых акцентов и теней.
- Отправка вложения: тонкий progressbar под thumbnail, процент, «Отмена»;
  при ошибке/отмене — текст и «Повторить» с `RotateCcw`.
- GIF: кнопка Pause/Play в правом нижнем углу; пауза замораживает кадр.
  При `prefers-reduced-motion: reduce` GIF стартует на паузе.
- Закреплённые сообщения: у сообщения — маленькая `Pin`/`PinOff` рядом с
  именем/временем (hover/focus, на touch всегда; `aria-label` и `aria-pressed`);
  у закреплённого иконка всегда `primary` как маркер. В шапке панели — кнопка
  `Pin` с badge-счётчиком (`ink`/`canvas`), `aria-expanded`/`aria-controls`;
  popover 300px под шапкой (на узком окне — по ширине панели), `surface-3` +
  `hairline-strong`, max-height со скроллом. В списке: автор, время, превью
  2–3 строки, «Перейти» (primary) и «Открепить» (ghost); пусто — «Нет
  закреплённых сообщений»; ошибка — `role="alert"`. Закрытие — Esc, клик вне,
  повторный клик. Набор локальный: у каждого участника свой.
- Переход к сообщению: прокрутка к центру и подсветка `primary/10` +
  `ring-1 ring-primary/50` на 2 с (без плавной анимации при reduced-motion);
  если сообщение вне загруженного окна — контекст из истории, сверху кнопка
  «К последним сообщениям». Если сообщения нет в истории — inline- warning
  «Сообщение больше не в истории.».
- Поиск по чату: кнопка `Search` в шапке (перед Pin), активная — `primary`;
  под шапкой строка поиска 40px (`surface-1`, `hairline`, `Search` слева,
  поле 12px, `X` для очистки при непустом запросе). При вводе (от 2 символов,
  дебаунс ~220 мс) лента сообщений заменяется списком результатов; при
  пустом/коротком запросе — подсказка, при загрузке — `Loader2`, ошибка —
  `danger`/`warning` с `role="alert"`. Результат — карточка `surface-2` +
  `hairline`: мини-аватар, имя (подсвечивается при совпадении), время, сниппет
  текста 2 строки и строка вложения с `ImagePlus` (имя подсвечивается);
  совпадения — `<mark>` `primary/35`, без HTML. «Показать ещё» — ghost-pill
  при `hasMore`. Клик закрывает поиск и вызывает JUMP. При выключенной
  истории над результатами подсказка «История выключена — поиск по текущей
  сессии.». Поиск не конфликтует с Pin-popover: открытие одного закрывает
  другое; Esc закрывает поиск.

- В composer — `Smile` слева от textarea; popover 296px, grid 8×N, поиск,
  недавние, `role="listbox"`; закрытие по Esc/клику вне.
- Ссылки в сообщении — `primary` с тонким underline; открываются в системном
  браузере, не в WebView. HTML в сообщениях не рендерится.

### 4.9 Screen stage

- Активный показ заменяет сетку плиток: сцена на всю доступную высоту,
  `canvas` + `hairline`, видео `object-contain`, без рамок и градиентов.
- Слева сверху — компактный бейдж «Экран · имя» с точкой `success`; у своего
  показа — «Вы показываете экран».
- Справа сверху у своего показа — кнопка «Остановить показ экрана»
  (`danger`, `surface-2`), не второй акцент.
- Пока видеопоток не пришёл — по центру `Loader2` и «Экран подключается…».
- Под сценой — горизонтальная полоса участников высотой 56px: 132px чипы,
  аватар 32px, имя и статус; активный ведущий — рамка `primary`.
- В control bar — иконка `MonitorUp`; при чужом показе disabled с подписью
  «Экран уже показывает <имя>», у своего — `MonitorOff` и остановка.
- Справа сверху — `Maximize2` / `Minimize2`; двойной клик по сцене делает то же.
  В native fullscreen сцена занимает весь viewport, видео — `object-contain`,
  управление остаётся видимым, Esc выходит.
- Рядом — группа из трёх кнопок размера сцены: «Меньше» (520 px), «Больше»
  (760 px) и «Вся область» (как раньше). Доступна и зрителю, и ведущему,
  действует локально и не отменяет native fullscreen.
- Если в потоке есть звук — рядом с бейджем `Volume2` и «Со звуком». У зрителя
  слева снизу — `Volume2`/`VolumeX` + range 0–100; это его локальная громкость,
  не настройка ведущего. Свой preview всегда без звука.
- Перед стартом — диалог 440px «Показ экрана»: checkbox «Поделиться системным
  звуком» (off), hint включить «Демонстрация со звуком системы» в picker,
  warning про эхо; Cancel — ghost, Start — primary.

### 4.10 Soundboard panel

- Вход — `AudioLines` в control bar; повторное нажатие закрывает панель,
  открытие чата тоже закрывает soundboard. Панель 300px справа (resizable как чат:
  280–640px, default 300, expand/collapse 300 ↔ 520, ширина сохраняется),
  `surface-1`, граница `hairline`, overlay на узком окне.
- Заголовок «Мои звуки» + caption «Слышат все участники»; справа expand/collapse
  (desktop), Stop (только во время звука) и X. Глобальной кнопки Add нет:
  `Plus` стоит в заголовке каждой папки и «Без папки» (aria-label «Добавить
  звук в «…»») и открывает выбор файлов с целью импорта в эту секцию.
- Громкость — range 0–100 сразу под шапкой, значение моноширинным.
- Поиск под громкостью: поле 32px с `Search`, очистка `X`, `Esc`; без
  подписи о целевом импорте (цель видна по открытой секции и кнопке Add).
  При запросе от 2 символов — плоский
  список результатов с `<mark>` `primary/35` и бейджем папки; пусто —
  «Ничего не найдено». Область поиска: все секции свёрнуты → поиск по всем
  папкам (caption «Поиск: Поиск по всем папкам»); открыта одна секция →
  поиск только в ней (caption с её именем).
- Папки (один уровень, до 30): аккордеон, открыт максимум один раздел (папка
  или «Без папки»), повторный клик сворачивает; секции с chevron/`Folder`,
  счётчиком, Add, rename и delete. Открытая секция — цель импорта, пустая —
  drop-зона с dashed-рамкой. «Без папки» — такая же сворачиваемая секция
  внизу. Удаление непустой папки — диалог 380px с чек-боксом «Перенести
  звуки в „Без папки“» (кнопка удаления disabled без него); пустая удаляется
  без чек-бокса. DnD-обработчики только на заголовках секций, пустых
  drop-зонах и строках — перетаскивание внутри длинного списка не сворачивает
  папку и не заменяет список подсказкой.
- Строка звука: grip, Play (`primary`), имя, rename, delete; при поиске —
  вторая строка с именем папки. DnD — pointer-based (без HTML5 drag): ghost
  с именем звука следует за курсором, drop-линия — 2px `primary` сверху/снизу,
  перетаскиваемая строка `opacity-50`; во время перетаскивания колесо мыши
  прокручивает список (плюс автоскролл у верхнего/нижнего края на 36px),
  цель drop пересчитывается после прокрутки; `Alt+↑/↓` переставляет
  с клавиатуры, `aria-live` объявляет новую позицию.
- Пакетная загрузка: `input multiple`, прогресс «Импорт N из M…» с `Loader2`,
  итог «Добавлено / Пропущено / Ошибок» и до 5 ошибок по файлам; сводка
  и ошибки автоматически скрываются через 10 с (и при новом импорте); на время
  импорта Add/rename/delete/перетаскивание заблокированы.
- Ошибки — inline `danger`, итог импорта — `surface-2`; toast только у
  остальных: «Имя: название». Никаких новых акцентов и градиентов.
- Mute звуков участника — иконка `Volume2`/`VolumeX` в правом верхнем углу
  `PeerTile` (в т.ч. compact), `aria-pressed`, только для чужих плиток;
  состояние сессионное (не сохраняется) и не влияет на голос/музыку/экран.

### 4.11 Avatar

- Одна аватарка профиля: круг 128×128 WebP, `object-cover`, тонкое кольцо
  `ring-white/10`; без аватарки — прежний цвет `avatarColor` и инициалы.
- В настройках: превью 48px, «Загрузить» и «Удалить»; удаление через
  `ConfirmDialog` с опасным подтверждением.
- Кроппер: overlay 240px, изображение можно тащить и масштабировать 100–300%,
  клавиши-стрелки и +/−; результат всегда 128×128 WebP.
- Аватарка показывается в плитке, чипе экрана, сообщениях чата и статистике;
  размеры 24 / 32 / 48px, без новых акцентов и градиентов.

### 4.12 History settings

- Секция «История чата» в настройках: switch, select срока (бессрочно /
  7/30/90/365 дней), select объёма (без лимита / 50/100/200/500/1000 МБ),
  caption про plaintext на диске.
- Строка usage: «Текст: … · Вложения: …» и число сообщений; размеры в B/KB/MB.
- Очистка: две ghost/danger кнопки, каждая через `ConfirmDialog`; после
  успеха — inline `success`-текст, не toast.
- В чате перед первым восстановленным сообщением — тонкий divider «История»
  (`hairline` + `caption`), без плашки и второго акцента.
- Вложения истории — обычный thumbnail; loading/error используют те же
  состояния, что live-сообщения.

### 4.13 Recent rooms and room name

- Join screen: секция «Недавние комнаты» под формой, до 6 строк; имя `ink`,
  код — mono `ink-tertiary`; hover `surface-2`, корзина появляется на hover/focus.
  При >3 комнатах — компактный поиск 160px с иконкой `Search`.
- Шапка комнаты: имя кнопкой с `Pencil`, `truncate` до 170px, затем mono-код.
  Клик открывает диалог 420px с input (max 32), Save — primary, Cancel — ghost.
- `document.title` = `<имя> · zhako`, после выхода снова `zhako`.
- Имя общее: last-write-wins по `updatedAt`, tie-break по `userId`; конфликтов
  в UI не показываем — побеждает более свежее значение.

### 4.14 Music panel

- Вход — `Music2` в control bar; active при открытой панели или активной музыке.
  Панель 320px справа (resizable как чат: 280–640px, default 320, expand/collapse
  320 ↔ 520, ширина сохраняется), `surface-1`, граница `hairline`, overlay на узком окне.
  Открытие музыки закрывает чат и soundboard; чат/soundboard закрывают музыку.
- Карточка «Сейчас играет» / «Пауза»: название трека или пресета, у слушателя
  «Включил(а): имя». Хост видит Play/Pause, «Сначала», Loop (`aria-pressed`),
  range громкости 0–100%. Слушатель — mute и range личной громкости, кнопку
  «Включить свой трек» (takeover).
- Секция «Системные»: Дождь, Камин, Ветер — строки с иконкой, названием и
  кнопкой Play/Pause; текущий пресет помечен «Сейчас играет», без второго акцента.
- Секция «Мои треки»: select сортировки (по дате / по имени), кнопка
  «Добавить трек» (mp3/ogg/wav/m4a и др. до 50 МБ / 60 минут), пустое состояние,
  строки с Play/Pause, длительностью, переименованием inline и удалением.
- Если музыка уже играет у другого, библиотека слушателя скрыта до нажатия
  «Включить свой трек»; при раскрытии показывается warning, что выбор
  переключит музыку на слушателя. Ошибки — inline `danger`, не toast.
- Длинные названия обрезаются, все кнопки — 32–40px с aria-label, диапазоны
  доступны с клавиатуры, закрытие по Esc. Никаких новых акцентов, градиентов
  или теней.

## 5. Layout & Spacing

- Базовая единица — 4px. Шкала: 4 / 8 / 12 / 16 / 24 / 32 / 48.
- Окно: минимум 420×520, дефолт 720×560, максимум не ограничен.
- Контент комнаты: max-width 960px, центрирован.
- Отступы: внешние 24px, между плитками 12px, внутри плитки 16px.
- Control bar прижат к низу; контент скроллится под ним, но не уходит под
  него (padding-bottom = 64 + 16).
- Никаких «карточек в карточках» глубже одного уровня.

## 6. Depth & Elevation

| Уровень | Оформление                          | Где                   |
| ------- | ----------------------------------- | --------------------- |
| 0       | `canvas`                            | Фон                   |
| 1       | `surface-1` + 1px `hairline`        | Плитки, карточки, bar |
| 2       | `surface-2` + 1px `hairline-strong` | Hover, активное       |
| 3       | `surface-3` + overlay               | Модалки, dropdown     |

Тени не используем вообще. Глубина — только цвет поверхности и граница.
Единственное исключение — overlay модалки.

## 7. Motion

- Длительность: 120ms для hover/focus, 160ms для появления/исчезновения,
  240ms для модалки.
- Кривая: `cubic-bezier(0.2, 0, 0, 1)`.
- Анимируем только `opacity`, `transform`, `background-color`, `border-color`.
- Пульс «говорит»: 1.2s ease-in-out, opacity 0.6→1.0. Не чаще.
- `prefers-reduced-motion: reduce` — отключить пульс и scale, оставить
  мгновенную смену цвета.
- Никаких skeleton-анимаций: загрузка — спиннер 16px.

## 8. Accessibility

- Контраст текста ≥ 4.5:1, крупного ≥ 3:1. `ink-tertiary` (`#848993`)
  проходит 4.5:1 на surface-3, поэтому допустим для мелких подсказок.
- Focus виден всегда: 2px `primary`, offset 2px. Не убирать `outline`.
- Touch/click target ≥ 40px, на тач-устройствах ≥ 44px.
- Mute/говорит/потеря связи — дублируются иконкой и текстом, не только
  цветом.
- Все иконки-кнопки имеют `aria-label`.
- `aria-live="polite"` для «вошёл / вышел / потеря связи».
- Клавиатура: Tab по всем контролам, Space/Enter на кнопке PTT, Esc — закрыть модалку.
- Не отключать системный `prefers-reduced-motion`.

## 9. Do's and Don'ts

### Do

- Держать один акцент: `primary` — только действие, фокус, речь.
- Строить иерархию лестницей поверхностей.
- Использовать Inter 400/500/600 и моноширинный для кодов/цифр.
- Давать каждому состоянию текстовую подпись.
- Оставлять воздух вокруг единственного главного действия.
- Проверять контраст и клавиатуру до полировки.

### Don't

- Не добавлять второй акцентный цвет, градиенты, glass, неон.
- Не использовать чистый `#000000` как фон.
- Не красить большие области в `primary`.
- Не использовать тени для иерархии.
- Не анимировать входящие звуковые уровни чаще 10 Гц.
- Не делать плитки-«карточки с карточками».
- Не прятать ошибку в консоль — только человеческий текст в UI.

## 10. Responsive & Window

| Ширина     | Поведение                                                 |
| ---------- | --------------------------------------------------------- |
| < 520px    | Одна колонка плиток, control bar 56px, подписи скрываются |
| 520–760px  | 2 колонки, полные подписи                                 |
| 760–1100px | 3 колонки                                                 |
| > 1100px   | 4 колонки, контент центрирован, max 960px                 |

Высота: при < 600px control bar остаётся видимым, сетка скроллится.

## 11. Implementation Notes

CSS-переменные (единственный источник правды):

```css
:root {
  --z-primary: #5e6ad2;
  --z-primary-hover: #525dbe;
  --z-primary-active: #47519f;
  --z-on-primary: #ffffff;
  --z-ink: #f4f5f7;
  --z-ink-muted: #c2c6cf;
  --z-ink-subtle: #8b909b;
  --z-ink-tertiary: #848993;
  --z-canvas: #0b0c0f;
  --z-surface-1: #121317;
  --z-surface-2: #181a1f;
  --z-surface-3: #1f2229;
  --z-hairline: #262932;
  --z-hairline-strong: #343843;
  --z-success: #3fb950;
  --z-warning: #d29922;
  --z-danger: #f85149;
  --z-radius-sm: 6px;
  --z-radius-md: 8px;
  --z-radius-lg: 12px;
  --z-duration-fast: 120ms;
  --z-duration-base: 160ms;
  --z-ease: cubic-bezier(0.2, 0, 0, 1);
}
```

- Tailwind: замапить токены в `theme.extend.colors` с префиксом `z-`,
  не использовать дефолтную палитру.
- Шрифты — локальные `@font-face`, `font-display: swap`, subset
  `latin, cyrillic`.
- Иконки — Lucide, 20px, stroke 2; цвет наследуется от текста.
- Никаких UI-китов (MUI, shadcn и т.п.): компонентов мало, они простые.

## 12. Agent Prompt Guide

Быстрая шпаргалка для генерации экрана:

> Тёмный минималистичный voice-chat. Фон `#0b0c0f`, карточки `#121317` с
> границей 1px `#262932`, радиус 12px. Текст `#f4f5f7`, вторичный `#8b909b`.
> Один акцент `#5e6ad2` — только primary-кнопка, focus и кольцо говорящего.
> Inter 400/500/600; коды и цифры — JetBrains Mono. Без градиентов, теней и
> второго акцента. Кнопки 36px, радиус 8px. Плитки участников квадратные,
> имя 16/600, статус 12/400. Control bar 64px сверху граница. Пульс речи
> 1.2s, отключается при reduced motion. Все состояния дублируются текстом.

Проверка перед сдачей:

1. Все цвета — из токенов, ни одного inline-hex.
2. Один акцент на экран.
3. Focus виден с клавиатуры.
4. Контраст текста ≥ 4.5:1.
5. Нет тени, градиента, glass.
6. Mute/речь/ошибка читаются без цвета.
7. При `prefers-reduced-motion` нет пульсации.

## 13. Known Gaps

- Тёмная тема — единственная; светлая не проектируется.
- Локализация: RU на старте, EN — после MVP; строки не хардкодить.
- Анимация появления участника не специфицирована (решается в M3).
- Иконка приложения и бренд-марка вне этого документа.
- Звуковые уведомления (join/leave) вне UI-системы.
