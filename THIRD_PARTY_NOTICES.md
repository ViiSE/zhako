# Third-party notices

zhako использует следующие сторонние компоненты. Полные тексты лицензий
доступны в upstream-репозиториях и в `node_modules` / cargo registry на момент
сборки. Ниже — сводка и обязательные copyright-уведомления.

## Runtime

| Компонент                                                                                     | Версия             | Лицензия          | Copyright                                                                                                 |
| --------------------------------------------------------------------------------------------- | ------------------ | ----------------- | --------------------------------------------------------------------------------------------------------- |
| [Tauri](https://github.com/tauri-apps/tauri)                                                  | 2.13.0             | MIT OR Apache-2.0 | © 2019–2024 Tauri Programme within The Commons Conservancy                                                |
| [@tauri-apps/api](https://github.com/tauri-apps/tauri)                                        | 2.13.0             | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy                                                          |
| [tauri-plugin-deep-link](https://github.com/tauri-apps/plugins-workspace)                     | 2.6.3              | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy                                                          |
| [tauri-plugin-global-shortcut](https://github.com/tauri-apps/plugins-workspace)               | 2.4.1              | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy                                                          |
| [tauri-plugin-single-instance](https://github.com/tauri-apps/plugins-workspace)               | 2.5.5              | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy                                                          |
| [tauri-plugin-store](https://github.com/tauri-apps/plugins-workspace)                         | 2.5.1              | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy                                                          |
| [Trystero](https://github.com/dmotz/trystero)                                                 | 0.27.0             | MIT               | © 2021 Dan Motzenbecker                                                                                   |
| [@noble/hashes](https://github.com/paulmillr/noble-hashes)                                    | 2.5.0              | MIT               | © 2022 Paul Miller                                                                                        |
| [@sapphi-red/web-noise-suppressor](https://github.com/sapphi-red/web-noise-suppressor)        | 0.4.2              | MIT               | © 2022 翠 / green                                                                                         |
| [@shiguredo/rnnoise-wasm](https://github.com/shiguredo/rnnoise-wasm) (bundled in the worklet) | 2022.2.0           | Apache-2.0        | © 2021–2025 Takeru Ohta, Shiguredo Inc.                                                                   |
| [RNNoise](https://github.com/xiph/rnnoise) (bundled model/WASM)                               | —                  | BSD-3-Clause      | © 2017 Mozilla; © 2007–2017 Jean-Marc Valin; © 2005–2017 Xiph.Org Foundation; © 2003–2004 Mark Borgerding |
| [Svelte](https://github.com/sveltejs/svelte)                                                  | 5.60.2             | MIT               | © 2016–2024 Svelte authors                                                                                |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss)                                   | 4.3.5              | MIT               | © 2020 Tailwind Labs                                                                                      |
| [Lucide](https://github.com/lucide-icons/lucide)                                              | 1.89.0             | ISC               | © 2022 Lucide Contributors                                                                                |
| [Inter](https://github.com/rsms/inter)                                                        | 5.3.1 (fontsource) | SIL OFL 1.1       | © 2016 The Inter Project Authors                                                                          |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono)                                  | 5.3.1 (fontsource) | SIL OFL 1.1       | © 2020 The JetBrains Mono Project Authors                                                                 |
| [serde](https://github.com/serde-rs/serde)                                                    | 1.0.230            | MIT OR Apache-2.0 | © 2014 Erick Tryzelaar                                                                                    |
| [serde_json](https://github.com/serde-rs/json)                                                | 1.0.157            | MIT OR Apache-2.0 | © 2014 Erick Tryzelaar                                                                                    |

## Bundled audio

Встроенные атмосферные петли (`src/lib/audio/ambience/*.ogg`) — записи с Freesound,
опубликованные под [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
Атрибуция не требуется, но авторы указаны:

| Файл       | Автор           | Источник                                     | Изменения                                                             |
| ---------- | --------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `rain.ogg` | speakwithanimals | [Freesound 525046](https://freesound.org/s/525046/) | фрагмент 60 с, кроссфейд петли 2 с, громкость +2.5 дБ, Opus 64 kbps |
| `fire.ogg` | HECKFRICKER     | [Freesound 729395](https://freesound.org/s/729395/) | фрагмент 60 с, кроссфейд петли 2 с, +24 дБ + лимитер, Opus 64 kbps  |
| `wind.ogg` | kyles           | [Freesound 454072](https://freesound.org/s/454072/) | фрагмент 60 с, кроссфейд петли 2 с, громкость +26 дБ, Opus 64 kbps  |

## Build and development

| Компонент                                                                      | Версия | Лицензия                       |
| ------------------------------------------------------------------------------ | ------ | ------------------------------ |
| [Vite](https://github.com/vitejs/vite)                                         | 8.4.2  | MIT                            |
| [@sveltejs/vite-plugin-svelte](https://github.com/sveltejs/vite-plugin-svelte) | 7.3.3  | MIT                            |
| [TypeScript](https://github.com/microsoft/TypeScript)                          | 6.0.3  | Apache-2.0                     |
| [Vitest](https://github.com/vitest-dev/vitest)                                 | 5.1.2  | MIT                            |
| [svelte-check](https://github.com/sveltejs/language-tools)                     | 4.7.9  | MIT                            |
| [Prettier](https://github.com/prettier/prettier)                               | 3.10.2 | MIT                            |
| [prettier-plugin-svelte](https://github.com/sveltejs/prettier-plugin-svelte)   | 4.2.0  | MIT                            |
| [@tauri-apps/cli](https://github.com/tauri-apps/tauri)                         | 2.13.0 | MIT OR Apache-2.0              |
| [@fontsource](https://github.com/fontsource/fontsource)                        | 5.3.1  | MIT (пакеты), шрифты — OFL 1.1 |

## License texts

### MIT License

Copyright (c) the respective authors listed above.

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

### ISC License

Copyright (c) the respective authors listed above.

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.

### Apache License 2.0

Используется компонентами Tauri, TypeScript и рядом Rust-крейтов. Полный текст:
<https://www.apache.org/licenses/LICENSE-2.0>.

`@shiguredo/rnnoise-wasm` 2022.2.0 распространяется по Apache-2.0; его wasm/JS
встроены в `rnnoiseWorklet.js` пакета `@sapphi-red/web-noise-suppressor`.

### BSD 3-Clause License

Используется RNNoise (xiph/rnnoise), модель и wasm встроены в worklet.

Copyright (c) 2017, Mozilla
Copyright (c) 2007–2017, Jean-Marc Valin
Copyright (c) 2005–2017, Xiph.Org Foundation
Copyright (c) 2003–2004, Mark Borgerding

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

- Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.
- Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.
- Neither the name of the Xiph.Org Foundation nor the names of its contributors
  may be used to endorse or promote products derived from this software without
  specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS “AS IS” AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE FOUNDATION OR CONTRIBUTORS BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

### SIL Open Font License 1.1

Используется шрифтами Inter и JetBrains Mono. Полный текст:
<https://openfontlicense.org/open-font-license-official-text/>.

## Notes

- Версии зафиксированы в `package-lock.json` и `src-tauri/Cargo.lock`.
- Список не является исчерпывающим перечнем транзитивных Rust-крейтов; их
  лицензии перечислены в `cargo metadata` и в реестре crates.io.
- Если вы распространяете собранный exe, приложите этот файл и `LICENSE`.
