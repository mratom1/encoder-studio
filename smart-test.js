const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const engine = require('./engine'),
  smart = require('./smart');
(async () => {
  let tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ves-smoke-'));
  try {
    let video = path.join(tmp, 'in.mp4');
    await engine.run(engine.tools().ff, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'testsrc2=s=160x96:r=10:d=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=2',
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-shortest',
      video,
    ]);
    let m = await engine.probe(video),
      d = {
        video,
        meta: { w: 160, h: 96, duration: 2, bytes: fs.statSync(video).size, audioRate: 70000 },
        codec: 'h264',
        mode: 'quality',
        verification: 'fast',
        autoQuality: true,
        sub: { enabled: false },
        text: { enabled: false },
        logo: { enabled: false },
        cues: [],
        time: 1,
        gpu: false,
        testOutput: path.join(tmp, 'test.mp4'),
        output: path.join(tmp, 'out.mp4'),
      };
    let p = smart.plan(d, m);
    d.recommendedQuality = p.quality;
    let r = await smart.sample(d, {});
    assert(r.bytes > 0);
    let events = [];
    let q = await engine.encode(d, { progress: (e) => events.push(e) });
    assert(
      events.some(
        (e) =>
          e.label.startsWith('Encoding ') &&
          Number.isFinite(e.metrics?.fps) &&
          e.metrics?.estimatedBytes > 0,
      ),
    );
    console.log('PASS real FFmpeg dashboard metrics');
    assert(q.size > 0);
    let out = await engine.probe(d.output);
    assert.equal(out.streams.find((x) => x.codec_type === 'audio').codec_name, 'aac');
    console.log('PASS source analysis, test clip, fast export, audio codec retention', r, q);
    console.log('GPU probes:', await smart.detect('h264'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
