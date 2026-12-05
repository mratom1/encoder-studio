const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  P = require('./production');
let t = fs.mkdtempSync(path.join(os.tmpdir(), 'ves-prod-'));
try {
  let v = path.join(t, 'Movie.MP4'),
    s = path.join(t, 'movie.SRT'),
    logo = path.join(t, 'logo.png');
  for (const f of [v, s, logo]) fs.writeFileSync(f, 'fixture');
  let d = {
    video: v,
    output: path.join(t, 'output.mp4'),
    meta: { duration: 2 },
    time: 1,
    nameMode: 'original',
    extra: {},
    tracks: [],
    cues: [{ start: 0, end: 1, text: 'မြန်မာစာ' }],
    sub: { enabled: true },
    text: { enabled: false },
    logo: { enabled: true, path: logo, motion: { timed: true, start: 0, end: 1 } },
    codec: 'h264',
    mode: 'quality',
    verification: 'fast',
  };
  let m = P.manifest(d),
    p = P.readManifest(JSON.parse(JSON.stringify(m)));
  assert.equal(p.cues[0].text, d.cues[0].text);
  assert.equal(p.logo.motion.end, 1);
  assert(!p.output && !p.meta);
  assert.deepEqual(P.assets(p), [v, logo]);
  assert.equal(P.matchingSrt(v), s);
  assert.equal(P.outputName(t, v, 'original'), path.join(t, 'Movie_2.mp4'));
  let next = P.outputName(t, v, 'default');
  assert.equal(next, path.join(t, 'Movie_encoded.mp4'));
  assert.notEqual(P.outputName(t, v, 'default', new Set([next.toLowerCase()])), next);
  assert.throws(() => P.readManifest({ ...m, schema: 2 }));
  assert.throws(() => P.assets({ ...p, video: '../bad.mp4' }));
  assert.throws(() => P.clean({ ...d, extra: { constructor: 'logo' } }));
  console.log(
    'PASS project manifest roundtrip, Myanmar cue persistence, watermark motion persistence, path validation, case-insensitive SRT match, unique non-overwriting batch output names',
  );
} finally {
  fs.rmSync(t, { recursive: true, force: true });
}
