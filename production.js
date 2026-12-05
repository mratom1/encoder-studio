/* Portable project manifests. Source assets stay at their original paths. */
const fs = require('node:fs'),
  path = require('node:path');
const videoExt = new Set(['.mp4', '.mkv', '.mov', '.avi', '.webm']);
const imageExt = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.apng']);
const fontExt = new Set(['.ttf', '.otf']);
function clean(d) {
  if (!d || typeof d !== 'object') throw Error('Invalid project');
  let p = JSON.parse(JSON.stringify(d));
  delete p.output;
  delete p.testOutput;
  delete p.encoder;
  delete p.recommendedQuality;
  delete p.watermarkOffset;
  delete p.watermarkDuration;
  delete p.meta;
  if (
    !p.extra ||
    typeof p.extra !== 'object' ||
    Array.isArray(p.extra) ||
    !p.sub ||
    !p.logo ||
    !p.text ||
    !Array.isArray(p.cues) ||
    !Array.isArray(p.tracks)
  )
    throw Error('Invalid project structure');
  for (const [k, v] of Object.entries(p.extra)) {
    if (!/^layer_[a-zA-Z0-9_-]+$/.test(k) || !['logo', 'text'].includes(v) || !p[k])
      throw Error('Invalid layer identifier');
  }
  for (const k of Object.keys(p)) {
    if (
      ![
        'video',
        'nameMode',
        'cues',
        'sub',
        'text',
        'logo',
        'mode',
        'verification',
        'target',
        'codec',
        'gpu',
        'autoQuality',
        'time',
        'extra',
        'tracks',
      ].includes(k) &&
      !Object.hasOwn(p.extra, k)
    )
      delete p[k];
  }
  return p;
}
function assets(p) {
  let a = [];
  const add = (v, ext) => {
    if (!v) return;
    if (typeof v !== 'string' || !path.isAbsolute(v) || !ext.has(path.extname(v).toLowerCase()))
      throw Error('Invalid asset path: ' + String(v));
    a.push(v);
  };
  add(p.video, videoExt);
  for (const k of ['sub', 'logo', 'text', ...Object.keys(p.extra || {})]) {
    let l = p[k];
    add(l.fontPath, fontExt);
    if (k === 'logo' || p.extra[k] === 'logo') add(l.path, imageExt);
  }
  for (const t of [{ style: p.sub, cues: p.cues }, ...p.tracks]) {
    add(t.style.fontPath, fontExt);
    for (const c of t.cues) add(c.style?.fontPath, fontExt);
  }
  return [...new Set(a)];
}
function manifest(d) {
  return { format: 'encoder-studio-project', schema: 1, project: clean(d) };
}
function readManifest(m) {
  if (m?.format !== 'encoder-studio-project' || m.schema !== 1)
    throw Error('Unsupported project file');
  let p = clean(m.project);
  assets(p);
  return p;
}
function matchingSrt(video) {
  let dir = path.dirname(video),
    name = path.parse(video).name.toLowerCase();
  return (
    fs
      .readdirSync(dir, { withFileTypes: true })
      .filter(
        (x) =>
          x.isFile() &&
          path.extname(x.name).toLowerCase() === '.srt' &&
          path.parse(x.name).name.toLowerCase() === name,
      )
      .map((x) => path.join(dir, x.name))
      .sort()[0] || null
  );
}
function outputName(dir, video, mode = 'default', reserved = new Set()) {
  let stem = path.parse(video).name + (mode === 'original' ? '' : '_encoded');
  for (let i = 0; i < 10000; i++) {
    let p = path.join(dir, stem + (i ? `_${i + 1}` : '') + '.mp4');
    if (
      !fs.existsSync(p) &&
      !reserved.has(p.toLowerCase()) &&
      path.resolve(p).toLowerCase() !== path.resolve(video).toLowerCase()
    )
      return p;
  }
  throw Error('No unused output filename');
}
function metadata(m) {
  let v = m.streams.find((x) => x.codec_type === 'video' && !x.disposition?.attached_pic);
  if (!v) throw Error('No video stream');
  let duration = Number(v.duration || m.format.duration),
    bytes = Number(m.format.size);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(bytes) || bytes <= 0)
    throw Error('Invalid source metadata');
  return {
    w: v.width,
    h: v.height,
    duration,
    bytes,
    audioRate: m.streams
      .filter((x) => x.codec_type === 'audio')
      .reduce((a, x) => a + Number(x.bit_rate || 192000), 0),
  };
}
module.exports = {
  clean,
  assets,
  manifest,
  readManifest,
  matchingSrt,
  outputName,
  metadata,
  videoExt,
};
