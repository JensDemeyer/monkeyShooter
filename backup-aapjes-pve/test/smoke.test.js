'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { Game, BOSSES } = require('../game');
const { createGameServer } = require('../server');

function botInput(game, p) {
  const alive = game.monkeys.filter((m) => !m.dead);
  let target = null;
  let best = Infinity;
  for (const m of alive) {
    const d = Math.hypot(m.x - p.x, m.y - p.y);
    if (d < best) {
      best = d;
      target = m;
    }
  }
  const input = { dx: 0, dy: 0, f: false, ang: p.ang };
  if (target) {
    input.ang = Math.atan2(target.y - p.y, target.x - p.x);
    input.f = true;
    if (best < 200) {
      input.dx = (p.x - target.x) / best;
      input.dy = (p.y - target.y) / best;
    }
  }
  return input;
}

function pickRandomUpgrades(game) {
  for (const p of game.players.values()) {
    while (p.pending > 0 && p.choices) game.chooseUpgrade(p, p.choices[0]);
  }
}

test('golven worden groter en zwaarder, spelers worden sterker', () => {
  const game = new Game();
  const players = ['A', 'B', 'C', 'D'].map((n) => game.addPlayer(n));
  assert.equal(game.addPlayer('E'), null, 'vijfde speler moet geweigerd worden');

  const waveInfo = {};
  for (let i = 0; i < 30 * 60 * 25 && game.wave < 12 && game.phase !== 'over'; i++) {
    for (const p of players) {
      p.hp = p.st.maxHp; // deze test gaat over groei, niet over overleven
      game.setInput(p, botInput(game, p));
    }
    game.step(1 / 30);
    pickRandomUpgrades(game);
    if (game.phase === 'wave' && !waveInfo[game.wave]) waveInfo[game.wave] = { total: game.waveTotal };
    game.snapshot();
  }

  assert.ok(game.wave >= 6, `bots haalden slechts golf ${game.wave}`);
  assert.ok(waveInfo[game.wave].total > waveInfo[1].total * 2, 'aantal aapjes moet flink toenemen');
  const lvl = Math.min(...players.map((p) => p.level));
  assert.ok(lvl > 3, 'spelers moeten levelen');
  const upgradeCount = (p) => Object.values(p.ups).reduce((a, b) => a + b, 0);
  assert.ok(players.every((p) => upgradeCount(p) > 2), 'spelers moeten upgrades hebben gekozen');
});

test('aapjes worden moeilijker: meer HP en schade per golf', () => {
  const game = new Game();
  game.addPlayer('A');
  game.wave = 1;
  game.spawnMonkey(0);
  game.wave = 10;
  game.spawnMonkey(0);
  const [early, late] = game.monkeys;
  assert.ok(late.maxHp > early.maxHp * 2);
  assert.ok(late.dmg > early.dmg);
});

test('game over na dood van iedereen en daarna herstart', () => {
  const game = new Game();
  const p = game.addPlayer('Solo');
  game.timer = 0;
  game.step(0.1);
  assert.equal(game.phase, 'wave');
  game.hurtPlayer(p, 1e6);
  game.step(0.1);
  assert.equal(game.phase, 'over');
  game.timer = 0;
  game.step(0.1);
  assert.equal(game.wave, 0);
  assert.equal(p.alive, true);
});

test('bomen en rotsen blokkeren spelers en kogels', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  game.obstacles = [{ kind: 1, x: 600, y: 450, r: 30, v: 0 }];
  game.crates = [];
  game.zones = [];
  game.phase = 'wave';
  game.freeze = 1000;
  game.spawnMonkey(0, 800, 450);
  const target = game.monkeys[0];
  p.x = 520;
  p.y = 450;
  game.setInput(p, { dx: 1, dy: 0, ang: 0, f: 1 });
  for (let i = 0; i < 60; i++) game.step(1 / 30);
  assert.ok(p.x <= 600 - 30 - 18 + 0.01, `speler liep door de rots: x=${p.x}`);
  assert.equal(target.hp, target.maxHp, 'de rots moet de banaan opvangen');
});

test('rollen: snel vooruit, onkwetsbaar, daarna even wachten', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  game.obstacles = [];
  game.crates = [];
  game.zones = [];
  p.x = 300;
  p.y = 450;
  game.setInput(p, { dx: 1, dy: 0, ang: 0, d: 1 });
  game.step(1 / 30);
  assert.ok(p.dashT > 0 && p.inv > 0 && p.dashCd > 2);
  for (let i = 0; i < 6; i++) game.step(1 / 30);
  assert.ok(p.x - 300 > 120, `rol was te kort: ${p.x - 300}`);
  const cd = p.dashCd;
  game.setInput(p, { dx: 1, dy: 0, ang: 0, d: 1 });
  game.step(1 / 30);
  assert.ok(p.dashT <= 0 && p.dashCd < cd, 'tweede rol meteen erna mag niet');
});

