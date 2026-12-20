# Changelog

All notable changes to zhako are documented here.

## [0.6.0] - 2026-12-21

### Added

- Soundboard folders (single level, up to 30, unique names up to 32 characters): create and rename inline, one open section at a time (including the collapsible "Без папки" root), per-folder add buttons ("Добавить звук в «…»") instead of a global one, and delete with a confirmation checkbox that moves sounds to "Без папки" instead of deleting them. New imports go into the open folder or the root; folders are logical settings and do not move files in `user-sounds/`.
- Drag and drop ordering on the soundboard: reorder rows, drop onto a folder header to move a sound, keyboard `Alt+ArrowUp/Down` and an `aria-live` announcement as a mouse-free alternative; ordering persists and keeps its array order in settings. Dragging uses pointer events with a floating name ghost, so the mouse wheel scrolls the list while dragging (plus edge auto-scroll), long folders stay open and drop targets update after scrolling.
- Soundboard search: instant name filter from 2 characters; when no folder/root is open, it searches across all folders, and when a section is open it searches only that section (a caption shows the scope). Case-insensitive Unicode, highlighted matches, folder badge, empty state; drag and drop still works on filtered results without changing folders.
- Batch sound import: select several audio files at once, sequential progress "Импорт N из M…", summary "Добавлено / Пропущено / Ошибок" with per-file reasons that auto-clears after 10 seconds; one bad or duplicate file never cancels the rest, and new sounds land in the open folder in selection order.
- Per-participant soundboard mute on the participant tile (speaker icon): mutes only that participant's soundboard playback locally for the current room session, does not persist, does not affect voice, music, screen audio or other participants, and the "Имя: звук" toast still appears.

## [0.5.4] - 2026-12-18

### Changed

- Soundboard: removed the 2-second delay between plays; pressing Play immediately stops the previous sound and starts the next one.
- Soundboard playback failures now show "Не удалось воспроизвести звук." instead of the old rate-limit message.

### Fixed

- Background music import in the release build: CSP `connect-src` now allows `ipc: http://ipc.localhost`, so Tauri IPC uses the custom protocol instead of the postMessage fallback (which could not deliver the raw `music_write` payload and surfaced as "Не удалось сохранить трек на диск.").
- Windows 10 screen-share audio workaround: every zhako sound (remote voices, screen audio, soundboard, music, notification cues and mic monitor) now follows the selected output device, so users can route zhako to a non-default device while the Windows default playback device is captured by system-audio loopback. The screen-share dialog explains the two-output setup.

## [0.5.3] - 2026-12-17

### Added

- Pinned chat messages: each participant keeps their own local list (up to 100 per room) in `pins` inside the local SQLite history; pins are stored as message snapshots and survive restart and history trim/clear. Header Pin button with a counter opens a popover with "Перейти" and "Открепить"; "Перейти" jumps to the message, loading the SQLite context when it is outside the current 200-message window, and highlights it for 2 seconds. A pinned message missing from history shows "Сообщение больше не в истории." Browser builds use a `localStorage` fallback.
- Chat search: the Search button in the chat header opens a search field; results replace the feed and match message text, author name and attachment name across the whole local SQLite history of the room (case-insensitive Unicode substring). Clicking a result jumps to the message and highlights it; results show highlighted snippets, attachment names and "Показать ещё" pagination. With local history disabled, search covers only the current session (in-memory). Browser builds use a `localStorage` fallback.
- Local chat history schema v2: messages now carry a normalized `search_text` field (text, author name, attachment name) for chat search.

## [0.5.2] - 2026-12-15

### Changed

