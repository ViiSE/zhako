# Third-party notices

zhako использует следующие сторонние компоненты. Полные тексты лицензий
доступны в upstream-репозиториях и в `node_modules` / cargo registry на момент
сборки. Ниже — сводка и обязательные copyright-уведомления.

## Runtime

| Компонент | Версия | Лицензия | Copyright |
| --- | --- | --- | --- |
| [Tauri](https://github.com/tauri-apps/tauri) | 2.13.0 | MIT OR Apache-2.0 | © 2019–2024 Tauri Programme within The Commons Conservancy |
| [@tauri-apps/api](https://github.com/tauri-apps/tauri) | 2.13.0 | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy |
| [tauri-plugin-deep-link](https://github.com/tauri-apps/plugins-workspace) | 2.6.3 | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy |
| [tauri-plugin-global-shortcut](https://github.com/tauri-apps/plugins-workspace) | 2.4.1 | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy |
| [tauri-plugin-single-instance](https://github.com/tauri-apps/plugins-workspace) | 2.5.5 | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy |
| [tauri-plugin-store](https://github.com/tauri-apps/plugins-workspace) | 2.5.1 | MIT OR Apache-2.0 | © Tauri Programme within The Commons Conservancy |
| [Trystero](https://github.com/dmotz/trystero) | 0.27.0 | MIT | © 2021 Dan Motzenbecker |
| [@noble/hashes](https://github.com/paulmillr/noble-hashes) | 2.5.0 | MIT | © 2022 Paul Miller |
| [Svelte](https://github.com/sveltejs/svelte) | 5.60.2 | MIT | © 2016–2024 Svelte authors |
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) | 4.3.5 | MIT | © 2020 Tailwind Labs |
| [Lucide](https://github.com/lucide-icons/lucide) | 1.89.0 | ISC | © 2022 Lucide Contributors |
| [Inter](https://github.com/rsms/inter) | 5.3.1 (fontsource) | SIL OFL 1.1 | © 2016 The Inter Project Authors |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | 5.3.1 (fontsource) | SIL OFL 1.1 | © 2020 The JetBrains Mono Project Authors |
| [serde](https://github.com/serde-rs/serde) | 1.0.230 | MIT OR Apache-2.0 | © 2014 Erick Tryzelaar |
| [serde_json](https://github.com/serde-rs/json) | 1.0.157 | MIT OR Apache-2.0 | © 2014 Erick Tryzelaar |

## Build and development

| Компонент | Версия | Лицензия |
| --- | --- | --- |
| [Vite](https://github.com/vitejs/vite) | 8.4.2 | MIT |
| [@sveltejs/vite-plugin-svelte](https://github.com/sveltejs/vite-plugin-svelte) | 7.3.3 | MIT |
| [TypeScript](https://github.com/microsoft/TypeScript) | 6.0.3 | Apache-2.0 |
| [Vitest](https://github.com/vitest-dev/vitest) | 5.1.2 | MIT |
| [svelte-check](https://github.com/sveltejs/language-tools) | 4.7.9 | MIT |
| [Prettier](https://github.com/prettier/prettier) | 3.10.2 | MIT |
| [prettier-plugin-svelte](https://github.com/sveltejs/prettier-plugin-svelte) | 4.2.0 | MIT |
| [@tauri-apps/cli](https://github.com/tauri-apps/tauri) | 2.13.0 | MIT OR Apache-2.0 |
| [@fontsource](https://github.com/fontsource/fontsource) | 5.3.1 | MIT (пакеты), шрифты — OFL 1.1 |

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

### SIL Open Font License 1.1

Используется шрифтами Inter и JetBrains Mono. Полный текст:
<https://openfontlicense.org/open-font-license-official-text/>.

## Notes

- Версии зафиксированы в `package-lock.json` и `src-tauri/Cargo.lock`.
- Список не является исчерпывающим перечнем транзитивных Rust-крейтов; их
  лицензии перечислены в `cargo metadata` и в реестре crates.io.
- Если вы распространяете собранный exe, приложите этот файл и `LICENSE`.
