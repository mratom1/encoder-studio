const assert = require('node:assert/strict'),
  S = require('./subtitle-tools'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  engine = require('./engine');
(async () => {
  const a = { start: 1, end: 3, text: 'hello world' },
    b = { start: 2, end: 4, text: 'Hello.' };
  assert.equal(S.replace([a, b], 'hello', 'hi').count, 2);
  assert.equal(S.replace([a, b], 'hello', 'hi', true).count, 1);
  assert.equal(S.shift([a], -0.5)[0].start, 0.5);
  assert.throws(() => S.shift([a], -2));
  assert.deepEqual(
    S.split(a, 2, 5).map((c) => c.text),
    ['hello', 'world'],
  );
  assert.equal(S.merge(a, b).end, 4);
  assert.equal(S.overlaps([a, b]).size, 2);
  assert.equal(S.overlaps([a, { ...b, start: 3 }]).size, 0);
  const my = 'မြန်မာစာကို စမ်းသပ်နေသည်';
  const wrapped = S.wrap(my, 5);
  assert.equal(wrapped.replace(/\s/g, ''), my.replace(/\s/g, ''));
  const segment = new Intl.Segmenter('my', { granularity: 'grapheme' });
  assert(wrapped.split('\n').every((l) => [...segment.segment(l)].length <= 5));
  const style = { enabled: true, size: 20, x: 0.5, y: 0.8, font: 'sans-serif', color: '#ffffff' };
  const d = {
    meta: { w: 160, h: 96, duration: 2 },
    sub: style,
    cues: [
      { start: 0, end: 1, text: 'မြန်မာ', style: { color: '#ff0000', size: 24 } },
      { start: 1, end: 2, text: 'next' },
    ],
    tracks: [
      {
        id: 'en',
        name: 'English',
        style: { ...style, y: 0.2 },
        cues: [{ start: 0.5, end: 1.5, text: 'English' }],
      },
    ],
    text: { enabled: false },
    logo: { enabled: false },
  };
  assert.equal(S.active(d, 0.25)[0].color, '#ff0000');
  assert.deepEqual(
    S.active(d, 0.75).map((l) => l.value),
    ['မြန်မာ', 'English'],
  );
  assert.deepEqual(
    S.active(d, 1.25).map((l) => l.value),
    ['next', 'English'],
  );
  assert.equal(S.active(d, 1.75).length, 1);
  assert.equal(S.clip(d.tracks[0].cues, 1, 1)[0].end, 0.5);
  let tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ves-srt-'));
  try {
    const { ff } = engine.tools();
    const input = path.join(tmp, 'in.mp4');
    await engine.run(ff, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=160x96:r=10:d=2',
      '-c:v',
      'libx264',
      input,
    ]);
    let seen = [];
    const raster = async (job) => {
      seen.push(job.layers.map((x) => [x.value, x.color, x.y]));
      return (
        await engine.run(ff, [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=black@0:s=160x96,format=rgba',
          '-frames:v',
          '1',
          '-threads',
          '1',
          '-f',
          'image2pipe',
          '-vcodec',
          'png',
          'pipe:1',
        ])
      ).toString('base64');
    };
    Object.assign(d, {
      video: input,
      meta: { ...d.meta, bytes: fs.statSync(input).size, audioRate: 0 },
      codec: 'h264',
      mode: 'lossless',
      verification: 'lossless',
      gpu: false,
      time: 1.7,
      output: path.join(tmp, 'out.mp4'),
    });
    const r = await engine.encode(d, { raster });
    assert.match(r.report, /20 frames/);
    assert(seen.some((a) => a.length === 2 && a[0][1] === '#ff0000' && a[1][0] === 'English'));
    assert(seen.some((a) => a.length === 2 && a[0][0] === 'next'));
    assert(seen.some((a) => a.length === 1 && a[0][0] === 'next'));
    console.log(
      'PASS subtitle operations, grapheme-aware wrap, timed multitrack dispatch, style overrides, lossless hash',
      r.report,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
