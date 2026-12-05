# Build installers

Use Node.js 24 and `npm ci`. Tool versions are pinned in package-lock.json.
Build on the target OS:

```sh
npm run dist:win
npm run dist:mac
npm run dist:linux
```

Windows produces NSIS x64; macOS produces separate Intel and Apple Silicon DMGs; Linux produces AppImage and Debian x64 packages. Files appear in `dist/`.

The GitHub workflow runs syntax, formatting, regression and Electron renderer checks on all four targets before packaging. Main-branch builds upload artifacts. To publish, set package.json/package-lock.json to the release version, update RELEASE_NOTES.md, commit, and push a matching `vX.Y.Z` tag. Publication waits for all platform jobs and includes SHA-256 checksums.

FFmpeg is external by default. ENCODER_FFMPEG_DIR is only for independently reviewed binary distributions with their required third-party notices and source obligations. Do not commit binaries, credentials or certificates.

Current installers are unsigned; macOS builds are not notarized. Release signing requires the owner's Windows signing identity and Apple Developer credentials. No automatic updater is configured.

The Linux maintainer uses the repository owner's GitHub noreply address; issues are handled through the public repository.
