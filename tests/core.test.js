const test = require('node:test');
const assert = require('node:assert');
const Core = require('../extension/core.js');
const { SITES, siteFor } = require('../extension/sites.js');
const manifest = require('../extension/manifest.json');
const keys = Object.keys(SITES);

test('ajustes por defecto y migración desde la 1.4', () => {
  const d = Core.resolve(undefined, keys);
  assert.equal(d.limit, 15);
  assert.deepEqual(keys.filter((k) => d.sites[k].on), ['x', 'linkedin']);
  assert.equal(Core.resolve({ limit: 200 }, keys).limit, 50);
  const old = Core.resolve({ limit: 8, cooldown: 45, interests: ['ia'] }, keys);
  assert.equal(old.limit, 8);
  assert.deepEqual(old.sites.x, { on: true, minutes: 45 });
});

test('clamp', () => {
  assert.equal(Core.clamp('', 0, 10, 7), 7);
  assert.equal(Core.clamp('99', 0, 10, 7), 10);
  assert.equal(Core.clamp('0', 0, 10, 7), 0);
});

test('aprende de las marcas', () => {
  const marks = [];
  for (let i = 0; i < 5; i++) marks.push({ id: `g${i}`, useful: true, tokens: ['postgres'] }, { id: `b${i}`, useful: false, tokens: ['liderazgo'] });
  assert(Core.isUseful({ id: 'n', text: 'Postgres' }, marks));
  assert(!Core.isUseful({ id: 'n', text: 'Liderazgo' }, marks));
  assert(!Core.isUseful({ id: 'n', text: 'Postgres', ad: true }, marks));
  assert(!Core.isUseful({ id: 'n', text: 'Postgres' }, marks.slice(0, 4)));
});

test('dominios: reconoce las redes, no imitaciones, y coinciden con el manifest', () => {
  assert.equal(siteFor('www.linkedin.com'), 'linkedin');
  assert.equal(siteFor('x.com'), 'x');
  assert.equal(siteFor('netflix.com'), undefined);
  const hosts = keys.flatMap((k) => SITES[k].hosts.map((h) => `*://*.${h}/*`));
  assert.deepEqual(manifest.content_scripts[0].matches.toSorted(), hosts.toSorted());
});

test('distingue leer un post de recorrer una lista', () => {
  const reading = (site, p) => SITES[site].reading.test(p);
  for (const p of ['/r/es/comments/1abc2d/un_titulo/', '/comments/1abc2d', '/r/pics/gallery/1abc2d', '/user/ana/comments/1abc2d/hola/']) assert(reading('reddit', p), p);
  for (const p of ['/', '/r/es/', '/r/es/hot/', '/user/ana/comments/']) assert(!reading('reddit', p), p);
  for (const p of ['/nasa/posts/pfbid0abc', '/groups/12/posts/34/', '/permalink.php', '/photo/']) assert(reading('facebook', p), p);
  for (const p of ['/', '/groups/12/', '/nasa', '/photographer']) assert(!reading('facebook', p), p);
});

test('los dos idiomas tienen los mismos textos', () => {
  const es = require('../extension/_locales/es/messages.json'), en = require('../extension/_locales/en/messages.json');
  assert.deepEqual(Object.keys(es), Object.keys(en));
});
