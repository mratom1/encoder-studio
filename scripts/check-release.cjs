const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const pkg = require('../package.json');
const config = require('../electron-builder.cjs');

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
assert.match(license, new RegExp(`Release version: ${pkg.version.replaceAll('.', '\\.')}`));
assert.match(beforeInstall, new RegExp(`ENCODER STUDIO ${pkg.version.replaceAll('.', '\\.')}`));
console.log(`Release configuration verified: ${pkg.version}`);
