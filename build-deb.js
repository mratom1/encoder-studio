if (
  !process.env.ENCODER_MAINTAINER ||
  !/<[^<>\s]+@[^<>\s]+>/.test(process.env.ENCODER_MAINTAINER)
) {
  console.error('Set ENCODER_MAINTAINER to your real Name <email> before making a Debian package.');
  process.exit(1);
}
const r = require('node:child_process').spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  [
    '--yes',
    '--package=electron-builder@26.0.12',
    'electron-builder',
    '--config',
    'electron-builder.cjs',
    '--linux',
    'deb',
    '--x64',
    '--publish',
    'never',
  ],
  { stdio: 'inherit', shell: process.platform === 'win32' },
);
process.exit(r.status ?? 1);
