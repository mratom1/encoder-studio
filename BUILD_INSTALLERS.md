# Build installers

Use Node.js 24 and `npm ci`. Tool versions are pinned in package-lock.json.
Build on the target OS:

```sh
npm run dist:win
npm run dist:win:store
npm run dist:mac
npm run dist:linux
```

Windows produces an NSIS x64 installer; `dist:win:store` produces an unsigned AppX package for Microsoft Store submission. macOS produces separate Intel and Apple Silicon DMGs; Linux produces AppImage and Debian x64 packages. Files appear in `dist/`.

Microsoft Store does not accept MSI as the submission package. Reserve the app identity in Partner Center and use the Store publisher certificate/signing flow for the generated AppX/MSIX package. MSI is suitable for direct enterprise distribution, not Store submission.

The GitHub workflow runs syntax, formatting, regression and Electron renderer checks on all four targets before packaging. Main-branch builds upload artifacts. To publish, set package.json/package-lock.json to the release version, update RELEASE_NOTES.md, commit, and push a matching `vX.Y.Z` tag. Publication waits for all platform jobs and includes SHA-256 checksums.

FFmpeg is external by default. ENCODER_FFMPEG_DIR is only for independently reviewed binary distributions with their required third-party notices and source obligations. Do not commit binaries, credentials or certificates.

Current installers are unsigned; macOS builds are not notarized. Release signing requires the owner's Windows signing identity and Apple Developer credentials. The About tab provides an on-demand, read-only check against the public GitHub Releases API; updates are downloaded and installed from the release installer by the user.

The Linux maintainer uses the repository owner's GitHub noreply address; issues are handled through the public repository.
