# Third-party software

Encoder Studio's proprietary terms apply only to Encoder Studio. They do not restrict your rights under the separate licenses below.

## FFmpeg, x264, x265 and zlib

The installer includes FFmpeg and FFprobe as separate executable programs. Encoder Studio communicates with them through command-line arguments and standard streams; it does not link their libraries into the application.

The bundled FFmpeg build includes x264 and x265 and is distributed under GPL version 3 or later. Its license and the dependency licenses are in the installed `ffmpeg/licenses` directory. FFmpeg belongs to its contributors; Encoder Studio does not claim ownership of it.

Exact corresponding source archives and the compilation script are provided as `FFmpeg-corresponding-source.tar.gz` alongside every release at https://github.com/mratom1/encoder-studio/releases. Binary build configuration and versions are included in the installer. The build script pins and verifies source SHA-256 hashes.

These builds provide H.264/H.265 CPU encoding. Hardware encoders requiring external SDKs are not included in this source build. System/GPU drivers are operating-system components and cannot be bundled universally.

## Noto Sans Myanmar

Noto Sans Myanmar is bundled under the SIL Open Font License 1.1. Copyright belongs to The Noto Project Authors. The full license is included in `assets/fonts/OFL.txt`. Source: https://github.com/google/fonts/tree/8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5/ofl/notosansmyanmar.

## Electron

Electron, Chromium and Node.js retain their respective licenses. Their license notices are included in the installer distribution.
