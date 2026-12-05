/* Keep the existing HTMLProgressElement as the source of truth and expose a
 * separately animated visual fill. No synthetic percentage or timing. */
for (const id of ['progress', 'dashBar']) {
  const progress = document.getElementById(id);
  if (!progress) continue;
  const track = document.createElement('div'),
    fill = document.createElement('div');
  track.className = 'gradient-track' + (id === 'progress' ? ' footer-progress' : '');
  fill.className = 'gradient-fill';
  fill.setAttribute('aria-hidden', 'true');
  progress.before(track);
  track.append(progress, fill);
  progress.classList.add('accessible-progress');
  progress.setAttribute(
    'aria-label',
    id === 'progress' ? 'Current processing stage progress' : 'Encoding dashboard progress',
  );
  const update = () => {
    const max = progress.max || 100,
      value = Number(progress.value) || 0;
    fill.style.width = Math.max(0, Math.min(100, (value / max) * 100)) + '%';
  };
  new MutationObserver(update).observe(progress, {
    attributes: true,
    attributeFilter: ['value', 'max'],
  });
  update();
}
