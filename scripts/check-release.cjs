const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pkg = require('../package.json');
const config = require('../electron-builder.cjs');
const nativePackage = fs.readFileSync(path.join(__dirname, '..', 'native', 'Cargo.toml'), 'utf8');
const nativeLock = fs.readFileSync(path.join(__dirname, '..', 'native', 'Cargo.lock'), 'utf8');

assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
if (process.env.GITHUB_REF_TYPE === 'tag') {
  assert.equal(process.env.GITHUB_REF_NAME, `v${pkg.version}`, 'Tag must match package version');
}
for (const file of config.files.filter((name) => !name.includes('*') && !name.startsWith('!'))) {
  assert.ok(fs.existsSync(path.join(__dirname, '..', file)), `Missing packaged file: ${file}`);
}
assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'license.txt'), 'utf8'), /DRAFT/);
const license = fs.readFileSync(path.join(__dirname, '..', 'license.txt'), 'utf8');
const beforeInstall = fs.readFileSync(path.join(__dirname, '..', 'before_install.txt'), 'utf8');
const escapedVersion = pkg.version.replaceAll('.', '\\.');
assert.match(nativePackage, new RegExp(`^version = "${escapedVersion}"$`, 'm'));
assert.ok(nativeLock.includes(`name = "encoder-core"\nversion = "${pkg.version}"`));
assert.doesNotMatch(
  `${license}\n${beforeInstall}`,
  /Release version:|ENCODER STUDIO \d+\.\d+\.\d+/,
);
console.log(`Release configuration verified: ${pkg.version}`);
