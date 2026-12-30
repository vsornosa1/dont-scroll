(() => {
  const TICK = 250, MAX_MARKS = 400, CLOSE_AFTER = 20000, DENIED_AFTER = 15000, FLUSH_EVERY = 5000;
  const AD = /^(ad|anuncio|promoted|promocionado|publicidad|patrocinado|sponsored)$/i;

  const t = chrome.i18n.getMessage;
  const key = siteFor(location.hostname);
  if (!key) return;
  const site = SITES[key], stateKey = `state:${key}`;
  const freshState = () => ({ count: 0, ms: 0 }); // ms: tiempo mirando la red en esta visita
  let settings = Core.resolve(null, Object.keys(SITES)), state = freshState(), marks = [], consent = false;
  const seen = new Set(), done = new WeakSet(); // posts ya contados en esta carga de la página
  let badge, wall, note = '', noteUntil = 0;
  let closeAt = 0; // > 0: popup abierto en esta pestaña
  let access = 'unknown'; // unknown → asking → in | out
  let denied = null; // { opened, until } si la abriste hace poco
  let backAt = 0; // cuándo podrás volver a abrirla

  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
    return 'h' + (h >>> 0);
  }

  function read(el) {
    const all = el.innerText || '';
    const text = site.text ? [...el.querySelectorAll(site.text)].map((n) => n.innerText).join('\n') : '';
    const ad = [...el.querySelectorAll('span, p')].some((n) => AD.test(n.textContent.trim()) && !(site.text && n.closest(site.text)));
    return { id: site.id?.(el) || hash((text || all).slice(0, 300)), text: text || all, ad };
  }

  // Algunas (LinkedIn) meten el feed en un iframe de su mismo dominio.
  const roots = () => [document, ...[...document.querySelectorAll('iframe')].map((f) => {
    try { return f.contentDocument; } catch { return null; }
  }).filter(Boolean)];

  // Plan B si los selectores fallan: la lista de main cuyos hijos grandes suman más altura.
  let guess = null, guessAt = 0;
  const big = (parent) => [...parent.children].filter((c) => c.offsetHeight > 150 && c.offsetWidth > 300);
  function guessPosts() {
    if (!guess?.isConnected || Date.now() - guessAt > 3000) {
      guessAt = Date.now();
      guess = null;
      let best = 0;
      for (const el of roots().flatMap((d) => [...d.querySelectorAll('main, main div, main ul, main section')])) {
        if (el.childElementCount < 3) continue;
        const kids = big(el);
        const total = kids.reduce((sum, c) => sum + c.offsetHeight, 0);
        if (kids.length >= 3 && total > best) { best = total; guess = el; }
      }
    }
    return guess ? big(guess) : [];
  }

  // Solo el contenedor exterior: algunas redes anidan elementos que cumplen el selector.
  function posts() {
    const found = roots().flatMap((d) => [...d.querySelectorAll(site.posts)]).filter((el) => !el.parentElement?.closest(site.posts));
    if (found.length) return found;
    return site.guess?.test(location.pathname) ? guessPosts() : [];
  }
  // En Shorts, Reels y similares cada vídeo tiene su dirección.
  const videoInUrl = () => {
    const id = site.video?.exec(location.pathname)?.[1];
    return id && { id: `v:${id}`, text: document.title, ad: false };
  };
  // Has llegado al post: su borde superior ya ha subido del 60 % de la pantalla.
  const reached = (el) => {
    const r = el.getBoundingClientRect();
    return r.height > 40 && r.top < innerHeight * 0.6 && r.bottom > -2 * innerHeight;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    return r.height > 40 && h >= Math.min(r.height, innerHeight) / 2;
  };

  // El contador lo lleva background.js, para que sea el mismo en todas las pestañas de la red.
  let pendingMs = 0, sending = false, flushedAt = 0;
  async function send(posts) {
    sending = true;
    const ms = pendingMs;
    pendingMs = 0;
    flushedAt = Date.now();
    const res = await chrome.runtime.sendMessage({ type: 'count', site: key, posts, ms }).catch(() => null);
    sending = false;
    if (!res) {
      pendingMs += ms;
      return;
    }
    state = res.state;
    if (res.reached) {
      closeAt = Date.now() + CLOSE_AFTER;
      backAt = res.until;
    }
    render();
  }

  // El post del centro de la pantalla.
  function readMiddle() {
    const middle = innerHeight / 2;
    const dist = (el) => {
      const r = el.getBoundingClientRect();
      return Math.max(r.top - middle, middle - r.bottom, 0);
    };
    const el = posts().filter(visible).sort((a, b) => dist(a) - dist(b))[0];
    if (!el) return null;
    done.add(el);
    return read(el);
  }

  function mark(useful) {
    const post = videoInUrl() || readMiddle();
    if (!post) return;
    const wasBad = seen.has(post.id) && !Core.isUseful(post, marks);
    marks = [...marks.filter((m) => m.id !== post.id), { id: post.id, useful, tokens: Core.tokens(post.text) }].slice(-MAX_MARKS);
    chrome.storage.local.set({ marks });
    const seenBefore = seen.has(post.id);
    seen.add(post.id);
    send([{ id: post.id, useful, remark: useful || (seenBefore && !wasBad) }]);
    note = useful ? `✓ ${t('useful')}` : `✗ ${t('notUseful')}`;
    noteUntil = Date.now() + 1500;
    render();
  }

  // Sin innerHTML: YouTube y otras webs lo prohíben (Trusted Types).
  const h = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  function host(position, css, ...children) {
    const el = document.createElement('div');
    el.style.cssText = `all:initial;position:fixed;${position}`;
    const root = el.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    root.adoptedStyleSheets = [sheet];
    root.append(...children);
    document.documentElement.append(el);
    return { el, root };
  }

  const closeTab = () => chrome.runtime.sendMessage({ type: 'close' }).catch(() => {});

  // Pregunta si puedes entrar o si ya abriste esta red hace poco.
  async function enter() {
    access = 'asking';
    const nav = performance.getEntriesByType('navigation')[0]?.type;
    const returning = nav === 'reload' || nav === 'back_forward';
    const res = await chrome.runtime.sendMessage({ type: 'enter', site: key, returning }).catch(() => null);
    if (!res) { access = 'unknown'; return; }
    access = res.ok ? 'in' : 'out';
    if (!res.ok) {
      denied = res;
      backAt = res.until;
      closeAt = Date.now() + DENIED_AFTER;
    }
    tick();
  }

  const clock = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  function icon() {
    const make = (tag, attrs) => {
      const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      return el;
    };
    const svg = make('svg', { viewBox: '0 0 128 128', 'aria-hidden': 'true' });
    svg.append(make('rect', { width: 128, height: 128, rx: 28, fill: '#c7372f' }), make('path', {
      d: 'M34 34l30 30 30-30M30 92h68', fill: 'none', stroke: '#fff', 'stroke-width': 14, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    }));
    return svg;
  }

  // Dice qué ha pasado, por qué (lo eligió el usuario) y cuándo puede volver.
  function showWall() {
    const min = Math.floor((denied ? Date.now() - denied.opened : state.ms) / 60000);
    const time = `${min < 1 ? '<1' : min} min`;
    const canReturnNow = backAt <= closeAt;
    const info = denied ? {
      title: t('waitTitle', site.name),
      why: t('waitWhy', String(settings.sites[key].minutes)),
      stats: [[time, t('statOpened')], [clock(backAt), t('statBack')]],
    } : {
      title: t('limitTitle', site.name),
      why: t('limitWhy', String(settings.limit)) + (canReturnNow ? '' : ` ${t('limitBack', clock(backAt))}`),
      stats: [[String(settings.limit), t('statPosts')], [time, t('statVisit')]],
    };
    const closeButton = h('button', { className: 'main', textContent: t('closeNow'), onclick: closeTab });
    const box = h('div', { className: 'box' },
      h('div', { className: 'brand' }, icon(), 'dont-scroll'),
      h('h1', { id: 'h', textContent: info.title }),
      h('p', { id: 'why', textContent: info.why }),
      h('dl', {}, ...info.stats.map(([value, label]) => h('div', {}, h('dt', { textContent: label }), h('dd', { textContent: value })))),
      closeButton,
      h('button', { className: 'link', textContent: t('change'), onclick: () => chrome.runtime.sendMessage({ type: 'settings' }).catch(() => {}) }),
      h('div', { className: 'left' }, h('span', { id: 't' }), h('div', { className: 'track' }, h('div', { className: 'bar' }))));
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'h');
    box.setAttribute('aria-describedby', 'why');
    wall = host('inset:0;z-index:2147483647', `
      main{color-scheme:light dark;--bg:light-dark(#fff,#1d2024);--ink:light-dark(#16181b,#eeefef);--dim:light-dark(#5c636b,#a8afb6);--soft:light-dark(#f1f2f4,#2a2e33);
        position:absolute;inset:0;display:grid;place-items:center;overflow:auto;background:#000b;font:16px/1.5 system-ui,sans-serif;color:var(--ink)}
      .box{box-sizing:border-box;width:min(400px,100vw - 32px);margin:16px 0;padding:28px;border-radius:20px;background:var(--bg)}
      .brand{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600;color:var(--dim)}svg{width:24px;height:24px}
      h1{margin:20px 0 8px;font-size:24px;line-height:1.25;text-wrap:balance}p{margin:0;color:var(--dim)}
      dl{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0 24px}
      dl div{display:flex;flex-direction:column-reverse;justify-content:flex-end;padding:14px 16px;border-radius:12px;background:var(--soft)}
      dt{font-size:13px;line-height:1.35;color:var(--dim)}dd{margin:0;font-size:26px;line-height:1.25;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
      button{display:block;width:100%;font:inherit;cursor:pointer;border:0;border-radius:10px}
      button:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
      .main{padding:12px;font-weight:600;color:var(--bg);background:var(--ink)}
      .link{margin-top:4px;padding:10px;font-size:14px;color:var(--dim);background:none}.link:hover{text-decoration:underline}
      .left{margin-top:12px;font-size:13px;text-align:center;color:var(--dim);font-variant-numeric:tabular-nums}
      .track{height:4px;margin-top:8px;border-radius:2px;background:var(--soft);overflow:hidden}
      .bar{height:100%;border-radius:2px;background:#c7372f;transform-origin:left;animation:left ${closeAt - Date.now()}ms linear forwards}
      @keyframes left{to{transform:scaleX(0)}}
      @media(prefers-reduced-motion:reduce){.track{display:none}}`,
    h('main', {}, box));
    closeButton.focus();
    document.documentElement.style.overflow = 'hidden';
  }

  function reset() {
    wall?.el.remove();
    badge?.el.remove();
    if (wall) document.documentElement.style.overflow = '';
    wall = badge = denied = null;
    closeAt = 0;
    access = 'unknown';
  }

  function render() {
    const exempt = site.exempt(location.pathname);
    const closing = closeAt > 0;

    if (closing && !wall?.el.isConnected) showWall();
    if (closing) {
      const s = Math.max(0, Math.ceil((closeAt - Date.now()) / 1000));
      wall.root.querySelector('#t').textContent = t('closingIn', String(s));
      document.querySelectorAll('video, audio').forEach((v) => v.pause());
      if (s === 0) closeTab();
    }

    if (!badge?.el.isConnected) {
      badge = host('left:12px;bottom:12px;z-index:2147483646;pointer-events:none',
        'div{background:#14171ae6;color:#f2f2f0;font:13px system-ui,sans-serif;padding:5px 10px;border-radius:6px}', h('div'));
    }
    badge.el.style.display = closing || exempt ? 'none' : 'block';
    badge.root.querySelector('div').textContent = Date.now() < noteUntil ? note
      : `${state.count}/${settings.limit} posts`;
    return closing || exempt;
  }

  let lastTick = 0;
  function trackTime() {
    const now = Date.now();
    // El tope evita sumar el rato que el equipo estuvo suspendido.
    if (access === 'in' && !closeAt && !document.hidden) pendingMs += Math.min(now - lastTick, 2 * TICK);
    lastTick = now;
  }

  function tick() {
    if (!chrome.runtime?.id) return clearInterval(timer); // extensión recargada
    if (!consent || !settings.sites[key].on) {
      if (badge || wall) reset();
      return;
    }
    trackTime();
    const paused = render();
    if (paused || document.hidden) return;
    if (access === 'unknown') enter();
    if (access !== 'in' || sending) return;
    const found = [];
    const add = (post) => {
      if (seen.has(post.id)) return;
      seen.add(post.id);
      found.push({ id: post.id, useful: Core.isUseful(post, marks) });
    };
    const video = videoInUrl();
    if (video) add(video);
    for (const el of video || site.reading?.test(location.pathname) ? [] : posts()) {
      if (done.has(el) || !reached(el)) continue;
      done.add(el);
      add(read(el));
    }
    if (found.length || Date.now() - flushedAt > FLUSH_EVERY) send(found);
  }

  let queued = false;
  document.addEventListener('scroll', () => {
    if (queued || !timer) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; tick(); });
  }, { capture: true, passive: true });

  window.addEventListener('keydown', (e) => {
    if (wall) {
      if (!['Tab', 'Enter'].includes(e.key) && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopImmediatePropagation(); }
      return;
    }
    if (!e.altKey || e.ctrlKey || e.metaKey || !['KeyS', 'KeyN'].includes(e.code)) return;
    if (access !== 'in' || site.exempt(location.pathname)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) mark(e.code === 'KeyS');
  }, true);

  chrome.runtime.onMessage.addListener((msg, _, reply) => {
    if (msg === 'inside?') reply(access === 'in' ? key : null);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && access === 'in' && chrome.runtime?.id) send([]);
  });
  window.addEventListener('pagehide', () => {
    if (access === 'in' && chrome.runtime?.id) chrome.runtime.sendMessage({ type: 'leave', site: key, ms: pendingMs }).catch(() => {});
  });

  const apply = (d) => {
    if ('settings' in d) settings = Core.resolve(d.settings, Object.keys(SITES));
    if ('consent' in d) consent = !!d.consent;
    if ('marks' in d) marks = d.marks || [];
    if (stateKey in d) state = { ...freshState(), ...d[stateKey] };
  };
  let timer;
  chrome.storage.local.get(['settings', 'marks', 'consent', stateKey]).then((d) => {
    apply(d);
    chrome.storage.onChanged.addListener((c) => apply(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.newValue]))));
    timer = setInterval(tick, TICK);
    tick();
  });
})();
