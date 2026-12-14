'use strict';

/** Spelregels van Aapjes-aanval: golven, rollen, power-ups, bazen, redden, de kaart en het snapshot-formaat. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game } = require('../game');
const { BOSSES } = require('../bosses');
const { DT, botInput, pickRandomUpgrades, clearMap } = require('./helpers');

test('golven worden groter en zwaarder, spelers worden sterker', () => {
  const game = new Game();
  const players = ['A', 'B', 'C', 'D'].map((n) => game.addPlayer(n));
  assert.equal(game.addPlayer('E'), null, 'vijfde speler moet geweigerd worden');

  const waveInfo = {};
  for (let i = 0; i < 60 * 60 * 12 && game.wave < 12 && game.phase !== 'over'; i++) {
    for (const p of players) {
      p.hp = p.st.maxHp; // deze test gaat over groei, niet over overleven
      game.setInput(p, botInput(game, p));
    }
    game.step(DT);
    pickRandomUpgrades(game);
    if (game.phase === 'wave' && !waveInfo[game.wave]) waveInfo[game.wave] = { total: game.waveTotal };
    if (i % 2) game.snapshot();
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
  for (let i = 0; i < 120; i++) game.step(DT);
  assert.ok(p.x <= 600 - 30 - 18 + 0.01, `speler liep door de rots: x=${p.x}`);
  assert.equal(target.hp, target.maxHp, 'de rots moet de banaan opvangen');
});

test('een nieuwe kaart of een kapot kratje werkt meteen door in het botsen', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  clearMap(game);
  p.x = 400;
  p.y = 400;
  game.pushOut(p, 18);
  assert.equal(p.x, 400, 'zonder obstakels wordt niemand weggeduwd');
  game.crates = [{ id: 9001, x: 405, y: 400, r: 20, hp: 10, maxHp: 10, dead: false }];
  game.pushOut(p, 18);
  assert.ok(Math.hypot(p.x - 405, p.y - 400) >= 38 - 0.01, 'kratje duwt de speler weg');
  game.crates[0].dead = true;
  p.x = 400;
  game.pushOut(p, 18);
  assert.equal(p.x, 400, 'een kapot kratje duwt niet meer');
});

test('rollen: snel vooruit, onkwetsbaar, daarna even wachten', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  clearMap(game);
  p.x = 300;
  p.y = 450;
  game.setInput(p, { dx: 1, dy: 0, ang: 0, d: 1 });
  game.step(DT);
  assert.ok(p.dashT > 0 && p.inv > 0 && p.dashCd > 2);
  for (let i = 0; i < 12; i++) game.step(DT);
  assert.ok(p.x - 300 > 120, `rol was te kort: ${p.x - 300}`);
  const cd = p.dashCd;
  game.setInput(p, { dx: 1, dy: 0, ang: 0, d: 1 });
  game.step(DT);
  assert.ok(p.dashT <= 0 && p.dashCd < cd, 'tweede rol meteen erna mag niet');
});

test('power-ups: superster, ijsvlaag en bananenbom', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  clearMap(game);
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
  for (let i = 0; i < 30; i++) game.step(DT);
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
    game.step(DT);
    assert.equal(game.biome, kind, 'baaswereld hoort bij golf');

    const events = [];
    let attacked = false;
    let boss = null;
    for (let i = 0; i < 60 * 30; i++) {
      for (const p of players) p.star = 999;
      game.step(DT);
      boss = boss || game.monkeys.find((m) => m.type === 4);
      if (boss && (game.hazards.length || game.ebullets.length)) attacked = true;
      events.push(...game.snapshot().ev);
    }
    assert.ok(boss, `baas ${kind} verschijnt`);
    assert.ok(attacked, `baas ${kind} valt aan met kogels of waarschuwingscirkels`);

    boss.hp = boss.maxHp * 0.6;
    game.step(DT);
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
  for (let i = 0; i < 140; i++) game.step(DT);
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

test('snapshot houdt het oude formaat en komt zonder verbinding', () => {
  const game = new Game();
  game.setRules({ bots: 1 });
  const p = game.addPlayer('A');
  game.step(DT);
  const snap = game.snapshot();
  for (const k of ['t', 'n', 'ts', 'ph', 'w', 'tm', 'left', 'best', 'bi', 'mv', 'fz', 'p', 'm', 'b', 'e', 'k', 'c', 'hz', 'ev']) assert.ok(k in snap, `veld ${k}`);
  assert.equal(snap.p.length, 2, 'bots staan ook in de snapshot');
  assert.ok(snap.p.every((row) => row.length >= 19));
  assert.equal(snap.p[0][0], p.id);
  assert.equal(snap.ph, 'break');
});

test('geen spelers: de game staat op idle en stept zonder werk', () => {
  const game = new Game();
  assert.equal(game.phase, 'idle');
  assert.equal(game.humanCount(), 0);
  game.step(DT);
  assert.equal(game.tick, 0);
  assert.deepEqual(game.roster(), []);
});

test('laat-binnenkomers beginnen op het gemiddelde level, nooit onder het beginlevel', () => {
  const game = new Game();
  const a = game.addPlayer('A');
  game.wave = 3;
  a.level = 6;
  const b = game.addPlayer('B');
  assert.equal(b.level, 6);
  assert.equal(b.pending, 5);
  assert.equal(b.choices.length, 3);
  game.removePlayer(b.id);
  a.level = 2;
  game.setRules({ startLevel: 4 });
  const c = game.addPlayer('C');
  assert.equal(c.level, 4);
});
