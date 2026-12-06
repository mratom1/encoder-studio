(function () {
  const $ = (id) => document.getElementById(id);
  const dash = $('encodingDashboard');
  let last = '';
  const fmt = (n) =>
    !Number.isFinite(n) || n < 0
      ? '—'
      : `${Math.floor(Math.ceil(n) / 3600) ? Math.floor(Math.ceil(n) / 3600) + ':' : ''}${String(Math.floor(Math.ceil(n) / 60) % 60).padStart(2, '0')}:${String(Math.ceil(n) % 60).padStart(2, '0')}`;
  function put(id, v) {
    $(id).textContent = v;
  }
  window.encodingDashboard = {
    clear() {
      dash.hidden = true;
      $('dashBar').value = 0;
      last = '';
    },
    reset(job) {
      dash.hidden = false;
      last = '';
      put('dashPhase', 'Preparing');
      put('dashPct', '0.0%');
      $('dashBar').value = 0;
      for (const id of ['dashSpeed', 'dashEta', 'dashFps', 'dashGpu', 'dashTemp', 'dashSize'])
        put(id, '—');
      put(
        'dashLayers',
        `${(job.sub?.enabled && job.cues?.length) || (job.tracks || []).some((t) => t.style?.enabled && t.cues?.length) ? 'Subtitle configured' : 'Subtitle not configured'} · ${job.logo?.enabled ? 'PNG configured' : 'PNG optional'} · ${job.text?.enabled ? 'Text configured' : 'Text optional'} · Additional layers: ${Object.keys(job.extra || {}).length}`,
      );
      put('dashAudio', 'Audio track encoded as stereo AAC for playback compatibility');
      put(
        'dashVerify',
        job.mode === 'lossless' || job.verification === 'lossless'
          ? 'Lossless verification'
          : { fast: 'Fast export', smart: 'Smart verification', full: 'Full verification' }[
              job.verification
            ] || 'Verification',
      );
    },
    update(v) {
      dash.hidden = false;
      if (last !== v.label) {
        last = v.label;
        for (const id of ['dashSpeed', 'dashEta', 'dashFps', 'dashSize', 'dashGpu', 'dashTemp'])
          put(id, '—');
      }
      put('dashPhase', v.label);
      if (Number.isFinite(v.percent)) {
        put('dashPct', v.percent.toFixed(1) + '%');
        $('dashBar').value = v.percent;
      }
      const m = v.metrics || {};
      if (Number.isFinite(m.speed)) put('dashSpeed', m.speed.toFixed(2) + '×');
      if (Number.isFinite(m.fps)) put('dashFps', m.fps.toFixed(1) + ' FPS');
      if (Number.isFinite(m.eta)) put('dashEta', fmt(m.eta));
      if (Number.isFinite(m.estimatedBytes))
        put('dashSize', (m.estimatedBytes / 1e6).toFixed(1) + ' MB');
      if (v.gpu) {
        put(
          'dashGpu',
          Number.isFinite(v.gpu.usage)
            ? v.gpu.usage + '%'
            : v.gpu.active
              ? 'Active'
              : 'Unavailable',
        );
        put(
          'dashTemp',
          Number.isFinite(v.gpu.temp) ? v.gpu.temp + '°C' : v.gpu.active ? '—' : 'Unavailable',
        );
      }
    },
    finish(result) {
      put('dashPhase', 'Export complete');
      put('dashPct', '100%');
      $('dashBar').value = 100;
      put('dashEta', '00:00');
      put('dashSize', (result.size / 1e6).toFixed(1) + ' MB (actual)');
      put('dashAudio', 'AAC audio track completed');
      put('dashVerify', result.report);
    },
    stop(cancelled) {
      put('dashPhase', cancelled ? 'Cancelled' : 'Export failed');
      put('dashEta', '—');
    },
  };
})();
