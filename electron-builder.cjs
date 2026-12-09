const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
fs.writeFileSync(
  path.join(root, 'installer-notice.txt'),
  fs.readFileSync(path.join(root, 'license.txt'), 'utf8') +
    '\n\n' +
    fs.readFileSync(path.join(root, 'before_install.txt'), 'utf8'),
);
const extra = [
  { from: 'license.txt', to: 'license.txt' },
  { from: 'before_install.txt', to: 'before_install.txt' },
  { from: 'THIRD_PARTY_NOTICES.md', to: 'THIRD_PARTY_NOTICES.md' },
  {
    from: `native/target/release/encoder-core${process.platform === 'win32' ? '.exe' : ''}`,
    to: `core/encoder-core${process.platform === 'win32' ? '.exe' : ''}`,
  },
];
// Optional external tool distribution. Supply the correctly licensed binary
// pair and required notices/source materials for the selected target first.
{
  const dir = path.resolve(process.env.ENCODER_FFMPEG_DIR || path.join(root, 'vendor', 'ffmpeg'));
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
    throw Error('Build the bundled media tools with scripts/build-ffmpeg.sh before packaging');
  extra.push({ from: dir, to: 'ffmpeg' });
}
module.exports = {
  // Keep the desktop installer identity aligned with the Microsoft Store package.
  appId: 'Mr.Atom.EncoderStudio',
  productName: 'Encoder Studio',
  // Use the full-resolution source so electron-builder generates crisp
  // multi-size Windows shortcut icons instead of reusing a single 32px layer.
  icon: path.join(root, 'assets', 'icon.png'),
  ...(process.env.ELECTRON_DIST ? { electronDist: process.env.ELECTRON_DIST } : {}),
  directories: { output: process.env.ENCODER_DIST_DIR || 'dist' },
  asar: true,
  files: [
    '*.js',
    '*.html',
    '*.css',
    'assets/**',
    'package.json',
    'README.md',
    'PRIVACY.md',
    '!*-test.js',
    '!check-syntax.js',
    '!build-deb.js',
  ],
  extraResources: extra,
  artifactName: 'EncoderStudio-${version}-${os}-${arch}.${ext}',
  win: { target: [{ target: 'nsis', arch: ['x64'] }] },
  appx: {
    // electron-builder uses build/appx assets when present; these files are
    // required by scripts/check-appx-assets.cjs to prevent sample-icon fallback.
    identityName: 'Mr.Atom.EncoderStudio',
    applicationId: 'EncoderStudio',
    displayName: 'Encoder Studio',
    // Microsoft Store publisher display name must match the Partner Center account.
    publisherDisplayName: 'Mr. Atom',
    publisher: 'CN=44561569-28F6-4FCB-9F86-9A2F3822E5FF',
    backgroundColor: '#101116',
    languages: ['en-US'],
    showNameOnTiles: false,
  },
  nsis: {
    oneClick: false,
    // Keep the EXE install location aligned with the existing Store/desktop
    // shortcut under Program Files, so upgrades refresh the same shortcut.
    // Show the standard install-mode page so users can choose per-user or
    // per-machine installation. Keep per-machine selected by default for
    // upgrades, while preserving the original choice flow.
    perMachine: false,
    selectPerMachineByDefault: true,
    allowToChangeInstallationDirectory: true,
    license: 'installer-notice.txt',
    createDesktopShortcut: true,
    createStartMenuShortcut: true,
    shortcutName: 'Encoder Studio',
  },
  mac: { target: ['dmg'], category: 'public.app-category.video', hardenedRuntime: true },
  dmg: {
    contents: [
      { x: 130, y: 160, type: 'file' },
      { x: 410, y: 160, type: 'link', path: '/Applications' },
      { x: 130, y: 300, type: 'file', path: path.join(root, 'license.txt') },
      { x: 410, y: 300, type: 'file', path: path.join(root, 'before_install.txt') },
    ],
  },
  linux: {
    target: ['AppImage', 'deb'],
    category: 'AudioVideo',
    maintainer: 'mratom1 <mratom1@users.noreply.github.com>',
  },
  publish: null,
};
