# Encoder Studio 6.9.2

A local desktop workspace for video encoding, Myanmar subtitles, animated watermarks, and verified exports.

## Download

Get installers from [GitHub Releases](https://github.com/mratom1/encoder-studio/releases):

| Platform            | Installer             |
| ------------------- | --------------------- |
| Windows x64         | `.exe` (NSIS)         |
| macOS Apple Silicon | `mac-arm64.dmg`       |
| macOS Intel         | `mac-x64.dmg`         |
| Linux x64           | `.AppImage` or `.deb` |

Install FFmpeg and FFprobe separately and make both available on PATH. No Node.js installation is needed for packaged apps. Fonts are selected locally; choose a Unicode Myanmar font when working with Myanmar text.

These initial releases are unsigned and macOS builds are not notarized. OS trust checks may prevent opening them. Hardware encoding depends on local GPU drivers; CPU encoding is available.

## Workspace

- Native video playback with audio, seek, fullscreen and an export-engine frame preview.
- Multiple subtitle tracks, cue editing, Unicode-aware wrapping, timing and per-cue styles.
- Text and image layers, animated GIF/APNG, motion, fades, rotation and opacity.
- Project save/restore, autosave, recent projects, presets, batch queue and export logs.
- Fast metadata checks, sampled Smart verification, full SSIM, or decoded-frame lossless verification.

Verified export accepts unrotated, square-pixel, 8-bit SDR yuv420p inputs. Audio is copied; audio codecs incompatible with MP4 are rejected. Smart verification samples frames and cannot certify every frame. Size-limited exports may retry. Keep original media.

## Development

Requires Node.js 24 and FFmpeg/FFprobe with libx264/libx265.

```sh
npm ci
npm start
npm run check
npm test
npm run test:ui
npm run format:check
```

On headless Linux, run the UI test with `xvfb-run -a npm run test:ui`.

## Code map

| Files                                            | Responsibility                                       |
| ------------------------------------------------ | ---------------------------------------------------- |
| `main.js`, `preload.js`                          | Sandboxed desktop window, file authorization and IPC |
| `renderer.js`, `*-ui.js`                         | Workspace state and editing interactions             |
| `engine.js`, `smart.js`                          | FFmpeg execution, encoding and verification          |
| `overlay.js`, `raster.js`, `watermark-engine.js` | Text rasterization and compositing                   |
| `production.js`, `project-history.js`            | Projects, batch names and recent history             |
| `style.css`, `theme.css`                         | Functional layout and studio appearance              |

See [BUILD_INSTALLERS.md](BUILD_INSTALLERS.md) for release instructions and [TEST_REPORT.md](TEST_REPORT.md) for validation limits.

## License

Copyright 2026 mratom1. All rights reserved. Source is available for inspection, not licensed as open source. Official unmodified installers may be downloaded and run for personal use; redistribution requires permission. See [license.txt](license.txt). Third-party components retain their own licenses.
