# Changelog

All notable changes to zhako are documented here.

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
