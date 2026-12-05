const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  E = require('./engine'),
  W = require('./watermark');
(async () => {
  let tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ves-watermark-'));
  try {
    const { ff } = E.tools(),
      video = path.join(tmp, 'in.mp4'),
      logo = path.join(tmp, 'logo.png'),
      gif = path.join(tmp, 'anim.gif'),
      apng = path.join(tmp, 'anim.apng');
    await E.run(ff, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=black:s=160x96:r=10:d=3',
      '-c:v',
      'libx264',
      video,
    ]);
    await E.run(ff, [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=red:s=40x20',
      '-frames:v',
      '1',
      '-threads',
      '1',
      logo,
    ]);
    for (const p of [gif, apng])
      await E.run(ff, [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'color=blue:s=24x24:r=5:d=.4'.replace('d=.4', 'd=0.4'),
        '-f',
        'lavfi',
        '-i',
        'color=green:s=24x24:r=5:d=0.4',
        '-filter_complex',
        '[0:v][1:v]concat=n=2:v=1:a=0',
        '-threads',
        '1',
        ...(p === apng ? ['-plays', '0', '-f', 'apng'] : ['-loop', '0']),
        p,
      ]);
    const m = { w: 160, h: 96, duration: 3, bytes: fs.statSync(video).size, audioRate: 0 };
    let d = {
      video,
      meta: m,
      codec: 'h264',
      mode: 'lossless',
      verification: 'lossless',
      gpu: false,
      sub: { enabled: false },
      cues: [],
      tracks: [],
      text: { enabled: false },
      logo: {
        enabled: true,
        path: logo,
        width: 0.25,
        x: 0.2,
        y: 0.5,
        opacity: 100,
        motion: {
          timed: true,
          start: 0.5,
          end: 2.5,
          moving: true,
          endX: 0.8,
          endY: 0.5,
          rotation: 90,
          fadeIn: 0.5,
          fadeOut: 0.5,
        },
      },
      extra: {},
      time: 1.5,
      output: path.join(tmp, 'out.mp4'),
    };
    let r = await E.encode(d);
    assert.match(r.report, /30 frames/);
    let pix = await E.run(ff, [
      '-v',
      'error',
      '-i',
      d.output,
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      'pipe:1',
    ]);
    const red = (n, x, y) => pix[((n * 96 + y) * 160 + x) * 3];
    assert(red(0, 32, 48) < 10);
    assert(red(10, 56, 48) > 180);
    assert(red(15, 80, 48) > 180);
    assert(red(20, 104, 48) > 180);
    assert(red(29, 128, 48) < 10);
    assert(red(6, 37, 48) > 10 && red(6, 37, 48) < 150);
    assert(red(15, 80, 64) > 180);
    assert(red(15, 96, 48) < 20);
    let png = await E.preview(d);
    assert(png.length > 0);
    console.log(
      'PASS timed image, linear motion, fades, rotation, exact-frame render, lossless frame hashes',
    );
    for (const file of [gif, apng]) {
      let meta = await E.probe(file);
      let job = {
        ...d,
        logo: {
          ...d.logo,
          path: file,
          animated: true,
          animationDuration: Number(meta.format.duration) || 0.8,
          motion: {},
        },
        output: path.join(tmp, path.basename(file) + '.mp4'),
      };
      let r = await E.encode(job);
      assert.match(r.report, /30 frames/);
      let raw = await E.run(ff, [
        '-v',
        'error',
        '-i',
        job.output,
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        'pipe:1',
      ]);
      const at = (n) => [
        ...raw.subarray(((n * 96 + 48) * 160 + 32) * 3, ((n * 96 + 48) * 160 + 32) * 3 + 3),
      ];
      assert(at(0)[2] > 150, JSON.stringify(at(0)));
      assert(at(5)[1] > 70, JSON.stringify(at(5)));
      assert(at(10)[2] > 150, JSON.stringify(at(10)));
      console.log('PASS animated loop', path.extname(file), at(0), at(5), at(10));
    }
    assert.equal(W.at(d.logo, 0, 3), null);
    assert.equal(W.at(d.logo, 1.5, 3).x, 0.5);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
