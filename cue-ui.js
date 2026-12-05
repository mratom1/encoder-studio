/* Non-modal subtitle workspace: the source player remains usable. */
function openCueEditor() {
  if (busy) return;
  if ($('advancedCueEditor')) return;
  commitHistory();
  let trackId = 'primary',
    selected = -1,
    page = 0,
    filter = '',
    draftStyle = null;
  const PAGE = 100,
    modal = el('dialog', 'cue-editor advanced-cues');
  modal.id = 'advancedCueEditor';
  document.body.append(modal);
  const head = el('div', 'cue-head');
  head.append(el('h2', '', 'Subtitle workspace'));
  button(head, 'Close', () => modal.close());
  modal.append(head);
  const actions = el('div', 'cue-actions');
  modal.append(actions);
  const trackSelect = el('select');
  actions.append(trackSelect);
  function track() {
    return SubTools.tracks(d).find((t) => t.id === trackId) || SubTools.tracks(d)[0];
  }
  function editable() {
    if (busy || track().style.locked) throw Error('Subtitle layer is locked');
  }
  function safe(fn) {
    return async () => {
      try {
        await fn();
      } catch (e) {
        note.textContent = e.message;
      }
    };
  }
  function btn(p, label, fn) {
    return button(p, label, safe(fn));
  }
  function setCues(c) {
    editable();
    // Keep the primary track wired to the project root. A detached array here
    // used to make a newly added cue appear in the editor but disappear from
    // the renderer/export snapshot after the next refresh.
    if (trackId === 'primary') d.cues = [...c];
    else track().cues = [...c];
    const activeTrack = SubTools.tracks(d).find((t) => t.id === trackId);
    if (activeTrack) activeTrack.style.enabled = c.length > 0;
  }
  function change(c, selection = null) {
    editable();
    commitHistory();
    const sorted = [...c].sort((a, b) => a.start - b.start || a.end - b.end);
    setCues(sorted);
    selected = selection ? sorted.indexOf(selection) : -1;
    inspector();
    layers();
    guides();
    schedule(0);
    commitHistory();
    refresh();
  }
  function trackOptions() {
    trackSelect.replaceChildren();
    for (const t of SubTools.tracks(d)) {
      let o = el('option', '', t.name);
      o.value = t.id;
      trackSelect.append(o);
    }
    trackSelect.value = trackId;
  }
  trackSelect.onchange = () => {
    trackId = trackSelect.value;
    selected = -1;
    page = 0;
    draftStyle = null;
    trackOptions();
    loadForm();
    refresh();
  };
  btn(actions, '＋ SRT track', async () => {
    if (busy) return;
    let p = await api.pick('srt');
    if (!p || busy) return;
    let cues = await api.read(p);
    if (busy) return;
    if (!cues.length) throw Error('No valid SRT cues');
    commitHistory();
    const id = crypto.randomUUID();
    d.tracks.push({
      id,
      name: base(p),
      cues,
      style: {
        ...d.sub,
        enabled: true,
        locked: false,
        y: Math.max(0.05, d.sub.y - 0.14 * (d.tracks.length + 1)),
      },
    });
    trackId = id;
    selected = -1;
    trackOptions();
    loadForm();
    refresh();
    schedule();
    commitHistory();
  });
  btn(actions, 'Remove track', () => {
    editable();
    if (trackId === 'primary') throw Error('Primary track cannot be removed');
    if (!confirm('Remove this subtitle track?')) return;
    commitHistory();
    d.tracks = d.tracks.filter((t) => t.id !== trackId);
    trackId = 'primary';
    selected = -1;
    trackOptions();
    loadForm();
    refresh();
    schedule();
    commitHistory();
  });
  btn(actions, 'Save SRT as…', async () => {
    let p = await api.saveSrt(track().cues);
    if (p) note.textContent = 'Saved ' + base(p) + ' (plain SRT; styles are not stored in SRT).';
  });
  const trackBar = el('div', 'cue-actions');
  modal.append(trackBar);
  btn(trackBar, 'Track style / position', () => editStyle(true));
  btn(trackBar, 'Show / hide track', () => {
    editable();
    commitHistory();
    track().style.enabled = !track().style.enabled;
    schedule();
    commitHistory();
    refresh();
  });
  btn(trackBar, 'Play / pause', () => {
    if (busy) return;
    if (video.paused) video.play().catch((e) => (note.textContent = e.message));
    else pause();
  });
  btn(trackBar, '−5s', () => seek(d.time - 5));
  btn(trackBar, '+5s', () => seek(d.time + 5));
  const findBar = el('div', 'cue-actions');
  modal.append(findBar);
  const search = el('input');
  search.placeholder = 'Find / filter text';
  findBar.append(search);
  const replacement = el('input');
  replacement.placeholder = 'Replace with';
  findBar.append(replacement);
  const match = el('input');
  match.type = 'checkbox';
  const ml = el('label');
  ml.append(match, document.createTextNode(' Match case'));
  findBar.append(ml);
  btn(findBar, 'Replace all', () => {
    editable();
    let r = SubTools.replace(track().cues, search.value, replacement.value, match.checked);
    change(r.cues);
    loadForm();
    note.textContent = `${r.count} replacements in selected track`;
  });
  const tools = el('div', 'cue-actions');
  modal.append(tools);
  const delta = el('input');
  delta.type = 'number';
  delta.step = '.001';
  delta.value = '0';
  delta.title = 'Seconds, negative = earlier';
  delta.setAttribute('aria-label', 'Time shift seconds');
  tools.append(delta);
  btn(tools, 'Shift track (s)', () => {
    change(SubTools.shift(track().cues, delta.valueAsNumber));
    loadForm();
    note.textContent = 'Timing shifted.';
  });
  const width = el('input');
  width.type = 'number';
  width.min = 5;
  width.max = 200;
  width.value = 42;
  width.title = 'Grapheme clusters per line';
  tools.append(width);
  btn(tools, 'Wrap track', () => {
    change(track().cues.map((c) => ({ ...c, text: SubTools.wrap(c.text, width.valueAsNumber) })));
    loadForm();
    note.textContent = 'Line breaks updated.';
  });
  btn(tools, 'Check overlaps', () => {
    refresh();
    note.textContent = `${SubTools.overlaps(track().cues).size} cues overlap in this track.`;
  });
  const list = el('div', 'cue-list');
  modal.append(list);
  const nav = el('div', 'cue-actions');
  modal.append(nav);
  const prev = btn(nav, 'Previous', () => {
    page--;
    refresh();
  });
  const counter = el('span');
  nav.append(counter);
  const next = btn(nav, 'Next', () => {
    page++;
    refresh();
  });
  const form = el('div', 'cue-form');
  modal.append(form);
  const times = pair(form);
  const start = el('input'),
    end = el('input');
  for (const e of [start, end]) {
    e.type = 'text';
    e.placeholder = '00:00:00:000';
    e.spellcheck = false;
    e.classList.add('timestamp-input');
  }
  field(times, 'Start · HH:MM:SS:MMM', start);
  field(times, 'End · HH:MM:SS:MMM', end);
  const body = el('textarea');
  body.rows = 3;
  field(form, 'Subtitle text', body);
  const buttons = el('div', 'cue-actions');
  form.append(buttons);
  const note = el('p', 'help');
  modal.append(note);
  function loadForm() {
    const c = track().cues[selected];
    start.value = SubTools.formatTime(c?.start ?? d.time);
    end.value = SubTools.formatTime(c?.end ?? d.time + 3);
    body.value = c?.text || '';
    draftStyle = c?.style ? structuredClone(c.style) : null;
  }
  function refresh() {
    const t = track(),
      bad = SubTools.overlaps(t.cues),
      rows = t.cues
        .map((c, i) => ({ c, i }))
        .filter(({ c }) => c.text.toLocaleLowerCase().includes(filter));
    page = Math.max(0, Math.min(page, Math.ceil(rows.length / PAGE) - 1));
    list.replaceChildren();
    for (const { c, i } of rows.slice(page * PAGE, (page + 1) * PAGE)) {
      let row = el('button', 'cue-row' + (selected === i ? ' active' : ''));
      row.append(
        el(
          'span',
          'cue-time',
          `${i + 1} · ${SubTools.formatTime(c.start)} → ${SubTools.formatTime(c.end)}${bad.has(i) ? ' · OVERLAP' : ''}${c.style ? ' · CUSTOM STYLE' : ''}`,
        ),
        el('span', 'cue-text', c.text),
      );
      row.onclick = () => {
        selected = i;
        loadForm();
        seek(c.start);
        refresh();
      };
      list.append(row);
    }
    counter.textContent = `${rows.length} cues · ${bad.size} overlapping · ${t.style.enabled ? 'On' : 'Off'} · ${page + 1}/${Math.max(1, Math.ceil(rows.length / PAGE))}`;
    prev.disabled = page === 0;
    next.disabled = (page + 1) * PAGE >= rows.length;
  }
  search.oninput = () => {
    filter = search.value.toLocaleLowerCase();
    page = 0;
    refresh();
  };
  function readForm() {
    let a = SubTools.parseTime(start.value),
      b = SubTools.parseTime(end.value),
      t = body.value.trim();
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b <= a || !t)
      throw Error('Enter valid start, end and subtitle text');
    let c = { start: Math.round(a * 1000) / 1000, end: Math.round(b * 1000) / 1000, text: t };
    if (c.end <= c.start) throw Error('Cue must be at least 1 ms');
    if (draftStyle) c.style = structuredClone(draftStyle);
    return c;
  }
  function apply() {
    editable();
    let c = readForm(),
      arr = [...track().cues];
    if (selected < 0) arr.push(c);
    else arr[selected] = c;
    change(arr, c);
    loadForm();
    note.textContent = 'Applied to preview and export.';
  }
  function add() {
    editable();
    selected = -1;
    loadForm();
    body.focus();
    refresh();
  }
  function remove() {
    editable();
    if (selected < 0) return;
    if (!confirm('Delete selected cue?')) return;
    change(track().cues.filter((_, i) => i !== selected));
    loadForm();
  }
  btn(buttons, '＋ Add', add);
  btn(buttons, 'Apply / Add', apply);
  btn(buttons, 'Delete', remove);
  btn(buttons, 'Start = playhead', () => {
    start.value = SubTools.formatTime(d.time);
  });
  btn(buttons, 'End = playhead', () => {
    end.value = SubTools.formatTime(d.time);
  });
  btn(buttons, 'Seek to start', () => seek(SubTools.parseTime(start.value)));
  btn(buttons, 'Split at playhead', () => {
    editable();
    if (selected < 0) throw Error('Select a cue');
    let c = readForm(),
      i = body.selectionStart;
    let [a, b] = SubTools.split(c, d.time, i),
      arr = [...track().cues];
    arr.splice(selected, 1, a, b);
    change(arr, a);
    loadForm();
  });
  btn(buttons, 'Merge with next', () => {
    editable();
    if (selected < 0) throw Error('Select a cue');
    let arr = [...track().cues],
      c = SubTools.merge(readForm(), arr[selected + 1]);
    arr.splice(selected, 2, c);
    change(arr, c);
    loadForm();
    note.textContent = 'Merged using first cue style.';
  });
  btn(buttons, 'Individual style', () => editStyle(false));
  btn(buttons, 'Reset cue style', () => {
    editable();
    draftStyle = null;
    apply();
  });
  function editStyle(isTrack) {
    editable();
    if (!isTrack && selected < 0) throw Error('Select a cue first');
    const l = { ...track().style, ...(isTrack ? {} : draftStyle || {}) };
    let box = el('dialog', 'cue-editor cue-style');
    document.body.append(box);
    box.append(el('h2', '', isTrack ? 'Track style' : 'Individual cue style'));
    for (const [label, k, type, min, max] of [
      ['Font family', 'font', 'text'],
      ['Font size', 'size', 'number', 8, 500],
      ['Text color', 'color', 'color'],
      ['Stroke', 'stroke', 'number', 0, 50],
      ['Stroke color', 'strokeColor', 'color'],
      ['Shadow', 'shadow', 'number', 0, 50],
      ['Shadow color', 'shadowColor', 'color'],
      ['Opacity', 'opacity', 'number', 0, 100],
      ...(isTrack
        ? [
            ['Center X', 'x', 'number', 0, 1],
            ['Center Y', 'y', 'number', 0, 1],
          ]
        : []),
    ]) {
      let e = el('input');
      e.type = type;
      e.value = l[k];
      if (min !== undefined) {
        e.min = min;
        e.max = max;
        e.step = k === 'x' || k === 'y' ? '.001' : '1';
      }
      e.oninput = () => {
        if (type === 'number') {
          if (Number.isFinite(e.valueAsNumber)) l[k] = clamp(e.valueAsNumber, min, max);
        } else {
          l[k] = e.value;
          if (k === 'font') {
            delete l.fontPath;
            delete l.previewFont;
          }
        }
      };
      field(box, label, e);
    }
    let fontButton = btn(box, 'Choose font file (.ttf / .otf)', async () => {
      let p = await api.pick('font');
      if (!p || busy || !box.open) return;
      let f = await api.font(p);
      let face = new FontFace(
        f.alias,
        Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)),
      );
      await face.load();
      if (busy || !box.open) return;
      document.fonts.add(face);
      l.font = f.family;
      l.fontPath = p;
      l.previewFont = f.alias;
      fontButton.textContent = base(p);
    });
    let bold = el('input');
    bold.type = 'checkbox';
    bold.checked = l.bold;
    bold.onchange = () => (l.bold = bold.checked);
    field(box, 'Bold', bold);
    btn(box, 'Apply style', () => {
      editable();
      commitHistory();
      if (isTrack) {
        if (!l.fontPath) {
          delete track().style.fontPath;
          delete track().style.previewFont;
        }
        Object.assign(track().style, l);
        schedule();
        commitHistory();
      } else {
        draftStyle = Object.fromEntries(
          SubTools.keys.filter((k) => l[k] !== undefined).map((k) => [k, l[k]]),
        );
        apply();
      }
      box.close();
      refresh();
    });
    button(box, 'Cancel', () => box.close());
    box.addEventListener('close', () => box.remove());
    box.showModal();
  }
  modal.addEventListener('keydown', (e) => {
    if (busy || e.isComposing) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && ['z', 'y'].includes(k) && !['INPUT', 'TEXTAREA'].includes(e.target.tagName)) {
      e.preventDefault();
      k === 'y' || e.shiftKey ? redo() : undo();
    } else if (e.ctrlKey && ['enter', 'n', 's'].includes(k)) {
      e.preventDefault();
      safe(
        k === 'enter'
          ? apply
          : k === 'n'
            ? add
            : async () => {
                let p = await api.saveSrt(track().cues);
                if (p) note.textContent = 'Saved ' + base(p);
              },
      )();
    } else if (e.altKey && ['arrowleft', 'arrowright', 'p'].includes(k)) {
      e.preventDefault();
      if (k === 'p') {
        if (video.paused) video.play().catch((x) => (note.textContent = x.message));
        else pause();
      } else seek(d.time + (k === 'arrowleft' ? -5 : 5));
    }
  });
  function restored() {
    if (!SubTools.tracks(d).some((t) => t.id === trackId)) trackId = 'primary';
    selected = -1;
    trackOptions();
    loadForm();
    refresh();
  }
  document.addEventListener('subtitle-history-restored', restored);
  modal.addEventListener('close', () => {
    document.removeEventListener('subtitle-history-restored', restored);
    modal.remove();
  });
  trackOptions();
  loadForm();
  refresh();
  note.textContent =
    'Ctrl+Enter apply · Ctrl+N add · Ctrl+S save · Alt+P playback · Alt+←/→ seek. Select a track to edit.';
  modal.show();
}
