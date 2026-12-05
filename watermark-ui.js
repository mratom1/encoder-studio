function watermarksDynamic() {
  return [...imageKeys(), ...textKeys()].some((k) => d[k].enabled && Watermark.dynamic(d[k]));
}
function watermarkControls(p, l) {
  const duration = d.meta?.duration || 86400;
  if (!l.motion)
    l.motion = {
      timed: false,
      start: 0,
      end: duration,
      fadeIn: 0,
      fadeOut: 0,
      moving: false,
      endX: l.x,
      endY: l.y,
      rotation: 0,
    };
  let a = l.motion;
  p.append(el('div', 'divider'));
  p.append(el('h3', '', 'Watermark timing & motion'));
  toggle(p, 'Show only during a time range', a, 'timed');
  input(p, 'Start (seconds)', a, 'start', 'number', 0, 86400, 0.001);
  input(p, 'End (seconds)', a, 'end', 'number', 0, 86400, 0.001);
  button(p, 'Set start to playhead', () => {
    a.start = d.time;
    inspector();
    schedule();
  });
  button(p, 'Set end to playhead', () => {
    a.end = d.time;
    inspector();
    schedule();
  });
  input(p, 'Fade in (seconds)', a, 'fadeIn', 'number', 0, 86400, 0.1);
  input(p, 'Fade out (seconds)', a, 'fadeOut', 'number', 0, 86400, 0.1);
  toggle(p, 'Move from current X/Y to end position', a, 'moving');
  input(p, 'End X (0–1)', a, 'endX', 'number', 0, 1, 0.01);
  input(p, 'End Y (0–1)', a, 'endY', 'number', 0, 1, 0.01);
  input(p, 'Rotation (degrees)', a, 'rotation', 'number', -360, 360, 1);
  p.append(
    el(
      'p',
      'help',
      'Motion is linear. Guide shows editable start position. Animated GIF/APNG loops; use Exact frame for export-engine preview.',
    ),
  );
}
const animatedCache = new Map();
async function animatedFrame(l, t) {
  if (!window.ImageDecoder) throw Error('Animated image decoder unavailable. Use Exact frame.');
  let p = animatedCache.get(l.path);
  if (!p) {
    p = (async () => {
      let data = Uint8Array.from(atob(await api.assetBytes(l.path)), (x) => x.charCodeAt(0)),
        dec = new ImageDecoder({
          data,
          type: /\.gif$/i.test(l.path) ? 'image/gif' : 'image/png',
          preferAnimation: true,
        });
      await dec.tracks.ready;
      await dec.completed;
      let track = dec.tracks.selectedTrack;
      if (!track || !track.frameCount) throw Error('No animation frames');
      if (track.frameCount > 3000)
        throw Error('Animation exceeds preview frame limit; use Exact frame');
      let ends = [],
        total = 0;
      for (let i = 0; i < track.frameCount; i++) {
        let { image } = await dec.decode({ frameIndex: i });
        total += (image.duration || 100000) / 1e6;
        image.close();
        ends.push(total);
      }
      return { dec, ends, total };
    })();
    animatedCache.set(l.path, p);
    if (animatedCache.size > 4) {
      let key = animatedCache.keys().next().value;
      if (key !== l.path) {
        animatedCache
          .get(key)
          .then((x) => x.dec.close())
          .catch(() => {});
        animatedCache.delete(key);
      }
    }
  }
  let { dec, ends, total } = await p,
    phase = ((t % total) + total) % total,
    i = ends.findIndex((x) => phase < x);
  let { image } = await dec.decode({ frameIndex: i < 0 ? ends.length - 1 : i });
  return image;
}
async function drawWatermarkImage(c, logo, t) {
  if (!logo.enabled || !logo.path) return;
  let im,
    animated = logo.animated;
  try {
    if (animated) {
      try {
        im = await animatedFrame(logo, t);
      } catch (e) {
        animated = false;
        im = imageCache.get(logo.path);
        if (!im) {
          im = new Image();
          im.src = await api.media(logo.path);
          await im.decode();
          imageCache.set(logo.path, im);
        }
      }
    } else {
      im = imageCache.get(logo.path);
      if (!im) {
        im = new Image();
        im.src = await api.media(logo.path);
        await im.decode();
        imageCache.set(logo.path, im);
      }
    }
    let w = c.width,
      h = c.height,
      iw = im.naturalWidth || im.displayWidth,
      ih = im.naturalHeight || im.displayHeight,
      width = Math.max(2, Math.round((logo.width * w) / 2) * 2),
      height =
        logo.ratioLock === false
          ? Math.max(2, Math.round((logo.height * h) / 2) * 2)
          : (width * ih) / iw,
      ctx = c.getContext('2d');
    ctx.save();
    ctx.globalAlpha = logo.opacity / 100;
    ctx.translate(Math.round(logo.x * w), Math.round(logo.y * h));
    ctx.rotate(((logo.rotation || 0) * Math.PI) / 180);
    ctx.drawImage(im, -width / 2, -height / 2, width, height);
    ctx.restore();
  } finally {
    if (animated && im) im.close();
  }
}
