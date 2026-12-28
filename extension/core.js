// Lógica pura, sin DOM y sin red.
const Core = (() => {
  const LIMIT = 15, MAX_LIMIT = 50, MINUTES = 30;
  const ON_BY_DEFAULT = ['x', 'linkedin'];
  const MIN_MARKS = 5; // marcas de cada tipo antes de fiarse de lo aprendido
  const STOP = new Set(('para como pero esta este esto estos estas porque cuando donde desde hasta sobre entre ' +
    'todo todos toda todas tiene tienen hacer mucho muchos the and for that this with from you your are have ' +
    'has was were will what when they their not but can all una unos unas los las del que con por sin mas').split(' '));

  // Completa los ajustes guardados. `cooldown` es de la 1.4, cuando era común a todas las redes.
  function resolve(saved, siteKeys) {
    const s = saved || {};
    const sites = {};
    for (const k of siteKeys) {
      sites[k] = { on: ON_BY_DEFAULT.includes(k), minutes: s.cooldown ?? MINUTES, ...s.sites?.[k] };
    }
    return { limit: Math.min(s.limit ?? LIMIT, MAX_LIMIT), sites };
  }

  const clamp = (value, min, max, fallback) => {
    const n = Math.round(Number(value));
    return String(value).trim() === '' || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, n));
  };

  const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const tokens = (s) => [...new Set((normalize(s).match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => !STOP.has(w)))];

  // Naive Bayes sobre las marcas del usuario. > 0: se parece a lo que le aporta.
  function learned(text, marks) {
    const good = marks.filter((m) => m.useful), bad = marks.filter((m) => !m.useful);
    if (good.length < MIN_MARKS || bad.length < MIN_MARKS) return 0;
    let score = 0;
    for (const w of tokens(text)) {
      const g = good.filter((m) => m.tokens.includes(w)).length;
      const b = bad.filter((m) => m.tokens.includes(w)).length;
      if (g + b) score += Math.log((g + 1) / (good.length + 2)) - Math.log((b + 1) / (bad.length + 2));
    }
    return score;
  }

  function isUseful(post, marks) {
    const mark = marks.find((m) => m.id === post.id);
    if (mark) return mark.useful;
    return !post.ad && learned(post.text, marks) > 0;
  }

  return { MAX_LIMIT, resolve, clamp, tokens, isUseful };
})();
if (typeof module !== 'undefined') module.exports = Core;
