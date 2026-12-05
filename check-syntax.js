const fs = require('node:fs'),
  { spawnSync } = require('node:child_process');
for (const f of fs.readdirSync(__dirname).filter((n) => /\.(js|cjs)$/.test(n))) {
  const r = spawnSync(process.execPath, ['--check', f], { stdio: 'inherit', cwd: __dirname });
  if (r.status !== 0) process.exit(r.status || 1);
}
console.log('JavaScript syntax checks passed');
