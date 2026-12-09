# Validation — Encoder Studio 6.9.4

## Local Windows checks

- JavaScript syntax and release metadata checks pass.
- Six regression suites pass with real FFmpeg: project manifests and IPC, subtitle dispatch, multilayer composition, source analysis and export, GIF/APNG looping, motion/fades/rotation and decoded-frame hashes.
- Electron launches with context isolation and sandbox enabled. Preload and four inspector tabs work at 1440×940 and 1000×700; screenshots are written to artifacts/.
- Windows NSIS installer builds successfully. Clean-machine installation remains untested.
- Production npm audit reports zero vulnerabilities. The build-only dependency tree has 11 moderate advisories in electron-builder's glob/minimatch chains. A tar override removes the high-severity finding; no unsafe major-version overrides are applied to glob/minimatch.

## Release verification

GitHub Actions runs the same regression suite, renderer checks and native packaging on Windows x64, Linux x64, macOS Intel and Apple Silicon. Consult the release's Actions run for the results for that exact commit. Publication is gated on all four builds passing.

## Limits

Short synthetic fixtures do not establish long-movie performance, every GPU/driver combination, linguistic correctness for every Myanmar font, native dialogs, full batch workflows or clean-machine installation. Subtitle backend tests use simulated raster output; the Electron smoke test covers the interface, not end-to-end media editing. Signing and macOS notarization are not configured.
