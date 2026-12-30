// Todo lo que depende de cada red. Si una cambia su web, se arregla aquí.
//   hosts   dominios (incluye subdominios); añádelos también en manifest.json
//   posts   selector de cada publicación del feed
//   id      identificador estable de una publicación; si falta, se usa un hash del texto
//   text    selector del texto; si falta, se usa todo el contenido
//   video   ruta que cambia con cada vídeo (Shorts, Reels): cuenta uno por dirección
//   exempt  rutas que ni cuentan ni se bloquean
//   reading página de un solo post: abrirlo para leerlo no suma
//   guess   rutas donde, si `posts` no encuentra nada, se deduce el feed por su forma
const link = (selector, re) => (el) => el.querySelector(selector)?.getAttribute('href')?.match(re)?.[1];
const attr = (...names) => (el) => names.map((n) => el.getAttribute(n)).find(Boolean);

// Tu perfil de X no cuenta como feed.
function isOwnXProfile(path) {
  const own = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href')?.toLowerCase();
  const p = path.toLowerCase();
  return !!own && (p === own || p.startsWith(own + '/'));
}

const SITES = {
  x: {
    name: 'X',
    hosts: ['x.com', 'twitter.com'],
    posts: 'article[data-testid="tweet"]',
    text: '[data-testid="tweetText"]',
    id: link('a[href*="/status/"]:has(time)', /status\/(\d+)/),
    exempt: (p) => /^\/(messages|notifications|settings|compose|i\/chat|i\/flow|login)(\/|$)/.test(p) || isOwnXProfile(p),
    guess: /^\/home/,
  },
  linkedin: {
    name: 'LinkedIn',
    hosts: ['linkedin.com'],
    posts: '.feed-shared-update-v2, [data-id^="urn:li:activity"], [data-testid="mainFeed"] [role="listitem"]',
    text: '.update-components-text, .feed-shared-inline-show-more-text, [data-testid="expandable-text-box"]',
    id: attr('data-urn', 'data-id'),
    exempt: (p) => /^\/(messaging|notifications|in|mynetwork|jobs|login|checkpoint|uas|authwall)(\/|$)/.test(p),
    guess: /^\/feed/,
  },
  instagram: {
    name: 'Instagram',
    hosts: ['instagram.com'],
    posts: 'main article',
    id: link('a[href*="/p/"], a[href*="/reel/"]', /\/(?:p|reel)\/([^/?]+)/),
    video: /^\/reels\/([^/]+)/,
    exempt: (p) => /^\/(direct|accounts|notifications)(\/|$)/.test(p),
    guess: /^\/$/,
  },
  facebook: {
    name: 'Facebook',
    hosts: ['facebook.com'],
    posts: '[role="feed"] > div, [data-pagelet^="FeedUnit"], [aria-posinset]',
    video: /^\/reel\/(\d+)/,
    reading: /^\/([^/]+\/posts\/.|groups\/[^/]+\/(posts|permalink)\/.|permalink\.php|story\.php|photo(\.php|\/|$))/,
    exempt: (p) => /^\/(messages|notifications|settings|login|checkpoint|recover)(\/|$|\.php)/.test(p),
    guess: /^\/(home\.php)?$/,
  },
  tiktok: {
    name: 'TikTok',
    hosts: ['tiktok.com'],
    posts: '[data-e2e="recommend-list-item-container"], article[data-scroll-index]',
    video: /^\/@[^/]+\/video\/(\d+)/,
    exempt: (p) => /^\/(messages|login|setting)(\/|$)/.test(p),
  },
  youtube: {
    name: 'YouTube',
    hosts: ['youtube.com'],
    posts: 'ytd-rich-item-renderer, ytm-rich-item-renderer',
    id: link('a[href*="/watch?v="], a[href*="/shorts/"]', /(?:v=|shorts\/)([\w-]+)/),
    video: /^\/shorts\/([\w-]+)/,
    // Ver un vídeo concreto no es hacer scroll.
    exempt: (p) => /^\/(watch|embed|live|playlist|account)(\/|$)/.test(p),
  },
  reddit: {
    name: 'Reddit',
    hosts: ['reddit.com'],
    posts: 'shreddit-post, #siteTable > .thing.link',
    id: attr('id', 'data-fullname'),
    reading: /\/(comments|gallery)\/[a-z0-9]+/i,
    exempt: (p) => /^\/(message|chat|notifications|settings|login|register)(\/|$)/.test(p),
  },
  threads: {
    name: 'Threads',
    hosts: ['threads.com', 'threads.net'],
    posts: '[data-pressable-container="true"]',
    id: link('a[href*="/post/"]', /\/post\/([^/?]+)/),
    exempt: (p) => /^\/(messages|activity|settings|login)(\/|$)/.test(p),
    guess: /^\/$/,
  },
};

const siteFor = (host) => Object.keys(SITES).find((k) => SITES[k].hosts.some((h) => host === h || host.endsWith('.' + h)));

if (typeof module !== 'undefined') module.exports = { SITES, siteFor };
