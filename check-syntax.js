const fs = require('node:fs'),
  { spawnSync } = require('node:child_process');
const files = fs.readdirSync(__dirname).filter((n) => /\.(js|cjs)$/.test(n));
files.push(
  ...fs
    .readdirSync(`${__dirname}/scripts`)
    .filter((n) => /\.(js|cjs)$/.test(n))
    .map((n) => `scripts/${n}`),
);
for (const f of files) {
  const r = spawnSync(process.execPath, ['--check', f], { stdio: 'inherit', cwd: __dirname });
  if (r.status !== 0) process.exit(r.status || 1);
}
console.log('JavaScript syntax checks passed');
