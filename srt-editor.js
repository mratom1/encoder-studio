function stamp(t) {
  let n = Math.round(t * 1000);
  return `${String(Math.floor(n / 3600000)).padStart(2, '0')}:${String(Math.floor(n / 60000) % 60).padStart(2, '0')}:${String(Math.floor(n / 1000) % 60).padStart(2, '0')},${String(n % 1000).padStart(3, '0')}`;
}
function serialize(cues) {
  if (!Array.isArray(cues) || cues.length > 100000) throw Error('Invalid subtitles');
  return cues
    .map((c, i) => {
      if (
        !Number.isFinite(c.start) ||
        !Number.isFinite(c.end) ||
        c.start < 0 ||
        c.end <= c.start ||
        typeof c.text !== 'string' ||
        !c.text.trim()
      )
        throw Error('Invalid cue ' + (i + 1));
      return `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text.trim()}\n`;
    })
    .join('\n');
}
module.exports = { stamp, serialize };
