/* Move the actual transport into fullscreen, preserving media state and handlers. */
(() => {
  const viewport = $('viewport'),
    bar = $('transport'),
    grip = $('transportGrip'),
    anchor = document.createComment('transport home');
  bar.before(anchor);
  let moving = null,
    position = null;
  const controls = [
    'transportGrip',
    'fullGuides',
    'fullOriginal',
    'fullExit',
    'fullLayer',
    'fullOpacityWrap',
    'fullAddLogo',
  ];
  function isFull() {
    return document.fullscreenElement === viewport;
  }
  function place() {
    if (!isFull() || !position) return;
    const r = viewport.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width - bar.offsetWidth, position.x * r.width)),
      y = Math.max(0, Math.min(r.height - bar.offsetHeight, position.y * r.height));
    Object.assign(bar.style, { left: x + 'px', top: y + 'px', bottom: 'auto', transform: 'none' });
  }
  function sync() {
    if (isFull()) {
      viewport.append(bar);
      controls.forEach((k) => ($(k).hidden = false));
      place();
      refreshLayers();
    } else {
      anchor.after(bar);
      controls.forEach((k) => ($(k).hidden = true));
      bar.removeAttribute('style');
      moving = null;
    }
    layout();
  }
  document.addEventListener('fullscreenchange', sync);
  window.addEventListener('resize', place);
  function refreshLayers() {
    if (!isFull()) return;
    const sel = $('fullLayer');
    const keys = layerKeys();
    const signature = JSON.stringify(keys.map((k) => [k, d[k].path, d[k].value]));
    if (sel.dataset.signature !== signature) {
      sel.replaceChildren();
      for (const k of keys) {
        const l = d[k],
          o = el(
            'option',
            '',
            layerKind(k) === 'logo'
              ? l.path
                ? base(l.path)
                : 'Image'
              : layerKind(k) === 'sub'
                ? 'Subtitle'
                : l.value || 'Text',
          );
        o.value = k;
        sel.append(o);
      }
      sel.dataset.signature = signature;
    }
    if (!keys.includes(tab)) tab = 'sub';
    sel.value = tab;
    const l = d[tab];
    $('fullOpacity').value = l.opacity ?? 100;
    $('fullOpacity').disabled = busy || !!l.locked;
    $('fullOpacityValue').textContent = (l.opacity ?? 100) + '%';
  }
  const oldLayers = layers;
  layers = function () {
    oldLayers();
    refreshLayers();
  };
  $('fullLayer').onchange = () => {
    if (busy) return;
    tab = $('fullLayer').value;
    inspector();
    layers();
    guides();
  };
  $('fullOpacity').oninput = () => {
    if (busy || d[tab].locked) return;
    d[tab].opacity = Number($('fullOpacity').value);
    $('fullOpacityValue').textContent = d[tab].opacity + '%';
    inspector();
    schedule();
  };
  $('fullOpacity').onchange = () => commitHistory();
  $('fullAddLogo').onclick = () => addLayer('logo', true);
  $('fullExit').onclick = () => {
    if (isFull()) document.exitFullscreen().catch((e) => status(e.message));
  };
  $('fullGuides').onclick = () => {
    $('clean').click();
  };
  $('fullOriginal').onclick = () => {
    $('compare').click();
    $('fullOriginal').textContent = before ? 'Edited' : 'Original';
  };
  grip.addEventListener('pointerdown', (e) => {
    if (!isFull() || busy) return;
    e.preventDefault();
    e.stopPropagation();
    const r = bar.getBoundingClientRect();
    moving = { id: e.pointerId, x: e.clientX - r.left, y: e.clientY - r.top };
    grip.setPointerCapture(e.pointerId);
  });
  grip.addEventListener('pointermove', (e) => {
    if (!moving || moving.id !== e.pointerId) return;
    const r = viewport.getBoundingClientRect();
    position = {
      x: (e.clientX - r.left - moving.x) / r.width,
      y: (e.clientY - r.top - moving.y) / r.height,
    };
    place();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    grip.addEventListener(type, () => {
      moving = null;
    });
  window.addEventListener('keydown', (e) => {
    if (
      !isFull() ||
      busy ||
      e.repeat ||
      ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(e.target.tagName)
    )
      return;
    if (e.code === 'Space') {
      e.preventDefault();
      $('play').click();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      $('back').click();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      $('forward').click();
    }
  });
})();