test('power-ups: superster, ijsvlaag en bananenbom', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  game.obstacles = [];
  game.crates = [];
  game.zones = [];
  game.phase = 'wave';
  game.spawnMonkey(0, 1000, 600);
  game.spawnMonkey(0, 1100, 700);
  const m = game.monkeys[0];

  game.applyPickup({ kind: 1, x: p.x, y: p.y }, p);
  const hp = p.hp;
  game.hurtPlayer(p, 50);
  assert.equal(p.hp, hp, 'superster maakt onkwetsbaar');

  game.applyPickup({ kind: 3, x: p.x, y: p.y }, p);
  const x0 = m.x;
  for (let i = 0; i < 15; i++) game.step(1 / 30);
  assert.equal(m.x, x0, 'bevroren aapjes blijven staan');

  game.applyPickup({ kind: 2, x: p.x, y: p.y }, p);
  assert.ok(game.monkeys.every((o) => o.dead), 'bananenbom verslaat de aapjes');
  assert.ok(game.snapshot().ev.some((e) => e[0] === 'bo'));
});

test('elke wereld heeft een eigen baas die aanvalt, boos wordt en beloont', () => {
  assert.equal(BOSSES.length, 6);
  for (let kind = 0; kind < BOSSES.length; kind++) {
    const game = new Game();
    const players = [game.addPlayer('A'), game.addPlayer('B')];
    game.wave = (kind + 1) * 5 - 1;
    game.buildMap(game.wave + 1);
    game.timer = 0;
    game.step(1 / 30);
    assert.equal(game.biome, kind, 'baaswereld hoort bij golf');

    const events = [];
    let attacked = false;
    let boss = null;
    for (let i = 0; i < 30 * 30; i++) {
      for (const p of players) p.star = 999;
      game.step(1 / 30);
      boss = boss || game.monkeys.find((m) => m.type === 4);
      if (boss && (game.hazards.length || game.ebullets.length)) attacked = true;
      events.push(...game.snapshot().ev);
    }
    assert.ok(boss, `baas ${kind} verschijnt`);
    assert.ok(attacked, `baas ${kind} valt aan met kogels of waarschuwingscirkels`);

    boss.hp = boss.maxHp * 0.6;
    game.step(1 / 30);
    game.damageMonkey(boss, 1e9, false, players[0], true);
    const ev = game.snapshot().ev;
    assert.ok(ev.some((e) => e[0] === 'bk'), 'verslagen baas geeft feestje');
    assert.ok(game.pickups.length >= 3, 'baas laat cadeautjes vallen');
    assert.ok([...events, ...ev].some((e) => e[0] === 'bp'), 'baas wordt boos in volgende fase');
  }
});

test('een gevallen speler wordt gered als een maatje er naast staat', () => {
  const game = new Game();
  const a = game.addPlayer('A');
  const b = game.addPlayer('B');
  game.obstacles = [];
  game.crates = [];
  game.phase = 'wave';
  game.freeze = 1000;
  game.spawnMonkey(0, 1500, 100);
  game.hurtPlayer(b, 1e6);
  assert.equal(b.alive, false);
  a.x = b.x + 30;
  a.y = b.y;
  for (let i = 0; i < 70; i++) game.step(1 / 30);
  assert.equal(b.alive, true, 'maatje moet gered zijn');
  assert.ok(b.hp > 0);
});

test('na een baas begint een nieuwe wereld met nieuwe obstakels', () => {
  const game = new Game();
  game.addPlayer('A');
  game.wave = 5;
  game.endWave();
  assert.equal(game.biome, 1);
  assert.ok(game.mapDirty && game.obstacles.length > 0);
  assert.ok(game.obstacles.every((o) => Math.hypot(o.x - 800, o.y - 450) > 190), 'midden blijft vrij');
});

test('max 4 spelers over het netwerk, 5e krijgt "full"', async () => {
  const app = createGameServer();
  const port = await app.listen(0, '127.0.0.1');
  const open = [];
  const connect = () =>
    new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}`);
      ws.msgs = [];
      ws.on('message', (d) => ws.msgs.push(JSON.parse(d.toString())));
      ws.on('open', () => resolve(ws));
      open.push(ws);
    });
  const waitFor = async (ws, pred) => {
    for (let i = 0; i < 100; i++) {
      const hit = ws.msgs.find(pred);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('timeout');
  };

  try {
    const clients = [];
    for (let i = 0; i < 4; i++) {
      const ws = await connect();
      ws.send(JSON.stringify({ t: 'join', name: `P${i}` }));
      await waitFor(ws, (m) => m.t === 'welcome');
      clients.push(ws);
    }
    const fifth = await connect();
    fifth.send(JSON.stringify({ t: 'join', name: 'Te laat' }));
    await waitFor(fifth, (m) => m.t === 'full');

    const first = clients[0];
    const welcome = first.msgs.find((m) => m.t === 'welcome');
    const map = await waitFor(first, (m) => m.t === 'map');
    assert.ok(map.obs.length > 0 && map.zones.length > 0, 'speler krijgt de kaart met obstakels');
    first.send(JSON.stringify({ t: 'input', dx: 1, dy: 0, ang: 0, f: 1 }));
    const snap = await waitFor(first, (m) => m.t === 's' && m.p.length === 4 && m.b.length > 0);
    assert.equal(snap.p.length, 4);
    const me = snap.p.find((r) => r[0] === welcome.id);
    assert.ok(me.length >= 19, 'spelerrij bevat rol/buff/redden-velden');
    assert.ok(me[1] > 800 - 120, 'speler beweegt naar rechts');

    clients[3].close();
    await new Promise((r) => setTimeout(r, 200));
    const sixth = await connect();
    sixth.send(JSON.stringify({ t: 'join', name: 'Invaller' }));
    await waitFor(sixth, (m) => m.t === 'welcome');
  } finally {
    await app.close();
  }
});
