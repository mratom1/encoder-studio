const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const { tools, run, probe, build, audioOptions } = require('./engine');
const cpu = (c) => (c === 'h264' ? 'libx264' : 'libx265');
function options(d, encoder, attempt = 0, bitrate = 0) {
  return require('./native-core').request('options', { settings: d, encoder, attempt, bitrate });
}
async function detect(codec, h = {}) {
  let { ff } = tools(),
    c = codec === 'h264' ? 'h264' : 'hevc',
    out = [];
  for (let suffix of ['nvenc', 'amf', 'qsv']) {
    let enc = c + '_' + suffix;
    try {
      await run(
        ff,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=s=128x128:r=25:d=0.12',
          ...options({ codec: c, mode: 'quality' }, enc),
          '-f',
          'null',
          os.devNull,
        ],
        { ...h, progress: undefined },
      );
      out.push(enc);
    } catch (e) {
      if (h.cancelled?.()) throw e;
    }
  }
  return out;
}
function plan(d, m) {
  const video = m.streams.find((stream) => stream.codec_type === 'video');
  if (!video) throw Error('No video stream');
  return require('./native-core').request('plan', {
    width: video.width,
    height: video.height,
    duration: d.meta.duration,
    bytes: d.meta.bytes,
    audioRate: d.meta.audioRate || 0,
    videoRate: Number(video.bit_rate) || null,
    frameRate: String(video.avg_frame_rate || '25/1'),
    mode: d.mode,
    targetMb: Number(d.target) || null,
  });
}
async function sample(d, h) {
  let { ff } = tools(),
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ves-test-'));
  try {
    let start = Math.max(
        0,
        Math.min(Number(d.time) || 0, d.meta.duration - Math.min(10, d.meta.duration)),
      ),
      duration = Math.min(10, d.meta.duration - start);
    let job = {
      ...d,
      time: 0,
      watermarkOffset: start,
      watermarkDuration: d.meta.duration,
      meta: { ...d.meta, duration },
      cues: d.cues
        .filter((c) => c.end > start && c.start < start + duration)
        .map((c) => ({
          ...c,
          start: Math.max(0, c.start - start),
          end: Math.min(duration, c.end - start),
        })),
    };
    job.tracks = (d.tracks || []).map((t) => ({
      ...t,
      cues: require('./subtitle-tools').clip(t.cues, start, duration),
    }));
    let overlay = await require('./overlay').prepare(job, tmp, h.raster, false, h.cancelled);
    let b = build(job, tmp, overlay);
    b.args.unshift('-ss', String(start));
    let enc = d.mode === 'lossless' ? cpu(d.codec) : d.encoder || cpu(d.codec);
    let cap = d.mode === 'source' ? d.meta.bytes : d.mode === 'target' ? d.target * 1e6 : null;
    let rate = cap ? Math.floor(((cap * 8) / d.meta.duration) * 0.96 - d.meta.audioRate) : 0;
    if (cap && rate < 30000) throw Error('Size limit too small');
    let file = path.join(tmp, 'sample.mp4'),
      t = Date.now();
    await run(
      ff,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-filter_complex_threads',
        '1',
        ...b.args,
        '-filter_complex',
        b.graph,
        '-map',
        b.out,
        ...options(d, enc, 0, rate),
        '-map',
        '0:a?',
        ...audioOptions(await probe(d.video)),
        '-t',
        String(duration),
        '-movflags',
        '+faststart',
        file,
      ],
      { cwd: tmp, onProcess: h.onProcess, cancelled: h.cancelled },
    );
    let seconds = Math.max(0.001, (Date.now() - t) / 1000),
      bytes = fs.statSync(file).size;
    let dest = d.testOutput;
    if (fs.existsSync(dest)) throw Error('Test output already exists');
    fs.copyFileSync(file, dest, fs.constants.COPYFILE_EXCL);
    return {
      duration,
      seconds,
      bytes,
      estimatedBytes: (bytes / duration) * d.meta.duration,
      estimatedSeconds: (seconds / duration) * d.meta.duration,
      encoder: enc,
      path: dest,
    };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
module.exports = { options, detect, plan, sample };
