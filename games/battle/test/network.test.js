'use strict';

/** Netwerktests voor Bananen-battle via de echte server (HTTP + WebSocket): meedoen, kaart, snapshots en admin-berichten. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('../../../test/helpers');
const { WEAPONS } = require('../config');

test('battle over het netwerk: mensen + bots, kaart en snapshots, max 4 mensen', async () => {
  const s = await start();
  try {
    const first = await s.join('battle', 'Solo');
    assert.equal(first.welcome.weapons.length, WEAPONS.length);
    assert.ok(first.welcome.weapons.every((w) => w.speed > 0), 'client krijgt kogelsnelheid voor soepel tekenen');
    const map = await s.waitFor(first, (m) => m.t === 'map');
    assert.ok(map.obs.length > 0 && map.zones.length > 0);
    const roster = await s.waitFor(first, (m) => m.t === 'roster' && m.players.length === 3);
    assert.equal(roster.players.filter((p) => p.bot).length, 2, 'twee bots vullen aan');
    assert.ok(roster.players.filter((p) => p.bot).every((p) => p.skill === 1));

    first.send(JSON.stringify({ t: 'input', dx: 1, dy: 0, ang: 0, f: 1 }));
    const snap = await s.waitFor(first, (m) => m.t === 's' && m.p.length === 3);
    const me = snap.p.find((r) => r[0] === first.welcome.id);
    assert.ok(me.length >= 22, 'spelerrij bevat wapen, rol, schil en kroon-velden');
    assert.ok(Number.isInteger(snap.ts) && snap.lim === 15 && snap.nb === -1);

    s.admin(first, { a: 'rules', rules: { fill: 2 } });
    await s.waitFor(first, (m) => m.t === 'roster' && m.players.length === 2 && m.rules.fill === 2);

    for (let i = 0; i < 3; i++) await s.join('battle', `P${i}`);
    const fifth = await s.connect('battle');
    fifth.send(JSON.stringify({ t: 'join', name: 'Te laat' }));
    await s.waitFor(fifth, (m) => m.t === 'full');
    assert.equal([...s.app.rooms.get('battle').game.players.values()].filter((p) => p.bot).length, 0, 'bij 4 mensen geen bots');
  } finally {
    await s.stop();
  }
});

test('admin-bericht restart: de ronde begint opnieuw en matchNo loopt op', async () => {
  const s = await start();
  try {
    const boss = await s.join('battle', 'Admin');
    const game = s.app.rooms.get('battle').game;
    assert.equal(game.matchNo, 1);

    s.admin(boss, { a: 'restart' });
    const snap = await s.waitFor(boss, (m) => m.t === 's' && m.mn === 2, 'snapshot van ronde 2');
    assert.equal(snap.ph, 'countdown');
    assert.equal(game.matchNo, 2);
  } finally {
    await s.stop();
  }
});

test('admin-bericht addBot: voegt een bot van het gekozen niveau toe', async () => {
  const s = await start();
  try {
    const boss = await s.join('battle', 'Admin');
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.length === 3);

    s.admin(boss, { a: 'addBot', skill: 2 });
    const roster = await s.waitFor(boss, (m) => m.t === 'roster' && m.players.length === 4, 'vierde deelnemer');
    const bots = roster.players.filter((p) => p.bot);
    assert.equal(bots.length, 3);
    assert.ok(bots.some((p) => p.skill === 2), 'de nieuwe bot heeft het gevraagde niveau');
    assert.equal(roster.rules.fill, 4, 'het aantal deelnemers gaat mee omhoog');
  } finally {
    await s.stop();
  }
});
