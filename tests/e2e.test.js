// Carga la extensión en Chromium sobre páginas simuladas. No toca las webs reales.
const { test } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { chromium } = require('playwright');

const EXT = path.join(__dirname, '../extension');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const box = (tag, attrs, inner) => `<${tag} ${attrs} style="display:block;height:500px">${inner}</${tag}>`;

const FEEDS = {
  x: ['https://x.com/home', (i) => box('article', 'data-testid="tweet"', `<a href="/u/status/${i}"><time>1h</time></a><p data-testid="tweetText">post ${i}</p>`)],
  linkedin: ['https://www.linkedin.com/feed/', (i) => box('div', `class="feed-shared-update-v2" data-urn="u:${i}"`, `post ${i}`)],
  instagram: ['https://www.instagram.com/', (i) => box('article', '', `<a href="/p/abc${i}/">post</a>`)],
  facebook: ['https://www.facebook.com/', (i) => box('div', `aria-posinset="${i}"`, `post ${i}`)],
  tiktok: ['https://www.tiktok.com/foryou', (i) => box('div', 'data-e2e="recommend-list-item-container"', `video ${i}`)],
  youtube: ['https://www.youtube.com/', (i) => box('ytd-rich-item-renderer', '', `<a href="/watch?v=abc${i}">v</a>`)],
  reddit: ['https://www.reddit.com/', (i) => box('shreddit-post', `id="t3_${i}"`, `post ${i}`)],
  threads: ['https://www.threads.com/', (i) => box('div', 'data-pressable-container="true"', `<a href="/@a/post/abc${i}">post</a>`)],
};
const plain = (i) => box('div', '', `post ${i}`);

