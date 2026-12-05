const fs = require('node:fs'),
  path = require('node:path'),
  W = require('./watermark');
function keys(d) {
  return ['logo', 'text', ...Object.keys(d.extra || {})];
}
function kind(d, k) {
  return d.extra?.[k] || k;
}
async function assets(d, tmp, raster, overlay, cancelled = () => false) {
  let out = { ...(overlay || {}), watermarks: {}, animations: {} };
  for (const k of keys(d)) {
    if (cancelled()) throw Error('Cancelled');
    let l = d[k];
    if (l?.enabled && l.animated && kind(d, k) === 'logo' && !(l.animationDuration > 0)) {
      let m = await require('./engine').probe(l.path, { cancelled });
      l.animationDuration = Number(m.format.duration) || 0;
      if (!l.animationDuration) throw Error('Cannot determine animated watermark duration');
    }
    if (l?.enabled && l.animated && kind(d, k) === 'logo' && /\.apng$/i.test(l.path)) {
      // APNG demuxers can stall when stream_loop seeks back to the first packet.
      // Decode one cycle into a seekable lossless container, retaining alpha.
      const engine = require('./engine');
      const name = `animation-${Object.keys(out.animations).length}.mov`;
      await engine.run(
        engine.tools().ff,
        [
          '-v',
          'error',
          '-ignore_loop',
          '1',
          '-i',
          l.path,
          '-an',
          '-c:v',
          'png',
          '-pix_fmt',
          'rgba',
          '-fps_mode',
          'passthrough',
          path.join(tmp, name),
        ],
        { cancelled },
      );
      out.animations[k] = name;
    }
    if (kind(d, k) !== 'text' || !l?.enabled || !l.value || !W.dynamic(l)) continue;
    let r = { ...l, x: 0.5, y: 0.5, opacity: 100 };
    if (l.fontPath) {
      const b = fs.readFileSync(l.fontPath);
      r.fontData = b.toString('base64');
      r.fontId = require('node:crypto').createHash('sha256').update(b).digest('hex');
    }
    let name = 'wm-' + Object.keys(out.watermarks).length + '.png';
    fs.writeFileSync(
      path.join(tmp, name),
      Buffer.from(
        await raster({ w: d.meta.w, h: d.meta.h, layers: [r], cropCentered: true }),
        'base64',
      ),
    );
    if (cancelled()) throw Error('Cancelled');
    out.watermarks[k] = name;
  }
  return out;
}
function append(d, b, overlay) {
  const offset = Number(overlay?.time ?? d.watermarkOffset ?? 0),
    duration = d.watermarkDuration ?? d.meta.duration;
  let idx = b.args.filter((x) => x === '-i').length;
  for (const k of keys(d)) {
    const l = d[k],
      type = kind(d, k);
    if (!l?.enabled || !W.dynamic(l) || !(type === 'logo' ? l.path : l.value)) continue;
    const a = W.settings(l, duration);
    if (a.end <= a.start) continue;
    const input = type === 'logo' ? overlay?.animations?.[k] || l.path : overlay?.watermarks?.[k];
    if (!input) throw Error('Missing watermark raster');
    let isAnimated = type === 'logo' && l.animated;
    let phase = isAnimated && l.animationDuration > 0 ? offset % l.animationDuration : 0;
    if (isAnimated) {
      b.args.push('-stream_loop', '-1');
      if (!overlay?.animations?.[k]) b.args.push('-ignore_loop', '1');
      b.args.push('-i', input);
    } else b.args.push('-i', input);
    let chain = `[${idx}:v:0]`;
    if (!isAnimated) chain += `loop=loop=-1:size=1:start=0,settb=1/1000,setpts=N/(60*TB),`;
    else if (phase > 0) chain += `setpts=PTS-STARTPTS-${phase}/TB,`;
    let width = type === 'logo' ? Math.max(2, Math.round((l.width * d.meta.w) / 2) * 2) : d.meta.w,
      height =
        type === 'logo'
          ? l.ratioLock === false
            ? Math.max(2, Math.round((l.height * d.meta.h) / 2) * 2)
            : -1
          : d.meta.h;
    chain += type === 'logo' ? `scale=${width}:${height},format=rgba` : 'format=rgba';
    if (a.rotation)
      chain += `,rotate=${a.rotation}*PI/180:ow=rotw(${a.rotation}*PI/180):oh=roth(${a.rotation}*PI/180):c=none`;
    let alpha = `${l.opacity / 100}`;
    if (a.fadeIn) alpha += `*clip((T+${offset}-${a.start})/${a.fadeIn},0,1)`;
    if (a.fadeOut) alpha += `*clip((${a.end}-T-${offset})/${a.fadeOut},0,1)`;
    if (a.fadeIn && a.fadeOut) {
      alpha = `${l.opacity / 100}*min(clip((T+${offset}-${a.start})/${a.fadeIn},0,1),clip((${a.end}-T-${offset})/${a.fadeOut},0,1))`;
    }
    if (a.fadeIn || a.fadeOut)
      chain += `,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*${alpha}'`;
    else chain += `,colorchannelmixer=aa=${alpha}`;
    let label = `advwm${idx}`,
      next = `advout${idx++}`;
    let t = `(t+${offset})`,
      p = `clip((${t}-${a.start})/${a.end - a.start},0,1)`,
      x = a.moving ? `(${l.x}+(${a.endX}-${l.x})*${p})` : l.x,
      y = a.moving ? `(${l.y}+(${a.endY}-${l.y})*${p})` : l.y;
    b.graph += `;${chain}[${label}];${b.out}[${label}]overlay=x='${x}*W-w/2':y='${y}*H-h/2':enable='gte(${t},${a.start})*lt(${t},${a.end})':shortest=1:eof_action=repeat:format=auto[${next}]`;
    b.out = `[${next}]`;
  }
  return b;
}
module.exports = { assets, append };
