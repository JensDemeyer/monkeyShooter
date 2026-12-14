'use strict';

/**
 * Tests van de webserver (server.js + lib/static.js): startscherm, statische bestanden met
 * cache en gzip, veiligheid. Draait op een nepspel; de echte games staan in contract.test.js.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { start } = require('./helpers');
const { fakeModule } = require('./fake-game');

test('het startscherm en de gedeelde bestanden worden geserveerd, gecomprimeerd en met cache', async () => {
  const s = await start({ games: [fakeModule()] });
  try {
    const home = await s.get('/');
    assert.equal(home.status, 200);
    assert.match(home.headers['content-type'], /text\/html/);
    assert.match(home.body.toString(), /Kies je game/);

    for (const file of ['/hub.css', '/hub.js', '/shared/store.js', '/shared/admin.css']) {
      assert.equal((await s.get(file)).status, 200, `${file} bestaat`);
    }

    const js = await s.get('/shared/admin.js', { 'Accept-Encoding': 'gzip' });
    assert.equal(js.status, 200);
    assert.equal(js.headers['content-encoding'], 'gzip');
    assert.match(zlib.gunzipSync(js.body).toString(), /createAdmin/);
    const plain = await s.get('/shared/admin.js');
    assert.equal(plain.headers['content-encoding'], undefined, 'zonder gzip-ondersteuning krijg je gewone tekst');
    assert.match(plain.body.toString(), /createAdmin/);

    const again = await s.get('/shared/admin.js', { 'If-None-Match': js.headers.etag });
    assert.equal(again.status, 304, 'ongewijzigd bestand = 304');
  } finally {
    await s.stop();
  }
});

test('onbekende en onveilige adressen', async () => {
  const s = await start({ games: [fakeModule()] });
  try {
    assert.equal((await s.get('/nope.js')).status, 404);
    assert.notEqual((await s.get('/..%2Fserver.js')).status, 200, 'geen bestanden buiten public');
    assert.notEqual((await s.get('/..%2F..%2Fpackage.json')).status, 200);
    assert.equal((await s.get('/%')).status, 400, 'kapotte URL-codering');
    const redirect = await s.get('/shared');
    assert.equal(redirect.status, 301, 'een map zonder slash wordt doorgestuurd');
    assert.equal(redirect.headers.location, '/shared/');
  } finally {
    await s.stop();
  }
});

test('/api/games beschrijft elke game voor het startscherm', async () => {
  const s = await start({ games: [fakeModule('een'), fakeModule('twee')] });
  try {
    const res = await s.get('/api/games');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /json/);
    assert.equal(res.headers['cache-control'], 'no-store');
    const api = JSON.parse(res.body.toString());
    assert.deepEqual(api.games.map((g) => g.id), ['een', 'twee']);
    for (const g of api.games) {
      assert.deepEqual(Object.keys(g).sort(), ['admin', 'blurb', 'card', 'humans', 'icon', 'id', 'joinMode', 'kind', 'max', 'name', 'paused', 'phase', 'phases', 'players'].sort());
      assert.equal(g.humans, 0);
      assert.equal(g.admin, null);
      assert.equal(g.phase, 'idle');
    }
    assert.ok(Array.isArray(api.urls));
  } finally {
    await s.stop();
  }
});
