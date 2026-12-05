/* Shared Chromium canvas rasterizer. No libass text rendering. */
async function paint(c, job) {
  const { w, h, layers } = job;
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  for (const l of layers) {
    if (!l.value) continue;
    let family = l.font || 'Myanmar Text';
    if (l.fontData) {
      family = 'Selected_' + l.fontId;
      let face = [...document.fonts].find((f) => f.family === family);
      if (!face) {
        face = new FontFace(
          family,
          Uint8Array.from(atob(l.fontData), (x) => x.charCodeAt(0)),
        );
        await face.load();
        document.fonts.add(face);
      }
    }
    const size = l.size;
    ctx.save();
    ctx.font = `${l.bold ? 'bold ' : ''}${size}px "${family.replace(/["\\]/g, '')}", "Myanmar Text", "Noto Sans Myanmar", sans-serif`;
    await document.fonts.load(ctx.font, l.value);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.globalAlpha = l.opacity / 100;
    let lines = l.value.split('\n'),
      step = size * 1.35;
    let x = l.x * w,
      y = l.y * h - ((lines.length - 1) * step) / 2;
    ctx.lineWidth = l.stroke * 2;
    ctx.strokeStyle = l.strokeColor;
    ctx.fillStyle = l.color;
    for (const line of lines) {
      if (l.shadow > 0) {
        ctx.save();
        ctx.fillStyle = l.shadowColor;
        ctx.strokeStyle = l.shadowColor;
        if (l.stroke > 0) ctx.strokeText(line, x + l.shadow, y + l.shadow);
        ctx.fillText(line, x + l.shadow, y + l.shadow);
        ctx.restore();
      }
      if (l.stroke > 0) ctx.strokeText(line, x, y);
      ctx.fillText(line, x, y);
      y += step;
    }
    ctx.restore();
  }
}
async function raster(job) {
  const c = document.createElement('canvas');
  await paint(c, job);
  if (!job.cropCentered) return c.toDataURL('image/png').split(',')[1];
  const { width: w, height: h } = c,
    px = c.getContext('2d').getImageData(0, 0, w, h).data;
  let rx = 1,
    ry = 1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (px[(y * w + x) * 4 + 3]) {
        rx = Math.max(rx, Math.abs(x + 0.5 - w / 2));
        ry = Math.max(ry, Math.abs(y + 0.5 - h / 2));
      }
  let cw = Math.min(w, Math.ceil(rx + 2) * 2),
    ch = Math.min(h, Math.ceil(ry + 2) * 2),
    out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  out.getContext('2d').drawImage(c, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, cw, ch);
  return out.toDataURL('image/png').split(',')[1];
}
window.raster = raster;
