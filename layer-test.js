const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path');
const engine = require('./engine'),
  overlay = require('./overlay');
(async () => {
  let tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ves-layers-'));
  try {
    const { ff } = engine.tools();
    const video = path.join(tmp, 'in.mp4'),
      logo = path.join(tmp, 'red.png'),
      logo2 = path.join(tmp, 'blue.png');
    await engine.run(ff, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=160x96:r=10:d=2',
      '-c:v',
      'libx264',
      video,
    ]);
    for (const [file, color] of [
      [logo, 'red'],
      [logo2, 'blue'],
    ])
      await engine.run(ff, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        `color=${color}:s=32x32`,
        '-frames:v',
        '1',
        '-threads',
        '1',
        file,
      ]);
    let d = {
      video,
      meta: { w: 160, h: 96, duration: 2, bytes: fs.statSync(video).size, audioRate: 0 },
      codec: 'h264',
      mode: 'lossless',
      verification: 'lossless',
      gpu: false,
      sub: { enabled: true },
      cues: [{ start: 0, end: 1, text: 'cue' }],
      text: { enabled: true, value: 'first' },
      logo: { enabled: true, path: logo, width: 0.2, x: 0.2, y: 0.2, opacity: 100 },
      extra: { b: 'logo', t: 'text' },
      b: {
        enabled: true,
        path: logo2,
        width: 0.2,
        height: 0.2,
        ratioLock: false,
        x: 0.8,
        y: 0.8,
        opacity: 100,
      },
      t: { enabled: true, value: 'second' },
      time: 1.5,
      output: path.join(tmp, 'out.mp4'),
    };
    let seen = [];
    const raster = async (job) => {
      seen.push(job.layers.map((x) => x.value));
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
    let result = await engine.encode(d, { raster });
    assert(seen.some((a) => a.join(',') === 'cue,first,second'));
    assert(seen.some((a) => a.join(',') === 'first,second'));
    assert.match(result.report, /20 frames/);
    let pix = await engine.run(ff, [
      '-v',
      'error',
      '-i',
      d.output,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ]);
    const at = (x, y) => [...pix.subarray((y * 160 + x) * 3, (y * 160 + x) * 3 + 3)];
    assert(at(32, 19)[0] > 200);
    assert(at(128, 77)[2] > 200);
    console.log(
      'PASS multiple image placement, free aspect ratio, multiple text dispatch, cue timing, lossless hash',
      result.report,
    );
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
