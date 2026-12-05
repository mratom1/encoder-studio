/* Shared timeline math. Coordinates are normalized to source video dimensions. */
(function (root) {
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const finite = (v, f = 0) => (Number.isFinite(Number(v)) ? Number(v) : f);
  function settings(l, duration) {
    let a = l.motion || {},
      start = clamp(finite(a.start), 0, duration),
      end = a.timed ? clamp(finite(a.end, duration), 0, duration) : duration;
    if (!a.timed) start = 0;
    return {
      start,
      end,
      fadeIn: Math.max(0, finite(a.fadeIn)),
      fadeOut: Math.max(0, finite(a.fadeOut)),
      moving: !!a.moving,
      endX: clamp(finite(a.endX, l.x), 0, 1),
      endY: clamp(finite(a.endY, l.y), 0, 1),
      rotation: clamp(finite(a.rotation), -360, 360),
    };
  }
  function at(l, t, duration) {
    let a = settings(l, duration);
    if (t < a.start || t >= a.end || a.end <= a.start) return null;
    let p = clamp((t - a.start) / (a.end - a.start), 0, 1),
      alpha = Math.min(
        1,
        a.fadeIn ? (t - a.start) / a.fadeIn : 1,
        a.fadeOut ? (a.end - t) / a.fadeOut : 1,
      );
    return {
      ...l,
      x: a.moving ? l.x + (a.endX - l.x) * p : l.x,
      y: a.moving ? l.y + (a.endY - l.y) * p : l.y,
      opacity: l.opacity * clamp(alpha, 0, 1),
      rotation: a.rotation,
    };
  }
  function dynamic(l) {
    let a = l.motion || {};
    return !!(a.timed || a.fadeIn || a.fadeOut || a.moving || a.rotation || l.animated);
  }
  const api = { settings, at, dynamic };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Watermark = api;
})(typeof window === 'undefined' ? globalThis : window);
