const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

function executable() {
  const name = process.platform === 'win32' ? 'encoder-core.exe' : 'encoder-core';
  const packaged = process.resourcesPath && path.join(process.resourcesPath, 'core', name);
  const local = process.env.ENCODER_CORE_PATH || path.join(__dirname, 'vendor', 'core', name);
  const location = packaged && fs.existsSync(packaged) ? packaged : local;
  if (!fs.existsSync(location)) return null;
  return location;
}

function request(command, input) {
  const core = executable();
  if (!core)
    throw Error('Encoder core is missing. Build the Rust core or reinstall Encoder Studio.');
  const result = spawnSync(core, [command], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    windowsHide: true,
    timeout: 10000,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(result.stderr.trim() || 'Encoder core failed');
  return JSON.parse(result.stdout);
}

function mediaProcess(tool, args, options) {
  const core = executable();
  if (!core) return spawn(tool, args, options);
  const directory = path.dirname(path.resolve(tool));
  const name = path.basename(tool).replace(/\.exe$/i, '');
  const child = spawn(core, ['run', directory, name, '--', ...args], {
    ...options,
    detached: process.platform !== 'win32',
  });
  if (process.platform !== 'win32') {
    // Each runner owns a process group; cancellation terminates FFmpeg too.
    child.kill = (signal = 'SIGTERM') => {
      if (!child.pid || child.exitCode !== null || child.signalCode !== null) return false;
      try {
        process.kill(-child.pid, signal);
        return true;
      } catch (error) {
        if (error.code === 'ESRCH') return false;
        throw error;
      }
    };
  }
  return child;
}

module.exports = { request, mediaProcess, executable };