async function browser(t, settings, item, consent = true) {
  const c = await chromium.launchPersistentContext('', {
    channel: 'chromium', viewport: { width: 1000, height: 600 }, locale: 'es-ES',
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  const errors = [];
  t.after(() => c.close());
  const sw = c.serviceWorkers()[0] || await c.waitForEvent('serviceworker');
  await wait(800); // la página de ajustes se abre sola al instalar
  const html = (x) => `<!doctype html><body style="margin:0"><main>${Array.from({ length: 12 }, (_, i) => x(i + 1)).join('')}</main>`;
  await c.route(/^https:/, (r) => {
    const key = Object.keys(FEEDS).find((k) => new URL(FEEDS[k][0]).host === new URL(r.request().url()).host);
    // Trusted Types como en YouTube: falla si se usa innerHTML en la página.
    r.fulfill({ contentType: 'text/html; charset=utf-8', headers: { 'content-security-policy': "require-trusted-types-for 'script'" }, body: key ? html(item || FEEDS[key][1]) : '' });
  });
  if (consent) await sw.evaluate(() => chrome.storage.local.set({ consent: 1 }));
  if (settings) await sw.evaluate((s) => chrome.storage.local.set({ settings: s }), settings);
  return {
    c, sw, errors,
    open: async (url) => {
      const p = await c.newPage();
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(url);
      await wait(700);
      return p;
    },
  };
}
const shadow = (p, sel) => p.evaluate((s) => [...document.documentElement.children].filter((e) => e.style.display !== 'none').map((e) => e.shadowRoot?.querySelector(s)?.innerText).find(Boolean), sel);
const popup = (p) => shadow(p, '[role=alertdialog]');
const badge = (p) => shadow(p, ':host > div:not([role])');
const scrollTo = async (p, i) => { await p.evaluate((y) => window.scrollTo(0, y), i * 500); await wait(350); };
const allOn = (extra) => ({ limit: 15, sites: Object.fromEntries(Object.keys(FEEDS).map((k) => [k, { on: true, minutes: 30 }])), ...extra });

test('extensión', { concurrency: 3 }, async (t) => {
  const run = [];
  const it = (name, fn) => run.push(t.test(name, fn));

  it('cuenta los posts al hacer scroll en cada red', async (t) => {
    const b = await browser(t, allOn());
    for (const [key, [url]] of Object.entries(FEEDS)) {
      const p = await b.open(url);
      const got = [await badge(p)];
      for (const i of [1, 2]) { await scrollTo(p, i); got.push(await badge(p)); }
      await scrollTo(p, 0); // volver arriba no recuenta
      got.push(await badge(p));
      assert.deepEqual(got, ['1/15 posts', '2/15 posts', '3/15 posts', '3/15 posts'], key);
      await p.close();
    }
    assert.deepEqual(b.errors, []);
  });

  it('cuenta vídeos por su dirección y deja ver un vídeo suelto', async (t) => {
    const b = await browser(t, allOn(), () => '');
    const p = await b.open('https://www.youtube.com/shorts/aaa');
    for (const id of ['bbb', 'ccc', 'bbb']) { await p.evaluate((i) => history.pushState({}, '', `/shorts/${i}`), id); await wait(350); }
    assert.equal(await badge(p), '3/15 posts');
    await p.evaluate(() => history.pushState({}, '', '/watch?v=x'));
    await wait(350);
    assert.equal(await badge(p), undefined);
  });

  it('deduce el feed si fallan los selectores', async (t) => {
    const b = await browser(t, null, plain);
    const p = await b.open(FEEDS.linkedin[0]);
    await scrollTo(p, 1);
    assert.equal(await badge(p), '2/15 posts');
  });

  it('avisa, cierra la pestaña y no deja reabrir', async (t) => {
    const b = await browser(t, { limit: 3, sites: { x: { on: true, minutes: 20 } } });
    const [url] = FEEDS.x;
    let p = await b.open(url);
    await p.reload(); // recargar dentro de la visita vale
    await wait(600);
    assert.equal(await popup(p), undefined);
    await p.keyboard.press('Alt+s'); // me aporta: a cero
    await wait(1800);
    assert.equal(await badge(p), '0/3 posts');
    await p.goto('about:blank');
    await wait(300); // deja que se guarde el tiempo de la página anterior
    await b.sw.evaluate(async () => { // simula 12 minutos ya acumulados
      const { 'state:x': s } = await chrome.storage.local.get('state:x');
      await chrome.storage.local.set({ 'state:x': { ...s, ms: 12 * 60000 } });
    });
    await p.goto(url); // sigue siendo la misma visita
    await wait(600);
    const closed = p.waitForEvent('close', { timeout: 24000 });
    for (const i of [1, 2, 3]) await scrollTo(p, i);
    const text = await popup(p);
    assert.match(text, /(límite en|limit on) X/);
    assert.match(text, /(a los|at) 3 posts/);
    assert.match(text, /12 min/);
    assert.match(text, /\d\d?:\d\d/, 'dice cuándo puedes volver');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/popup.png` });
    await closed;

    p = await b.open(url);
    assert.match(await popup(p), /(esperar|wait) 20 min/);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/wait.png` });
    const { opened, now } = await b.sw.evaluate(async () => ({ opened: (await chrome.storage.local.get('opened:x'))['opened:x'], now: Date.now() }));
    assert(now - opened < 60000);
    await p.reload();
    await wait(600);
    assert(await popup(p), 'recargar no quita el aviso');
    await p.waitForEvent('close', { timeout: 18000 });

    p = await b.open('https://x.com/messages');
    assert.equal(await popup(p), undefined);
    await p.close();
    await b.sw.evaluate(() => chrome.storage.local.set({ 'opened:x': Date.now() - 21 * 60000 }));
    p = await b.open(url);
    assert.equal(await popup(p), undefined, 'pasados sus 20 minutos');
    assert.deepEqual(b.errors, []);
  });

  it('todas las pestañas de una red comparten el contador', async (t) => {
    const b = await browser(t, allOn({ limit: 6 }));
    const url = FEEDS.x[0];
    const a = await b.open(url);
    for (const i of [1, 2]) await scrollTo(a, i);
    // Abre el post 3, ya contado, en otra pestaña: esta simulación enseña los mismos posts desde el 1.
    const popped = b.c.waitForEvent('page');
    await a.evaluate(() => { window.open('/u/status/3', '_blank'); });
    const c = await popped;
    await wait(1200);
    assert.deepEqual([await badge(a), await badge(c)], ['3/6 posts', '3/6 posts'], 'no se cuenta dos veces');
    await scrollTo(c, 3);
    assert.deepEqual([await badge(a), await badge(c)], ['4/6 posts', '4/6 posts'], 'la otra se actualiza');
    await a.bringToFront();
    await a.reload();
    await wait(700);
    assert.equal(await badge(a), '4/6 posts', 'recargar no recuenta');
    // Las dos a la vez no se pisan.
    await Promise.all([scrollTo(a, 4), scrollTo(c, 4)]);
    assert.deepEqual([await badge(a), await badge(c)], ['5/6 posts', '5/6 posts']);
    const li = await b.open(FEEDS.linkedin[0]);
    assert.equal(await badge(li), '1/6 posts', 'cada red lleva el suyo');
    await a.bringToFront();
    await scrollTo(a, 5);
    assert.match(await popup(a), /6 posts/);
    assert.deepEqual(b.errors, []);
  });

  it('Reddit: abrir un post para leerlo no suma', async (t) => {
    const b = await browser(t, allOn());
    const feed = await b.open(FEEDS.reddit[0]);
    await scrollTo(feed, 1);
    assert.equal(await badge(feed), '2/15 posts');
    // La página del post trae ids distintos a los del feed: aun así no debe contar.
    await b.c.route('**/comments/**', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><shreddit-post id="otro" style="display:block;height:900px">post 2, texto completo</shreddit-post>' }));
    const popped = b.c.waitForEvent('page');
    await feed.evaluate(() => { window.open('/r/a/comments/2/titulo/', '_blank'); });
    const post = await popped;
    await wait(1200);
    await scrollTo(post, 1);
    assert.deepEqual([await badge(feed), await badge(post)], ['2/15 posts', '2/15 posts']);
    await post.close();
    await feed.bringToFront();
    await scrollTo(feed, 2);
    assert.equal(await badge(feed), '3/15 posts', 'el feed sigue contando');
    assert.deepEqual(b.errors, []);
  });

  it('no hace nada hasta aceptar el aviso de privacidad', async (t) => {
    const b = await browser(t, null, null, false);
    const p = await b.open(FEEDS.x[0]);
    await scrollTo(p, 2);
    assert.equal(await badge(p), undefined);
    const stored = () => b.sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)));
    assert.deepEqual(await stored(), []);
    const o = await b.open(`chrome-extension://${b.sw.url().split('/')[2]}/options.html`);
    assert(await o.isHidden('#main'));
    if (process.env.SHOTS) await o.screenshot({ path: `${process.env.SHOTS}/consent.png` });
    await o.click('#accept');
    assert(await o.isVisible('#main'));
    assert(await o.isHidden('#accept'));
    await p.bringToFront();
    await wait(800);
    assert.match(await badge(p), /\/15 posts/);
    assert.deepEqual(b.errors, []);
  });

  it('ajustes: activar redes y minutos', async (t) => {
    const b = await browser(t);
    const p = await b.open(FEEDS.instagram[0]);
    assert.equal(await badge(p), undefined, 'apagada por defecto');
    const o = await b.open(`chrome-extension://${b.sw.url().split('/')[2]}/options.html`);
    await o.check('#on-instagram');
    await o.fill('#minutes-instagram', '5000');
    await o.fill('#limit', '80');
    await o.press('#limit', 'Tab');
    assert.equal(await o.inputValue('#limit'), '50');
    await o.fill('#limit', '20');
    await o.press('#limit', 'Tab');
    await o.waitForSelector('#saved:not(:empty)');
    assert.equal(await o.inputValue('#minutes-instagram'), '1440');
    if (process.env.SHOTS) await o.screenshot({ path: `${process.env.SHOTS}/options.png`, fullPage: true });
    await p.bringToFront();
    await wait(800);
    assert.equal(await badge(p), '1/20 posts');
    await o.uncheck('#on-instagram');
    await wait(500);
    assert.equal(await badge(p), undefined);
    assert.deepEqual(b.errors, []);
  });

  await Promise.all(run);
});
