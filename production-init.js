$('projectTools').onclick = () => openProduction();
const previousOpen = $('open').onclick;
$('open').onclick = async () => {
  if (busy) return;
  let prior = d.video;
  autoSave();
  await previousOpen();
  if (!d.video || d.video === prior || busy || !stored(PROD_KEYS.matching, true)) return;
  try {
    let f = await api.matchSrt(d.video);
    if (
      (d.cues.length || d.tracks.length) &&
      !confirm(
        'Replace previous subtitle tracks with the new video’s matching SRT (or clear if there is no match)?',
      )
    )
      return;
    commitHistory();
    d.cues = f ? await api.read(f) : [];
    d.tracks = [];
    d.sub.enabled = d.cues.length > 0;
    inspector();
    layers();
    guides();
    schedule();
    commitHistory();
    status(f ? 'Auto-matched ' + base(f) : 'Video loaded · no matching SRT');
  } catch (e) {
    status('Auto SRT: ' + e.message);
  }
};
setInterval(autoSave, 1000);
window.addEventListener('beforeunload', autoSave);
if (stored(PROD_KEYS.auto, null))
  status('Previous auto-save available in Project / Batch → Projects');