- New zhako logo by [knbik](https://github.com/knbik) for the app icon, window icon, join screen and README.

## [0.5.1] - 2026-12-14

### Added

- Resizable soundboard and background music panels, matching the chat panel: drag the left edge, use arrow keys/Home/End (Shift for larger steps), double-click to reset, or use the expand/collapse button (default ↔ 520 px). Widths persist per panel (`soundboardWidth`, `musicWidth`).

### Fixed

- Recent rooms search placeholder now fits in full: the field flexes to use available width and renders at the intended 11 px size.
- Settings dialog widened from 480 px to 560 px.

## [0.5.0] - 2026-12-14

### Added

- Shared background music for the whole room: one host plays a track and every participant hears it; personal library up to 50 MB and 60 minutes per file, sorting by date/name, rename/delete, remembered last track.
- Built-in CC0 ambiance loops (rain, fire, wind): 60-second seamless Ogg Opus 64 kbps assets bundled into the app, sourced from Freesound (see `THIRD_PARTY_NOTICES.md`).
- Music panel (`Music2` in the control bar): host controls Play/Pause, Restart, Loop, shared volume; listeners get personal volume and mute; late joiners hear the current track; host leaving stops playback for everyone.
- Music is streamed as a separate 128 kbps stereo Opus stream, independent of microphone mute/PTT, RNNoise, soundboard and screen sharing. Music survives reconnect and output-device changes.
- Screen-share dialog warns about possible audio duplication when system audio capture is enabled while music is playing.

## [0.4.2] - 2026-12-14

### Added

- Resizable chat panel: 280-640 px, drag handle, keyboard arrows/Home/End, expand/collapse button (320 ↔ 520), persisted width in settings.
- Copy button on text messages: copies the full raw text (including line breaks) via clipboard API with a `execCommand` fallback and a 1.5-second check confirmation.
- Screen stage size presets for presenters and viewers: smaller (520 px), larger (760 px) and full area; the existing native fullscreen button remains unchanged.

### Changed

- The soundboard button toggles its panel (a second press closes it), and opening chat closes the soundboard.

## [0.4.1] - 2026-12-14

### Added

- Screen diagnostics in Stats: `active`, `presenter`, `hasAudio`, `volume`, `audioMuted`, track `label/enabled/muted/readyState/settings` (`deviceId`, `restrictOwnAudio`, sample rate/channels), plus RMS/peak/dBFS. Verified with an active share and with no share.

## [0.4.0] - 2026-12-14

### Added

- Screen sharing with optional system audio: `restrictOwnAudio`, stereo 48 kHz, metadata `hasAudio`, a separate per-viewer audio element with volume/mute, and a video-only fallback when the picker has no audio track.

## [0.3.0] - 2026-12-14

### Added

- Built-in notification sounds for chat messages, participants joining/leaving and screen sharing, using WebAudio (not Windows sounds).
- Sound settings: master switch, volume, per-event toggles, chat-only-when-closed and preview buttons.
- Custom per-event sounds: import a local audio file (up to 1 MB / 10 seconds), preview, replace and reset. Files stay in `zhako-data/sounds/` and are never sent to peers.
- Local storage foundation: `app_paths`, bounded blob/sound storage and JSONL room history commands next to the portable exe.
- Soundboard «Мои звуки»: local `user-sounds/` library, add/rename/delete, Play to all participants, separate audio stream, Stop, volume and 2-second rate limit.
- Recent rooms on the join screen and shared room names with last-write-wins updates, header title and persistent recent list.

### QA

- Verified portable move/read-only fallback, 8-participant chat with attachment/avatar/screen sharing, and a clean local Defender scan of the final exe.
- Local chat history per room in SQLite next to the portable exe: 50/100/200/500/1000 MiB or unlimited, retention 0/7/30/90/365 days, separate text/attachment usage, paged loading, history divider, clear room/all with confirmation and VACUUM.
- One-time JSONL → SQLite history migration with `.migrated` backups.
- History keeps image attachments in `attachments/<sha256>` and restores them after restart; image pixel headers are checked before decode.
- Image and GIF attachments in chat: one file up to 5 MB, PNG/JPEG/WebP/GIF magic-byte validation, static resize to WebP, thumbnail, loading/error states and fullscreen lightbox.
- Attachment sending progress with cancel/retry; GIF pause/play and `prefers-reduced-motion` support.
- Emoji picker in chat: local ~250 emoji, RU/EN search, recents, keyboard navigation.
- Safe chat links: only `http`/`https`, rendered without HTML, opened in the system browser via the Tauri opener plugin.
- Profile avatars: local PNG/JPEG/WebP upload, square crop to 128×128 WebP, live WebRTC broadcast and fallback to colored initials.
- New geometric parrot logo for the app icon, window icon and join screen.

### Fixed

- Chat image and GIF previews were blocked by CSP; `img-src` now allows `blob:`.

## [0.2.1] - 2026-12-13

### Added

- Screen sharing (video only): one presenter, separate metadata-tagged stream, 16:9 stage, participant strip, late-join replay and stop/leave cleanup.
- Fullscreen stage with double-click, Escape and a dedicated exit control. Video keeps its aspect ratio without distortion.
- Per-peer screen stats: resolution, frame rate and video bitrate.
- System audio is intentionally not included yet; it is the next stage.

## [0.2.0] - 2026-12-13

### Added

- Ephemeral peer-to-peer text chat for the current room session, with unread badges and a rate limit. No history is stored or sent to late joiners.
- Chat panel with participant avatars, timestamps, Enter/Shift+Enter, unread counter and safe plain-text rendering.

## [0.1.2] - 2026-12-13

### Changed

- Nostr relay pool expanded to eight working relays with redundancy six.

### Fixed

- Stale signaling subscriptions are refreshed when a client is alone, so late joiners become visible again.
- Room codes are normalized once and used for both the signaling password and room id.

## [0.1.1] - 2026-12-13

### Added

- User display names, persisted locally and shared with room participants.
- Deterministic colored avatars with initials.
- RNNoise WASM "enhanced" noise suppression mode with fallback to standard.
- Pinned Nostr relay list for more reliable cross-network signaling.

### Fixed

- Device settings are restored before the microphone stream starts.
- Join timeout and ICE connection watchdog.
- Consistent LF line endings for CI formatting checks.

## [0.1.0] — 2026-12-10

First MVP.

### Added

- Serverless peer-to-peer voice rooms for up to 8 people (WebRTC mesh).
- Room codes with automatic formatting and deep links (`zhako://join/...`).
- Portable Windows build: a single executable, no installation, settings next to the exe when writable.
- Push-to-talk with a configurable global shortcut.
- Microphone and speaker selection, including hot-switching during a call.
- Per-peer connection diagnostics: RTT, packet loss, jitter, bitrate, link quality.
- One-click diagnostics JSON with relay and ICE candidate details for network troubleshooting.
- Speaking indicator, mute state synchronization, participant roster.
- Reconnect handling for network changes.
- SAS emoji and room seal for out-of-band identity verification.
- Russian UI, dark minimal design, local fonts, no external assets.
- CI for Windows builds, checks, tests and the 9 MB size budget.

### Fixed

- Restored microphone and output devices are now applied on startup instead of being overwritten by empty values.
- Repository line endings are pinned to LF so the Windows CI formatting check is stable.
