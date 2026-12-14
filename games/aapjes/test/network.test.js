'use strict';

/** Rooktest via de echte server (HTTP + WebSocket): meedoen, kaart en snapshots, een klas kiezen en een bot toevoegen. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('../../../test/helpers');

test('netwerk: meedoen in Aapjes-aanval, kaart en snapshots, klas kiezen en een bot toevoegen', async () => {
  const s = await start();
  try {
    const ws = await s.join('aapjes', 'Anna');
    const welcome = ws.welcome;
    assert.ok(welcome.world && welcome.world.w > 0, 'welkom bevat de wereld');
    assert.ok(welcome.upgrades.length > 0, 'welkom bevat de upgrades');
    assert.equal(welcome.classes.length, 35, 'welkom bevat de hele klassenboom');
    assert.ok(Array.isArray(welcome.tiers) && welcome.tiers.length === 3, 'welkom bevat de klas-levels');

    const map = await s.waitFor(ws, (m) => m.t === 'map', 'map');
    assert.ok(map.obs.length > 0 && map.zones.length > 0, 'speler krijgt de kaart met obstakels');
    await s.waitFor(ws, (m) => m.t === 'me', 'me');
    const snap = await s.waitFor(ws, (m) => m.t === 's' && m.p.length === 1, 'snapshot met 1 speler');
    assert.equal(snap.p[0][0], welcome.id, 'de speler staat in de snapshot');

    // klas kiezen: eerst het level op 5 zetten in het echte spel, daarna het netwerkbericht sturen
    const game = s.app.rooms.get('aapjes').game;
    const p = game.players.get(welcome.id);
    p.level = 5;
    game.refreshClass(p);
    ws.send(JSON.stringify({ t: 'cls', id: 'healer' }));
    const me = await s.waitFor(ws, (m) => m.t === 'me' && m.cls === 'healer', 'me met klas healer');
    assert.equal(me.cls, 'healer');

    // admin voegt een bot toe: de nieuwe spelerslijst bevat hem
    s.admin(ws, { a: 'addBot' });
    const roster = await s.waitFor(ws, (m) => m.t === 'roster' && m.players.length === 2 && m.players.some((r) => r.bot), 'roster met bot');
    assert.equal(roster.players.filter((r) => r.bot).length, 1);
  } finally {
    await s.stop();
  }
});
