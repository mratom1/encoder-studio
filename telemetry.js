const { execFile } = require('node:child_process');
function parse(text) {
  const rows = String(text).trim().split(/\r?\n/);
  if (rows.length !== 1) return { usage: null, temp: null };
  const [a, b] = rows[0].split(',').map((s) => s.trim());
  return { usage: /^\d+$/.test(a) ? Number(a) : null, temp: /^\d+$/.test(b) ? Number(b) : null };
}
function readGpu(encoder) {
  const hardware = /_(?:nvenc|qsv|amf)$/.test(encoder || '');
  return new Promise((resolve) => {
    if (!/_nvenc$/.test(encoder || ''))
      return resolve({ usage: null, temp: null, active: hardware });
    execFile(
      'nvidia-smi',
      ['--query-gpu=utilization.gpu,temperature.gpu', '--format=csv,noheader,nounits'],
      { windowsHide: true, timeout: 1500 },
      (e, out) =>
        resolve(
          e ? { usage: null, temp: null, active: hardware } : { ...parse(out), active: hardware },
        ),
    );
  });
}
module.exports = { parse, readGpu };
