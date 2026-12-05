const W = require('./watermark'),
  WM = require('./watermark-engine');
const SubTools = require('./subtitle-tools');
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
function layer(l, value) {
  let r = { ...l, value };
  if (l.fontPath) {
    let b = fs.readFileSync(l.fontPath);
    r.fontData = b.toString('base64');
    r.fontId = crypto.createHash('sha256').update(b).digest('hex');
  }
  return r;
}
async function prepare(
  d,
  tmp,
  raster,
  preview = false,
  cancelled = () => false,
  progress = () => {},
) {
  const { w, h, duration } = d.meta;
  let cues = SubTools.tracks(d)
      .filter((t) => t.style.enabled)
      .flatMap((t) => t.cues),
    texts = [
      d.text,
      ...Object.keys(d.extra || {})
        .filter((k) => d.extra[k] === 'text')
        .map((k) => d[k]),
    ]
      .filter((l) => l.enabled && l.value && !W.dynamic(l))
      .map((l) => layer(l, l.value));
  const finish = async (o) =>
    WM.assets(
      d,
      tmp,
      raster,
      preview ? { ...o, time: Math.max(0, Math.min(d.time, duration - 0.001)) } : o,
      cancelled,
    );
  if (!cues.length && !texts.length) return finish(null);
  const at = (t) => SubTools.active(d, t);
  const cache = new Map();
  async function image(t) {
    if (cancelled()) throw Error('Cancelled');
    let active = at(t),
      value = JSON.stringify(active);
    if (cache.has(value)) return cache.get(value);
    let name = 'overlay-' + cache.size + '.png';
    let layers = [...active.map((l) => layer(l, l.value)), ...texts];
    let b = await raster({ w, h, layers });
    if (cancelled()) throw Error('Cancelled');
    fs.writeFileSync(path.join(tmp, name), Buffer.from(b, 'base64'));
    cache.set(value, name);
    return name;
  }
  if (preview)
    return finish({
      file: await image(Math.max(0, Math.min(d.time, duration - 0.001))),
      concat: false,
    });
  let end = Math.max(1, Math.ceil(duration * 1000));
  let points = [
    0,
    end,
    ...cues
      .flatMap((c) => [c.start, c.end])
      .map((t) => Math.round(t * 1000))
      .filter((t) => t > 0 && t < end),
  ];
  points = [...new Set(points)].sort((a, b) => a - b);
  let list = 'ffconcat version 1.0\n',
    last;
  for (let i = 0; i < points.length - 1; i++) {
    last = await image(points[i] / 1000);
    list += `file '${last}'\noption framerate 1000\nduration ${((points[i + 1] - points[i]) / 1000).toFixed(3)}\n`;
    progress(((i + 1) / (points.length - 1)) * 100);
  }
  if (cancelled()) throw Error('Cancelled');
  list += `file '${last}'\noption framerate 1000\n`;
  fs.writeFileSync(path.join(tmp, 'overlays.ffconcat'), list);
  return finish({ file: 'overlays.ffconcat', concat: true });
}
module.exports = { prepare };
