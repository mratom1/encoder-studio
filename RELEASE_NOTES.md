## Encoder Studio 6.9.4

- Updates the Windows Store package and desktop installer to version 6.9.4.
- Keeps the Encoder Studio Store tiles and app branding consistent across package scales.
- Displays the application version from the package metadata instead of a separately hard-coded value.

## Encoder Studio 6.9.3

- Replaced the default Electron Store and tile artwork with the official Encoder Studio icon across the Windows APPX package and its scale variants.
- Kept the Store package identity and publisher unchanged.
- Refined studio interface with clearer hierarchy, a useful empty state, consistent controls and keyboard focus indicators.
- Fixed APNG watermark exports that could stall during looping. APNG is normalized into a temporary lossless animation with alpha preserved.
- Pinned build dependencies and added cross-platform regression and Electron UI checks.
- Windows x64 NSIS, macOS Intel/Apple Silicon DMG, Linux x64 AppImage and Debian packages.

FFmpeg/FFprobe and fonts are installed separately. These builds are unsigned and macOS builds are not notarized. Hardware encoder availability varies by system. Review README.md for supported media and verification limits.

All rights reserved. Official installers may be downloaded and run; redistribution requires permission. SHA256SUMS.txt provides installer checksums.
