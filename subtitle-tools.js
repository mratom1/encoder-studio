/* Shared subtitle timeline operations for renderer and export. */
(function (root) {
  const keys = [
    'font',
    'fontPath',
    'previewFont',
    'size',
    'color',
    'stroke',
    'strokeColor',
    'shadow',
    'shadowColor',
    'opacity',
    'bold',
  ];
  const ms = (n) => Math.round(n * 1000) / 1000;
  function tracks(d) {
    return [
      { id: 'primary', name: 'Primary', cues: d.cues || [], style: d.sub },
      ...(d.tracks || []),
    ];
  }
  function active(d, t) {
    const result = [];
    for (const track of tracks(d)) {
      if (!track.style.enabled) continue;
      const groups = [];
      for (const c of track.cues) {
        if (c.start <= t && t < c.end) {
          const s = { ...track.style, ...c.style };
          if (c.style?.font && !c.style.fontPath) {
            delete s.fontPath;
            delete s.previewFont;
          }
          const last = groups.at(-1),
            key = JSON.stringify(s);
          if (last?.key === key) last.layer.value += '\n' + c.text;
          else groups.push({ key, layer: { ...s, value: c.text } });
        }
      } // Stack overlapping differently styled cues around the track center.
      let offset =
        groups.reduce(
          (sum, g) => sum + (g.layer.size || 36) * 1.35 * g.layer.value.split('\n').length,
          0,
        ) / 2;
      for (const g of groups) {
        const l = g.layer,
          hh = (l.size || 36) * 1.35 * l.value.split('\n').length;
        l.y += (hh / 2 - offset) / (d.meta?.h || 1080);
        offset -= hh;
        result.push(l);
      }
    }
    return result;
  }
  function replace(cues, find, replacement, matchCase = false) {
    if (!find) throw Error('Enter text to find');
    const rx = new RegExp(find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), matchCase ? 'gu' : 'giu');
    let count = 0;
    const out = cues.map((c) => ({
      ...c,
      text: c.text.replace(rx, () => {
        count++;
        return replacement;
      }),
    }));
    if (out.some((c) => !c.text.trim())) throw Error('Replacement would create an empty cue');
    return { cues: out, count };
  }
  function shift(cues, delta) {
    if (!Number.isFinite(delta)) throw Error('Invalid time shift');
    const out = cues.map((c) => ({ ...c, start: ms(c.start + delta), end: ms(c.end + delta) }));
    if (out.some((c) => c.start < 0 || c.end <= c.start))
      throw Error('Shift would move a cue before zero or invalidate timing');
    return out;
  }
  function split(c, t, index) {
    t = ms(t);
    if (!Number.isFinite(t) || t <= c.start || t >= c.end)
      throw Error('Playhead must be inside the cue');
    if (
      ![...new Intl.Segmenter('my', { granularity: 'grapheme' }).segment(c.text)].some(
        (g) => g.index === index,
      )
    )
      throw Error('Choose a character boundary');
    const parts = [c.text.slice(0, index).trim(), c.text.slice(index).trim()];
    if (parts.some((x) => !x)) throw Error('Place text cursor between two non-empty parts');
    return [
      { ...c, end: t, text: parts[0] },
      { ...c, start: t, text: parts[1] },
    ];
  }
  function merge(a, b) {
    if (!b) throw Error('Select a cue with a following cue');
    return {
      ...a,
      start: Math.min(a.start, b.start),
      end: Math.max(a.end, b.end),
      text: a.text + '\n' + b.text,
    };
  }
  function wrap(text, limit) {
    if (!Number.isInteger(limit) || limit < 5 || limit > 200)
      throw Error('Line length must be 5–200');
    const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' }),
      words = new Intl.Segmenter('my', { granularity: 'word' }),
      len = (s) => [...graphemes.segment(s)].length;
    return text
      .split('\n')
      .map((line) => {
        let out = [],
          cur = '';
        for (const { segment } of words.segment(line)) {
          if (cur && len(cur + segment) > limit) {
            out.push(cur.trimEnd());
            cur = '';
          }
          for (const { segment: g } of graphemes.segment(segment)) {
            if (len(cur + g) > limit) {
              out.push(cur.trimEnd());
              cur = '';
            }
            cur += g;
          }
        }
        if (cur.trim()) out.push(cur.trim());
        return out.join('\n');
      })
      .join('\n');
  }
  function overlaps(cues) {
    const sorted = cues.map((c, i) => ({ ...c, i })).sort((a, b) => a.start - b.start),
      bad = new Set();
    let max = null;
    for (const c of sorted) {
      if (max && c.start < max.end) {
        bad.add(max.i);
        bad.add(c.i);
      }
      if (!max || c.end > max.end) max = c;
    }
    return bad;
  }
  function clip(cues, start, duration) {
    return cues
      .filter((c) => c.end > start && c.start < start + duration)
      .map((c) => ({
        ...c,
        start: Math.max(0, c.start - start),
        end: Math.min(duration, c.end - start),
      }));
  }
  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw Error('Invalid timestamp');
    const n = Math.round(seconds * 1000),
      pad = (v, w = 2) => String(v).padStart(w, '0');
    return `${pad(Math.floor(n / 3600000))}:${pad(Math.floor(n / 60000) % 60)}:${pad(Math.floor(n / 1000) % 60)}:${pad(n % 1000, 3)}`;
  }
  function parseTime(value) {
    const m = /^(\d{2,}):([0-5]\d):([0-5]\d)[:,.](\d{3})$/.exec(value.trim());
    if (!m) throw Error('Use HH:MM:SS:MMM (e.g. 00:01:24:467)');
    const n = Number(m[1]) * 3600000 + Number(m[2]) * 60000 + Number(m[3]) * 1000 + Number(m[4]);
    if (!Number.isSafeInteger(n)) throw Error('Timestamp out of range');
    return n / 1000;
  }
  const api = {
    formatTime,
    parseTime,
    tracks,
    active,
    replace,
    shift,
    split,
    merge,
    wrap,
    overlaps,
    clip,
    keys,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.SubTools = api;
})(globalThis);
