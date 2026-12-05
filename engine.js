const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { mediaProcess } = require('./native-core');
const { spawnSync } = require('node:child_process');
function resolveTool(name) {
  const exe = name + (process.platform === 'win32' ? '.exe' : '');
  const candidates = [];
  for (const raw of [process.env[name.toUpperCase()], process.env.FFMPEG, process.env.FFPROBE]) {
    if (!raw) continue;
    const p = raw.trim().replace(/^"|"$/g, '');
    if (fs.existsSync(p) && fs.statSync(p).isDirectory())
      candidates.push(path.join(p, exe), path.join(p, 'bin', exe));
    else if (path.basename(p).toLowerCase() === exe.toLowerCase()) candidates.push(p);
    else candidates.push(path.join(path.dirname(p), exe));
  }
  if (process.resourcesPath)
    candidates.push(
      path.join(process.resourcesPath, 'ffmpeg', exe),
      path.join(process.resourcesPath, 'ffmpeg', 'bin', exe),
    );
  candidates.push(
    path.join(__dirname, 'vendor', 'ffmpeg', exe),
    path.join(__dirname, exe),
    path.join(__dirname, 'bin', exe),
  );
  candidates.push(
    ...(process.env.PATH || '')
      .split(path.delimiter)
      .filter(Boolean)
      .map((directory) => path.join(directory, exe)),
  );
  if (process.platform !== 'win32')
    candidates.push(
      path.join('/opt/homebrew/bin', exe),
      path.join('/usr/local/bin', exe),
      path.join('/usr/bin', exe),
    );
  if (process.platform === 'win32') candidates.push(path.join('C:\\ffmpeg', 'bin', exe));
  for (const p of [...new Set(candidates)]) {
    const r = spawnSync(p, ['-version'], { windowsHide: true, timeout: 5000, encoding: 'utf8' });
    if (r.status === 0 && r.stdout.startsWith(name + ' version')) return p;
  }
  throw Error(name + ' executable not found. Install FFmpeg and add its bin folder to PATH.');
}
let ff, fp;
function tools() {
  if (!ff) ff = resolveTool('ffmpeg');
  if (!fp) fp = resolveTool('ffprobe');
  return { ff, fp };
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    if (opts.cancelled?.()) return reject(Error('Cancelled'));
    const p = mediaProcess(cmd, args, {
      cwd: opts.cwd,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    opts.onProcess?.(p);
    // Preparation subprocesses also need cancellation when no process hook is supplied.
    const cancellationTimer = opts.cancelled
      ? setInterval(() => {
          if (opts.cancelled()) p.kill('SIGKILL');
        }, 100)
      : null;
    p.once('close', () => clearInterval(cancellationTimer));
    p.once('error', () => clearInterval(cancellationTimer));
    let chunks = [],
      err = '',
      pending = '',
      stats = {};
    p.stdout.on('data', (b) => {
      if (opts.progress) {
        pending += b.toString();
        let lines = pending.split('\n');
        pending = lines.pop();
        for (const line of lines) {
          const i = line.indexOf('=');
          if (i < 0) continue;
          const k = line.slice(0, i),
            val = line.slice(i + 1).trim();
          stats[k] = val;
          if (k === 'progress') {
            const t = Number(stats.out_time_us) / 1e6;
            if (Number.isFinite(t))
              opts.progress(t, {
                fps: parseFloat(stats.fps),
                speed: parseFloat(stats.speed),
                bytes: Number(stats.total_size),
              });
            stats = {};
          }
        }
      } else chunks.push(b);
    });
    p.stderr.on('data', (b) => {
      err = (err + b.toString()).slice(-16000);
    });
    p.on('error', reject);
    p.on('close', (code) =>
      opts.cancelled?.()
        ? reject(Error('Cancelled'))
        : code === 0
          ? resolve(Buffer.concat(chunks))
          : reject(Error(err || `Process exited ${code}`)),
    );
  });
}
async function probe(p, opts = {}) {
  tools();
  let m = JSON.parse(
    (
      await run(fp, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p], {
        ...opts,
        progress: undefined,
      })
    ).toString(),
  );
  if (/^(gif|apng)$/.test(m.format?.format_name || '') && !(Number(m.format.duration) > 0)) {
    let a = JSON.parse(
      (
        await run(
          fp,
          [
            '-v',
            'error',
            '-ignore_loop',
            '1',
            '-select_streams',
            'v:0',
            '-show_entries',
            'packet=pts_time,duration_time',
            '-of',
            'json',
            p,
          ],
          { ...opts, progress: undefined },
        )
      ).toString(),
    );
    let duration = (a.packets || []).reduce(
      (max, x) => Math.max(max, (Number(x.pts_time) || 0) + (Number(x.duration_time) || 0)),
      0,
    );
    if (duration > 0) m.format.duration = String(duration);
  }
  return m;
}
const time = (s) => {
  let n = Math.max(0, Math.round(s * 100));
  return `${Math.floor(n / 360000)}:${String(Math.floor(n / 6000) % 60).padStart(2, '0')}:${String(Math.floor(n / 100) % 60).padStart(2, '0')}.${String(n % 100).padStart(2, '0')}`;
};
function parseSrt(s) {
  return s
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .split(/\n\s*\n/)
    .flatMap((b) => {
      let m = b.match(/(\d+:\d+:\d+[,.]\d+)\s*-->\s*(\d+:\d+:\d+[,.]\d+)[^\n]*\n([\s\S]*)/);
      if (!m) return [];
      const t = (x) =>
        x
          .replace(',', '.')
          .split(':')
          .reduce((a, v) => a * 60 + Number(v), 0);
      return [{ start: t(m[1]), end: t(m[2]), text: m[3].trim().replace(/<[^>]*>/g, '') }];
    });
}
function build(d, tmp, overlay) {
  const args = ['-i', d.video];
  let graph = '[0:v:0]setsar=1[v0]',
    out = '[v0]',
    idx = 1;
  if (overlay?.file) {
    if (overlay.concat) args.push('-f', 'concat', '-safe', '0');
    args.push('-i', overlay.file);
    graph += `;${out}[${idx++}:v]overlay=0:0:eof_action=repeat:shortest=${overlay.concat ? 1 : 0}:format=auto[vtext]`;
    out = '[vtext]';
  }
  for (const logo of [
    d.logo,
    ...Object.keys(d.extra || {})
      .filter((k) => d.extra[k] === 'logo')
      .map((k) => d[k]),
  ]) {
    if (!logo.enabled || !logo.path || require('./watermark').dynamic(logo)) continue;
    args.push('-i', logo.path);
    let width = Math.max(2, Math.round((logo.width * d.meta.w) / 2) * 2),
      height =
        logo.ratioLock === false ? Math.max(2, Math.round((logo.height * d.meta.h) / 2) * 2) : -1,
      x = Math.round(logo.x * d.meta.w),
      y = Math.round(logo.y * d.meta.h),
      label = 'logo' + idx,
      next = 'image' + idx;
    graph += `;[${idx++}:v:0]scale=${width}:${height},format=rgba,colorchannelmixer=aa=${logo.opacity / 100}[${label}];${out}[${label}]overlay=x=${x}-w/2:y=${y}-h/2:eof_action=repeat:format=auto[${next}]`;
    out = `[${next}]`;
  }
  let adv = require('./watermark-engine').append(d, { args, graph, out }, overlay);
  graph = adv.graph;
  out = adv.out;
  graph += `;${out}format=yuv420p[render]`;
  return { args, graph, out: '[render]' };
}
function temp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'ves-'));
}
const base = ['-hide_banner', '-loglevel', 'error', '-y', '-filter_complex_threads', '1'];
// Always produce a broadly compatible AAC track. Copying an otherwise valid
// source track can still leave audio silent in Windows players when the source
// codec/profile is not supported by the MP4 playback stack.
function audioOptions(source) {
  const audio = (source?.streams || []).filter((s) => s.codec_type === 'audio');
  if (!audio.length) return ['-an'];
  // The bundled AAC encoder is intentionally conservative about multichannel
  // layouts. Downmixing to stereo keeps every export playable instead of
  // failing at the first audio frame on 5.1/7.1 sources.
  return ['-c:a', 'aac', '-b:a', '192k', '-ac', '2'];
}
async function preview(d, onProcess, raster) {
  tools();
  let tmp = temp();
  try {
    d = { ...d, time: Math.max(0, Math.min(d.time, d.meta.duration - 0.05)) };
    let overlay = await require('./overlay').prepare(d, tmp, raster, true);
    let b = build(d, tmp, overlay);
    b.args.splice(0, 0, '-ss', String(d.time));
    return await run(
      ff,
      [
        ...base,
        ...b.args,
        '-filter_complex',
        b.graph + ';[render]scale=960:-2[p]',
        '-map',
        '[p]',
        '-frames:v',
        '1',
        '-an',
        '-f',
        'image2pipe',
        '-vcodec',
        'png',
        'pipe:1',
      ],
      { cwd: tmp, onProcess },
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
// Seek to distributed timestamps; compare the fully composited reference, not the unstyled source.
async function smartVerify(d, candidate, tmp, hooks, checked) {
  const count = Math.min(24, Math.max(1, Math.floor(d.meta.duration * 2)));
  const vals = [];
  for (let i = 0; i < count; i++) {
    checked();
    const t = (d.meta.duration * (i + 0.5)) / count;
    hooks.progress?.({
      label: 'Smart SSIM sampling ' + (i + 1) + '/' + count,
      percent: (i / count) * 100,
    });
    const dir = fs.mkdtempSync(path.join(tmp, 'sample-'));
    try {
      const overlay = await require('./overlay').prepare(
        { ...d, time: t },
        dir,
        hooks.raster,
        true,
        hooks.cancelled,
      );
      const b = build(d, dir, overlay);
      const idx = b.args.filter((x) => x === '-i').length;
      const args = [
        ...base,
        '-ss',
        String(t),
        ...b.args,
        '-ss',
        String(t),
        '-i',
        candidate,
        '-filter_complex',
        b.graph +
          `;[render]setpts=PTS-STARTPTS[r];[${idx}:v:0]format=yuv420p,setpts=PTS-STARTPTS[c];[r][c]ssim=stats_file=sample.log:shortest=1[m]`,
        '-map',
        '[m]',
        '-frames:v',
        '1',
        '-an',
        '-f',
        'null',
        os.devNull,
      ];
      await run(ff, args, { cwd: dir, onProcess: hooks.onProcess, cancelled: hooks.cancelled });
      checked();
      const m = fs.readFileSync(path.join(dir, 'sample.log'), 'utf8').match(/All:([0-9.]+)/);
      if (!m) throw Error('Missing sampled SSIM result');
      vals.push(Number(m[1]));
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length,
    worst = Math.min(...vals);
  if (mean < 0.99 || worst < 0.97)
    throw Error(`Sampled verification failed: mean ${mean.toFixed(5)}, worst ${worst.toFixed(5)}`);
  return `Sampled SSIM mean ${mean.toFixed(5)}, worst ${worst.toFixed(5)} (${vals.length} sampled frames; not full verification)`;
}
async function encode(d, hooks = {}) {
  if (d.verification === 'lossless') d = { ...d, mode: 'lossless' };
  tools();
  let tmp = temp(),
    candidate = path.join(path.dirname(d.output), `.ves-${Date.now()}.mp4`);
  let cap =
    d.mode === 'source' ? d.meta.bytes : d.mode === 'target' ? Math.floor(d.target * 1e6) : null;
  let bitrate = cap ? Math.floor(((cap * 8) / d.meta.duration) * 0.96 - d.meta.audioRate) : 0;
  let last = '';
  const codec = d.codec === 'h264' ? 'h264' : 'hevc',
    cpu = codec === 'h264' ? 'libx264' : 'libx265';
  let modes =
    d.mode === 'lossless'
      ? [cpu]
      : d.gpu
        ? [...(d.encoder ? [d.encoder] : [codec + '_nvenc']), cpu]
        : [cpu];
  const checked = () => {
    if (hooks.cancelled?.()) throw Error('Cancelled');
  };
  const call = async (args, label) => {
    checked();
    hooks.progress?.({ label, percent: 0 });
    let r = await run(ff, [...base, ...args], {
      cwd: tmp,
      onProcess: hooks.onProcess,
      cancelled: hooks.cancelled,
      progress: (s, m) => {
        const encoding = label.startsWith('Encoding ');
        const metrics = {};
        if (encoding) {
          if (m.speed > 0) {
            metrics.speed = m.speed;
            metrics.eta = Math.max(0, (d.meta.duration - s) / m.speed);
          }
          if (m.fps >= 0) metrics.fps = m.fps;
          if (s > 0 && m.bytes > 0) metrics.estimatedBytes = (m.bytes * d.meta.duration) / s;
        }
        hooks.progress?.({
          label,
          percent: Math.max(0, Math.min(99, (s / d.meta.duration) * 100)),
          metrics,
        });
      },
    });
    checked();
    return r;
  };
  try {
    checked();
    let source = await probe(d.video, hooks),
      v = source.streams.find((s) => s.codec_type === 'video');
    if (
      v.pix_fmt !== 'yuv420p' ||
      ['smpte2084', 'arib-std-b67'].includes(v.color_transfer) ||
      (v.sample_aspect_ratio && !['1:1', '0:1'].includes(v.sample_aspect_ratio)) ||
      v.side_data_list?.some((s) => s.rotation)
    )
      throw Error('Verified export supports unrotated square-pixel 8-bit SDR yuv420p only.');
    if (cap && bitrate < 30000) throw Error('Size limit too small');
    let overlay = await require('./overlay').prepare(
      d,
      tmp,
      hooks.raster,
      false,
      hooks.cancelled,
      (p) => hooks.progress?.({ label: 'Rendering text overlays', percent: p }),
    );
    checked();
    let b = build(d, tmp, overlay);
    for (let enc of modes) {
      for (let attempt = 0; attempt < (cap ? 3 : 1); attempt++) {
        checked();
        let opts = require('./smart').options(d, enc, attempt, cap ? bitrate : 0);
        try {
          await call(
            [
              ...b.args,
              '-filter_complex',
              b.graph,
              '-map',
              b.out,
              ...opts,
              '-map',
              '0:a?',
              ...audioOptions(source),
              '-movflags',
              '+faststart',
              '-progress',
              'pipe:1',
              candidate,
            ],
            'Encoding ' + enc,
          );
          let size = fs.statSync(candidate).size;
          if (cap && size > cap) {
            bitrate = Math.floor(((bitrate * cap) / size) * 0.96);
            last = 'Size limit exceeded';
            continue;
          }
          checked();
          let out = await probe(candidate, hooks),
            ov = out.streams.find((s) => s.codec_type === 'video');
          if (ov.width !== d.meta.w || ov.height !== d.meta.h) throw Error('Resolution mismatch');
          if (
            out.streams.filter((s) => s.codec_type === 'audio').length !==
            source.streams.filter((s) => s.codec_type === 'audio').length
          )
            throw Error('Audio count mismatch');
          const actualDuration = Number(ov.duration || out.format.duration);
          const fps = String(v.avg_frame_rate || '0/1')
            .split('/')
            .map(Number);
          const tolerance = Math.max(0.15, 2 / (fps[0] / fps[1] || 24));
          if (
            !Number.isFinite(actualDuration) ||
            Math.abs(actualDuration - d.meta.duration) > tolerance
          )
            throw Error('Duration mismatch: ' + actualDuration + ' vs ' + d.meta.duration);
          let report = '';
          if (d.mode === 'lossless') {
            await call(
              [
                ...b.args,
                '-filter_complex',
                b.graph,
                '-map',
                b.out,
                '-an',
                '-fps_mode',
                'passthrough',
                '-f',
                'framehash',
                '-hash',
                'sha256',
                '-progress',
                'pipe:1',
                'ref.hash',
              ],
              'Reference hashes',
            );
            await call(
              [
                '-i',
                candidate,
                '-map',
                '0:v:0',
                '-an',
                '-fps_mode',
                'passthrough',
                '-f',
                'framehash',
                '-hash',
                'sha256',
                '-progress',
                'pipe:1',
                'out.hash',
              ],
              'Output hashes',
            );
            let read = (n) =>
              fs
                .readFileSync(path.join(tmp, n), 'utf8')
                .split('\n')
                .filter((x) => x && !x.startsWith('#'))
                .map((x) => x.split(',').pop().trim());
            let a = read('ref.hash'),
              c = read('out.hash');
            if (!a.length || a.length !== c.length || a.some((x, i) => x !== c[i]))
              throw Error('Lossless hash comparison failed');
            report = `Exact decoded frame match (${a.length} frames)`;
          } else if (d.verification === 'smart') {
            report = await smartVerify(d, candidate, tmp, hooks, checked);
          } else if (d.verification === 'full') {
            let idx = b.args.filter((x) => x === '-i').length;
            let graph =
              b.graph +
              `;[render]settb=1/1000,setpts=N[ref];[${idx}:v]format=yuv420p,settb=1/1000,setpts=N[dec];[ref][dec]ssim=stats_file=ssim.log:shortest=1:repeatlast=0[m]`;
            await call(
              [
                ...b.args,
                '-i',
                candidate,
                '-filter_complex',
                graph,
                '-map',
                '[m]',
                '-an',
                '-fps_mode',
                'passthrough',
                '-f',
                'null',
                '-progress',
                'pipe:1',
                os.devNull,
              ],
              'Verifying SSIM',
            );
            let vals = [
              ...fs.readFileSync(path.join(tmp, 'ssim.log'), 'utf8').matchAll(/All:([0-9.]+)/g),
            ].map((m) => Number(m[1]));
            let mean = vals.reduce((a, b) => a + b, 0) / vals.length,
              worst = vals.reduce((a, b) => Math.min(a, b), 1);
            let count = async (p) =>
              Number(
                (
                  await run(
                    fp,
                    [
                      '-v',
                      'error',
                      '-count_frames',
                      '-select_streams',
                      'v:0',
                      '-show_entries',
                      'stream=nb_read_frames',
                      '-of',
                      'csv=p=0',
                      p,
                    ],
                    { ...hooks, progress: undefined },
                  )
                )
                  .toString()
                  .trim(),
              );
            if (
              !vals.length ||
              vals.length !== (await count(d.video)) ||
              vals.length !== (await count(candidate)) ||
              mean < 0.99 ||
              worst < 0.97
            )
              throw Error(
                `Verification failed: SSIM ${mean.toFixed(5)}, worst ${worst.toFixed(5)}`,
              );
            report = `SSIM mean ${mean.toFixed(5)}, worst ${worst.toFixed(5)} (${vals.length} frames)`;
          } else {
            report = `Fast checks passed: ${ov.width} × ${ov.height}, ${actualDuration.toFixed(2)} s, ${(size / 1e6).toFixed(2)} MB. SSIM not measured.`;
          }
          checked();
          if (fs.existsSync(d.output)) throw Error('Output already exists; choose a new filename');
          fs.renameSync(candidate, d.output);
          return { size, report, encoder: enc };
        } catch (e) {
          last = e.message;
          checked();
          if (!cap || attempt === 2) break;
        }
      }
    }
    throw Error('No output published. ' + last);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.rmSync(candidate, { force: true });
  }
}
module.exports = { tools, run, probe, parseSrt, build, preview, encode, audioOptions };
