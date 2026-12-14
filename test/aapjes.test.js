'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game, RULES, PRESETS, BOSSES, BOT_SKILLS, BOT_NAMES, REVIVE_R } = require('../games/aapjes/game');
const mod = require('../games/aapjes');
const { defaults } = require('../lib/rules');

const DT = 1 / 60;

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
    } else {
      // Naar een ver doelwit toe en eromheen draaien: een werper-aap die achter een boom blijft staan,
      // moet je opzoeken (anders blijft de golf eindeloos duren).
      const side = Math.floor(game.time / 3) % 2 ? 1 : -1;
      const toward = best > 350 ? 1 : 0;
      const ux = (target.x - p.x) / best;
      const uy = (target.y - p.y) / best;
      input.dx = ux * toward - uy * side * 0.8;
      input.dy = uy * toward + ux * side * 0.8;
    }
  }
  return input;
}

function pickRandomUpgrades(game) {
  for (const p of game.players.values()) {
    while (p.pending > 0 && p.choices) game.chooseUpgrade(p, p.choices[0]);
  }
}

// Lege kaart: geen obstakels, kratten of zones.
function clearMap(game) {
  game.obstacles = [];
  game.crates = [];
  game.zones = [];
}

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function segDist2(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * abx + (py - ay) * aby) / len2)) : 0;
  return (ax + abx * t - px) ** 2 + (ay + aby * t - py) ** 2;
}

const bots = (game) => [...game.players.values()].filter((p) => p.bot);
const humans = (game) => [...game.players.values()].filter((p) => !p.bot);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* ---------- de oorspronkelijke spelregels ---------- */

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

/* ---------- regels ---------- */

test('standaardregels geven het oude gedrag', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  assert.deepEqual(game.rules, defaults(RULES));
  game.timer = 0;
  game.step(DT);
  assert.equal(game.wave, 1);
  assert.equal(game.waveTotal, 6, 'golf 1 met één speler');
  game.wave = 1;
  game.spawnMonkey(0);
  const m = game.monkeys.at(-1);
  assert.equal(m.maxHp, 20);
  assert.equal(m.dmg, 8);
  game.endWave();
  assert.equal(game.timer, 7);
  assert.equal(p.alive, true);
});

test('regels worden gecontroleerd en afgeknepen', () => {
  const game = new Game();
  const changed = game.setRules({ difficulty: 5, swarm: 99, startWave: 1, reviveTime: 'x', xpMul: 7, breakTime: 1, bots: 9, bogus: 1 });
  assert.deepEqual(changed.sort(), ['bots', 'breakTime', 'swarm']);
  assert.equal(game.rules.difficulty, 1, 'niet toegestane keuze wordt genegeerd');
  assert.equal(game.rules.swarm, 2);
  assert.equal(game.rules.breakTime, 3);
  assert.equal(game.rules.reviveTime, 2);
  assert.equal(game.rules.bots, 3, 'bots tot maximaal 3');
  assert.deepEqual(game.setRules({ swarm: 1.3 }), ['swarm']);
  assert.equal(game.rules.swarm, 1.25, 'schuifregels springen op hun stap');
  assert.deepEqual(game.setRules({ swarm: 1.25 }), [], 'geen verandering geeft een lege lijst');
  assert.deepEqual(game.setRules(null), []);
});

test('alle presets zijn geldig en bevatten de volledige regelset', () => {
  assert.ok(PRESETS.length >= 3 && PRESETS.length <= 4);
  const gameRules = RULES.filter((r) => !['maxPlayers', 'bots', 'botSkill'].includes(r.key)).map((r) => r.key);
  for (const preset of PRESETS) {
    assert.ok(preset.id && preset.name && preset.icon && preset.desc);
    assert.deepEqual(Object.keys(preset.rules).sort(), gameRules.sort(), `${preset.id} mist regels`);
    const game = new Game();
    game.setRules(preset.rules);
    for (const [k, v] of Object.entries(preset.rules)) assert.equal(game.rules[k], v, `${preset.id}.${k} is geen geldige waarde`);
  }
});

test('moeilijkheid schaalt HP en schade van de aapjes', () => {
  const stats = (difficulty) => {
    const game = new Game();
    game.addPlayer('A');
    game.setRules({ difficulty });
    game.wave = 1;
    game.spawnMonkey(0);
    return game.monkeys[0];
  };
  const easy = stats(0.7);
  const normal = stats(1);
  const hard = stats(2);
  assert.ok(Math.abs(easy.maxHp - 14) < 1e-9 && Math.abs(hard.maxHp - 40) < 1e-9);
  assert.ok(Math.abs(easy.dmg - 8 * 0.79) < 1e-9, 'schade ×(1+(v-1)·0,7)');
  assert.ok(Math.abs(hard.dmg - 8 * 1.7) < 1e-9);
  assert.equal(normal.maxHp, 20);

  // ook de kogels en rode cirkels van werpers en bazen worden zwaarder
  const shot = (difficulty) => {
    const game = new Game();
    const p = game.addPlayer('A');
    game.setRules({ difficulty });
    clearMap(game);
    game.phase = 'wave';
    game.wave = 1;
    p.x = 400;
    p.y = 450;
    p.star = 1e9;
    game.spawnMonkey(3, 700, 450);
    game.monkeys[0].atk = 0;
    game.step(DT);
    return game.ebullets[0].dmg;
  };
  assert.ok(Math.abs(shot(1) - 9) < 1e-9);
  assert.ok(Math.abs(shot(2) - 9 * 1.7) < 1e-9);
});

test('swarm bepaalt hoeveel aapjes een golf heeft', () => {
  const total = (swarm, wave = 0) => {
    const game = new Game();
    game.addPlayer('A');
    game.setRules({ swarm });
    game.wave = wave;
    game.startWave();
    return game.waveTotal;
  };
  assert.equal(total(1), 6);
  assert.equal(total(2), 12);
  assert.equal(total(0.5), 3);
  assert.ok(total(2, 9) > total(1, 9) * 1.8);
});

test('startWave en startLevel gelden bij het begin van de volgende run', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  game.timer = 0;
  game.step(DT);
  assert.equal(game.wave, 1);
  game.setRules({ startWave: 6, startLevel: 4 });
  assert.equal(game.wave, 1, 'de lopende run verandert niet');
  assert.equal(p.level, 1);
  assert.equal(game.command('restart'), true);
  assert.equal(game.wave, 5, 'de eerste golf wordt golf 6');
  assert.equal(game.biome, 1, 'kaart volgt de golf (golf 6 = tweede wereld)');
  assert.equal(p.level, 4);
  assert.equal(p.pending, 3);
  assert.equal(p.choices.length, 3);
  game.timer = 0;
  game.step(DT);
  assert.equal(game.wave, 6);

  const fresh = new Game();
  fresh.setRules({ startLevel: 3, startWave: 11 });
  const q = fresh.addPlayer('B');
  assert.equal(q.level, 3, 'eerste speler begint met het beginlevel');
  assert.equal(fresh.wave, 10);
  assert.equal(fresh.biome, 2);
});

test('redden duurt zo lang als de regel zegt', () => {
  const stepsToRevive = (reviveTime) => {
    const game = new Game();
    const a = game.addPlayer('A');
    const b = game.addPlayer('B');
    game.setRules({ reviveTime });
    clearMap(game);
    game.phase = 'wave';
    game.freeze = 1e9;
    game.spawnMonkey(0, 1500, 100);
    game.hurtPlayer(b, 1e6);
    a.x = b.x + REVIVE_R / 2;
    a.y = b.y;
    let n = 0;
    while (!b.alive && n < 600) {
      game.step(DT);
      n++;
    }
    return n;
  };
  assert.ok(Math.abs(stepsToRevive(1) - 60) <= 2);
  assert.ok(Math.abs(stepsToRevive(2) - 120) <= 2);
  assert.ok(Math.abs(stepsToRevive(4) - 240) <= 2);
});

test('pauzetijd geldt vanaf de volgende pauze en XP wordt vermenigvuldigd', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  game.phase = 'break';
  game.timer = 5;
  game.setRules({ breakTime: 15 });
  assert.equal(game.timer, 5, 'lopende pauze blijft zoals hij was');
  game.endWave();
  assert.equal(game.timer, 15);

  p.level = 10; // zo gaan we niet ongemerkt een level omhoog
  for (const [xpMul, xp] of [[0.5, 5], [1, 10], [2, 20], [3, 30]]) {
    game.setRules({ xpMul });
    p.xp = 0;
    game.giveXp(p, 10);
    assert.equal(p.xp, xp);
  }
});

test('drops schaalt de kans op een cadeautje van een verslagen aapje', () => {
  const dropsAt = (drops) => {
    const game = new Game();
    const p = game.addPlayer('A');
    game.setRules({ drops });
    p.level = 30;
    game.phase = 'wave';
    game.spawnMonkey(0, 900, 300);
    const real = Math.random;
    Math.random = () => 0.1; // net boven 6% en onder 12%
    try {
      game.killMonkey(game.monkeys[0], p);
    } finally {
      Math.random = real;
    }
    return game.pickups.length;
  };
  assert.equal(dropsAt(0.5), 0);
  assert.equal(dropsAt(1), 0);
  assert.equal(dropsAt(2), 1);
});

test('maxPlayers zakt nooit onder het aantal mensen en bepaalt wie er nog bij mag', () => {
  const game = new Game();
  ['A', 'B', 'C'].forEach((n) => game.addPlayer(n));
  assert.deepEqual(game.setRules({ maxPlayers: 1 }), ['maxPlayers']);
  assert.equal(game.rules.maxPlayers, 3);
  assert.equal(game.maxPlayers(), 3);
  assert.equal(game.addPlayer('D'), null, 'vol');
  assert.deepEqual(game.setRules({ maxPlayers: 3 }), [], 'geen echte verandering');
  game.setRules({ maxPlayers: 4 });
  assert.ok(game.addPlayer('D'));
});

/* ---------- AI-maatjes ---------- */

test('bots vullen aan tot de regel, krijgen een naam en een niveau', () => {
  const game = new Game();
  game.setRules({ bots: 2 });
  assert.equal(game.players.size, 0, 'zonder mensen geen bots');
  assert.equal(game.phase, 'idle');
  const a = game.addPlayer('Anna');
  assert.equal(game.players.size, 3);
  assert.equal(game.humanCount(), 1);
  const list = bots(game);
  assert.deepEqual(list.map((b) => b.name), BOT_NAMES.slice(0, 2));
  assert.ok(list.every((b) => b.skill === 1 && b.bot));
  const roster = game.roster();
  assert.deepEqual(roster.map((r) => r.bot), [false, true, true]);
  assert.equal(roster[0].skill, undefined);
  assert.equal(roster[1].skill, 1);
  assert.ok(new Set(roster.map((r) => r.slot)).size === 3 && new Set(roster.map((r) => r.color)).size === 3);
  assert.ok(game.rosterDirty);
  assert.equal(a.bot, false);
});

test('een mens gaat voor: er stapt een bot uit en hij komt terug als er plek is', () => {
  const game = new Game();
  game.setRules({ bots: 3 });
  const a = game.addPlayer('A');
  assert.equal(game.players.size, 4);
  const b = game.addPlayer('B');
  assert.ok(b, 'tweede mens past erbij');
  assert.equal(game.players.size, 4);
  assert.equal(bots(game).length, 2);
  assert.equal(game.rules.bots, 3, 'de wens blijft staan');
  game.removePlayer(b.id);
  assert.equal(bots(game).length, 3, 'bot komt terug');
  assert.equal(humans(game)[0], a);

  game.setRules({ maxPlayers: 2 });
  assert.equal(game.players.size, 2);
  assert.equal(game.rules.bots, 1, 'totaal blijft binnen maxPlayers');
  const c = game.addPlayer('C');
  assert.ok(c, 'bot maakt plaats voor een mens');
  assert.equal(bots(game).length, 0);
  assert.equal(game.players.size, 2);
  assert.equal(game.addPlayer('D'), null, 'twee mensen is vol');
});

test('dismissBot haalt hem weg en hij komt niet terug; addBot en niveaus', () => {
  const game = new Game();
  game.setRules({ bots: 2 });
  const a = game.addPlayer('A');
  const [b1, b2] = bots(game);
  assert.equal(game.dismissBot(a.id), false, 'een mens is geen bot');
  assert.equal(game.dismissBot(b1.id), true);
  assert.equal(game.rules.bots, 1);
  for (let i = 0; i < 5; i++) game.step(DT);
  assert.deepEqual(bots(game), [b2]);

  const extra = game.addBot(2);
  assert.equal(extra.skill, 2);
  assert.equal(game.rules.bots, 2);
  assert.equal(game.players.size, 3);
  game.setBotSkill(extra.id, 0);
  assert.equal(extra.skill, 0);
  game.setBotSkill(extra.id, 7);
  assert.equal(extra.skill, 0, 'ongeldig niveau wordt genegeerd');
  game.setBotSkill(a.id, 2);
  assert.equal(a.skill, 0, 'een mens heeft geen botniveau');

  const changed = game.setRules({ botSkill: 2 });
  assert.deepEqual(changed, ['botSkill']);
  assert.ok(bots(game).every((b) => b.skill === 2), 'het botniveau-regel zet alle bots op dat niveau');
  assert.ok(game.addBot(1), 'er is nog plek voor een bot');
  assert.equal(game.players.size, 4);
  assert.equal(game.addBot(), null, 'vol: geen extra bot');
  assert.equal(game.players.size, 4);
});

test('bots verdwijnen als alle mensen weg zijn', () => {
  const game = new Game();
  game.setRules({ bots: 3 });
  const a = game.addPlayer('A');
  const b = game.addPlayer('B');
  assert.equal(game.players.size, 4);
  game.removePlayer(a.id);
  assert.equal(bots(game).length, 3);
  game.removePlayer(b.id);
  assert.equal(game.players.size, 0);
  assert.equal(game.phase, 'idle');
  assert.equal(game.humanCount(), 0);
  game.step(DT);
  assert.equal(game.players.size, 0, 'idle maakt geen bots');
});

test('bots tellen mee voor aantallen, XP en levels', () => {
  const game = new Game();
  game.setRules({ bots: 2 });
  game.addPlayer('A');
  game.startWave();
  assert.equal(game.waveTotal, Math.round(6 * (0.65 + 0.35 * 3)));
  const bot = bots(game)[0];
  const before = bot.xp;
  game.giveXp(null, 40);
  assert.ok(bot.xp > before || bot.level > 1, 'bot krijgt XP zoals een mens');
});

test('bot beweegt, richt, schiet en verslaat aapjes', () => {
  const game = new Game();
  game.setRules({ bots: 1 });
  const human = game.addPlayer('Mens');
  const bot = bots(game)[0];
  clearMap(game);
  game.phase = 'wave';
  game.wave = 1;
  human.star = 1e9;
  human.x = 200;
  human.y = 800;
  bot.x = 800;
  bot.y = 450;
  game.spawnMonkey(0, 1100, 300);
  game.spawnMonkey(0, 1200, 600);
  game.spawnMonkey(0, 1000, 700);
  const start = { x: bot.x, y: bot.y };
  let fired = false;
  let moved = 0;
  for (let i = 0; i < 60 * 10 && !bot.kills; i++) {
    game.step(DT);
    if (bot.input.fire) fired = true;
    moved = Math.max(moved, dist(bot, start));
    assert.ok(Number.isFinite(bot.x) && Number.isFinite(bot.input.ang));
  }
  assert.ok(fired, 'bot schiet');
  assert.ok(moved > 30, `bot beweegt (${moved.toFixed(0)}px)`);
  assert.ok(bot.kills >= 1, 'bot verslaat een aapje');
});

test('bot houdt afstand tot aapjes en mikt vooruit op een lopend doelwit', () => {
  const game = new Game();
  game.setRules({ bots: 1 });
  const human = game.addPlayer('Mens');
  const bot = bots(game)[0];
  clearMap(game);
  game.phase = 'wave';
  game.freeze = 1e9;
  human.star = 1e9;
  human.x = 100;
  human.y = 850;
  bot.x = 800;
  bot.y = 450;
  game.spawnMonkey(0, 870, 450);
  const m = game.monkeys[0];
  const d0 = dist(bot, m);
  for (let i = 0; i < 40; i++) game.step(DT);
  assert.ok(dist(bot, m) > d0 + 40, 'bot loopt bij het aapje vandaan');

  // voorspellen: een doelwit dat dwars oploopt, de bot richt voor het doelwit uit
  const g2 = new Game();
  g2.setRules({ bots: 1 });
  g2.addPlayer('Mens');
  const b2 = bots(g2)[0];
  b2.skill = 2;
  clearMap(g2);
  g2.phase = 'wave';
  g2.freeze = 1e9;
  b2.x = 300;
  b2.y = 450;
  g2.spawnMonkey(0, 900, 300);
  const t = g2.monkeys[0];
  for (let i = 0; i < 90; i++) {
    t.y += 3; // 180 px/s omlaag; bevroren aapjes bewegen zelf niet
    g2.step(DT);
  }
  const straight = Math.atan2(t.y - b2.y, t.x - b2.x);
  assert.ok(b2.input.ang > straight + 0.02, `bot richt iets vóór het doelwit uit (${(b2.input.ang - straight).toFixed(3)} rad)`);
});

test('hogere botniveaus reageren sneller op een nieuw doelwit', () => {
  const firstFire = (skill) => {
    const game = new Game();
    game.setRules({ bots: 1 });
    const human = game.addPlayer('Mens');
    const bot = bots(game)[0];
    bot.skill = skill;
    clearMap(game);
    game.phase = 'wave';
    game.freeze = 1e9;
    human.star = 1e9;
    human.x = 100;
    human.y = 850;
    bot.x = 700;
    bot.y = 450;
    game.spawnMonkey(0, 950, 450);
    for (let i = 0; i < 120; i++) {
      game.step(DT);
      if (bot.input.fire) return i;
    }
    return 120;
  };
  const slow = firstFire(0);
  const fast = firstFire(2);
  assert.equal(BOT_SKILLS.length, 3);
  assert.ok(fast + 15 < slow, `pittig (${fast}) moet duidelijk sneller schieten dan makkelijk (${slow})`);
});

test('bot kiest zelf upgrades uit zijn keuzes', () => {
  const game = new Game();
  game.setRules({ bots: 1 });
  game.addPlayer('Mens');
  const bot = bots(game)[0];
  bot.pending = 2;
  game.rollChoices(bot);
  const first = bot.choices.slice();
  for (let i = 0; i < 30; i++) game.step(DT);
  assert.equal(bot.pending, 2, 'eerst even nadenken');
  for (let i = 0; i < 120; i++) game.step(DT);
  assert.equal(bot.pending, 0);
  const picked = Object.entries(bot.ups).flatMap(([id, n]) => Array(n).fill(id));
  assert.equal(picked.length, 2);
  assert.ok(first.includes(picked[0]), 'kiest uit de aangeboden keuzes');
  assert.ok(bot.dirty, 'keuze is doorgegeven');
});

test('bot pakt een hartje als zijn HP laag is en laat het anders liggen', () => {
  const run = (hp) => {
    const game = new Game();
    game.setRules({ bots: 1 });
    game.addPlayer('Mens');
    const bot = bots(game)[0];
    clearMap(game);
    game.timer = 1000;
    bot.x = 600;
    bot.y = 450;
    bot.hp = hp;
    game.pickups.push({ id: 9999, x: 850, y: 450, kind: 0, life: 18 });
    for (let i = 0; i < 60 * 4; i++) game.step(DT);
    return { game, bot };
  };
  const low = run(10);
  assert.ok(low.bot.hp >= 10 + low.bot.st.maxHp * 0.2 - 0.001, 'hartje opgepakt');
  assert.equal(low.game.pickups.length, 0);
  const full = run(100);
  assert.equal(full.game.pickups.length, 1, 'bij volle HP laat hij het hartje liggen (en hij kan het ook niet pakken)');
});

test('bot gaat een gevallen maatje redden', () => {
  const game = new Game();
  game.setRules({ bots: 1 });
  const human = game.addPlayer('Mens');
  const bot = bots(game)[0];
  clearMap(game);
  game.phase = 'wave';
  game.freeze = 1e9;
  game.spawnMonkey(0, 1500, 100);
  human.x = 250;
  human.y = 750;
  bot.x = 900;
  bot.y = 250;
  game.hurtPlayer(human, 1e6);
  assert.equal(human.alive, false);
  let n = 0;
  while (!human.alive && n < 60 * 20) {
    game.step(DT);
    n++;
  }
  assert.equal(human.alive, true, 'maatje moet gered zijn');
  assert.ok(n > 60, 'het kost tijd om erheen te lopen');
  assert.ok(dist(bot, human) < REVIVE_R * 1.5);
});

test('bot stapt uit een rode waarschuwingscirkel en ontwijkt een kogel', () => {
  const game = new Game();
  game.setRules({ bots: 1 });
  game.addPlayer('Mens').star = 1e9;
  const bot = bots(game)[0];
  clearMap(game);
  game.timer = 1000;
  bot.x = 760;
  bot.y = 450;
  game.addHazard(760, 450, 110, 3, 20);
  for (let i = 0; i < 60; i++) game.step(DT);
  assert.ok(dist(bot, { x: 760, y: 450 }) > 110 + 18, 'bot staat buiten de cirkel');

  // een kogel recht op een stilstaande bot: een mens zonder invoer wordt geraakt, de bot stapt opzij
  const aim = (target) => {
    const g = new Game();
    g.setRules({ bots: 1 });
    g.addPlayer('Mens');
    clearMap(g);
    g.timer = 1000;
    const who = target === 'bot' ? bots(g)[0] : humans(g)[0];
    const other = target === 'bot' ? humans(g)[0] : bots(g)[0];
    other.x = 100;
    other.y = 850;
    other.star = 1e9;
    who.x = 760;
    who.y = 450;
    g.shoot(560, 450, 0, 250, 9, 0);
    for (let i = 0; i < 90; i++) {
      g.updatePlayers(DT);
      g.updateEnemyBullets(DT);
    }
    return who.hp < who.st.maxHp;
  };
  assert.equal(aim('human'), true, 'controle: de kogel raakt een stilstaande speler');
  assert.equal(aim('bot'), false, 'de bot ontwijkt de kogel');
});

test('bots spelen een run zonder fouten en komen verder dan golf 1', () => {
  const game = new Game();
  game.setRules({ bots: 3 });
  const human = game.addPlayer('Mens');
  human.star = 1e9; // de mens doet niets; de bots moeten het werk doen
  let ups = 0;
  for (let i = 0; i < 60 * 90 && game.wave < 3; i++) {
    game.step(DT);
    if (i % 3 === 0) game.snapshot();
    for (const b of bots(game)) {
      assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && b.x >= 0 && b.x <= 1600 && b.y >= 0 && b.y <= 900, 'bot blijft op het veld');
      ups = Math.max(ups, Object.keys(b.ups).length);
    }
  }
  assert.ok(game.wave >= 3, `bots haalden slechts golf ${game.wave}`);
  assert.ok(bots(game).reduce((s, b) => s + b.kills, 0) > 10);
  assert.ok(ups > 0, 'bots kiezen upgrades');
});

/* ---------- admin-acties ---------- */

test('restart begint een nieuwe run met de huidige regels en laat bots staan', () => {
  const game = new Game();
  game.setRules({ bots: 1, startLevel: 2 });
  const p = game.addPlayer('A');
  assert.equal(game.command('nonsense'), false);
  game.timer = 0;
  game.step(DT);
  game.wave = 4;
  p.kills = 9;
  game.mapDirty = false;
  assert.equal(game.command('restart'), true);
  assert.equal(game.phase, 'break');
  assert.equal(game.wave, 0);
  assert.equal(game.timer, 5);
  assert.equal(p.kills, 0);
  assert.equal(p.level, 2);
  assert.ok(game.mapDirty, 'nieuwe kaart voor iedereen');
  assert.equal(game.players.size, 2, 'bot blijft');
  assert.equal(game.monkeys.length, 0);
  assert.equal(new Game().command('restart'), false, 'niets te herstarten zonder spelers');
});

test('skip rondt de golf meteen af, alleen tijdens een golf', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  assert.equal(game.command('skip'), false, 'in de pauze valt er niets over te slaan');
  game.timer = 0;
  game.step(DT);
  for (let i = 0; i < 90; i++) game.step(DT);
  assert.equal(game.phase, 'wave');
  assert.ok(game.monkeys.length > 0 || game.toSpawn.length > 0);
  game.snapshot();
  assert.equal(game.command('skip'), true);
  assert.equal(game.phase, 'break');
  assert.equal(game.monkeys.length + game.toSpawn.length, 0);
  assert.equal(game.timer, game.rules.breakTime);
  assert.ok(game.snapshot().ev.some((e) => e[0] === 'c'), 'golf telt als gehaald');
  assert.equal(p.alive, true);
});

test('heal geneest iedereen en haalt gevallen spelers terug', () => {
  const game = new Game();
  game.setRules({ bots: 1 });
  const a = game.addPlayer('A');
  const bot = bots(game)[0];
  clearMap(game);
  game.phase = 'wave';
  game.freeze = 1e9;
  game.spawnMonkey(0, 1500, 100);
  a.hp = 20;
  game.hurtPlayer(bot, 1e6);
  assert.equal(bot.alive, false);
  game.snapshot();
  assert.equal(game.command('heal'), true);
  assert.equal(a.hp, a.st.maxHp);
  assert.equal(bot.alive, true);
  assert.equal(bot.hp, bot.st.maxHp);
  assert.ok(game.snapshot().ev.some((e) => e[0] === 'r' && e[1] === bot.id));
  game.phase = 'over';
  assert.equal(game.command('heal'), false);
});

/* ---------- prestaties: het raster mag niets veranderen ---------- */

test('raster: kogels en bommen raken precies dezelfde aapjes als alles afzoeken', () => {
  const rnd = seeded(42);
  const game = new Game();
  const p = game.addPlayer('A');
  clearMap(game);
  game.phase = 'wave';
  game.wave = 8;
  game.freeze = 1e9;
  const types = [0, 1, 2, 3, 5, 6, 7, 4];
  for (let i = 0; i < 120; i++) game.spawnMonkey(types[i % types.length], 40 + rnd() * 1520, 40 + rnd() * 820);
  for (const m of game.monkeys) m.hp = m.maxHp = 1e9;

  for (let n = 0; n < 500; n++) {
    const ang = rnd() * Math.PI * 2;
    const x = 30 + rnd() * 1540;
    const y = 30 + rnd() * 840;
    const pierce = n % 3 === 2 ? 2 : 0;
    const splash = n % 2 ? 70 : 0;
    const b = {
      id: 1e6 + n, x, y, px: x, py: y, vx: Math.cos(ang) * 650, vy: Math.sin(ang) * 650, ang, dmg: 1000, crit: false, life: 0.9,
      pierce, splash, bounce: 0, burn: 0, frost: 0, owner: p.id, hit: null, dead: false,
    };
    const x1 = x + b.vx * DT;
    const y1 = y + b.vy * DT;

    const expected = game.monkeys.map(() => 0);
    let left = pierce;
    for (let i = 0; i < game.monkeys.length; i++) {
      const m = game.monkeys[i];
      if (segDist2(m.x, m.y, x, y, x1, y1) >= (m.r + 6) ** 2) continue;
      expected[i] += 1000;
      if (splash) {
        game.monkeys.forEach((o, j) => {
          if (j !== i && (o.x - m.x) ** 2 + (o.y - m.y) ** 2 < splash * splash) expected[j] += 500;
        });
      }
      if (left-- <= 0) break;
    }

    const before = game.monkeys.map((m) => m.hp);
    game.bullets.push(b);
    game.updateBullets(DT);
    game.bullets.length = 0;
    const got = game.monkeys.map((m, i) => before[i] - m.hp);
    assert.deepEqual(got, expected, `kogel ${n}`);
  }
});

test('aapjes worden uit elkaar geduwd, ook over rastergrenzen heen', () => {
  const rnd = seeded(7);
  const game = new Game();
  game.addPlayer('A');
  clearMap(game);
  game.phase = 'wave';
  game.freeze = 1e9;
  for (let i = 0; i < 60; i++) game.spawnMonkey(i % 5 === 0 ? 2 : 0, 700 + rnd() * 40, 400 + rnd() * 40);
  for (let i = 0; i < 120; i++) game.step(DT);
  let worst = Infinity;
  for (let i = 0; i < game.monkeys.length; i++) {
    for (let j = i + 1; j < game.monkeys.length; j++) {
      const a = game.monkeys[i];
      const b = game.monkeys[j];
      worst = Math.min(worst, dist(a, b) / (a.r + b.r));
    }
  }
  assert.ok(worst > 0.85, `aapjes liggen nog op elkaar (${worst.toFixed(2)})`);
});

/* ---------- de module voor de hub ---------- */

test('module: vorm, welkom, intro en admin-acties', () => {
  assert.equal(mod.id, 'aapjes');
  assert.equal(mod.schema, RULES);
  assert.equal(mod.presets, PRESETS);
  assert.deepEqual(mod.actions.map((a) => a.id), ['restart', 'skip', 'heal']);
  assert.ok(mod.actions.every((a) => a.label));

  const game = mod.create();
  const p = game.addPlayer('A');
  const welcome = mod.welcome(game, p);
  assert.equal(welcome.world.w, 1600);
  assert.ok(welcome.upgrades.length > 10 && welcome.mtypes.length === 9 && welcome.bosses.length === 6);
  p.dirty = true;
  const intro = mod.intro(game, p);
  assert.deepEqual(intro.map((m) => m.t), ['map', 'me']);
  assert.equal(p.dirty, false);

  const room = {
    game, sockets: new Map(), sent: [], synced: 0,
    send(ws, m) { this.sent.push([ws, m]); },
    syncRoster() { this.synced++; },
  };
  assert.equal(mod.admin(room, null, { a: 'addBot', skill: 2 }), true);
  const bot = bots(game)[0];
  assert.equal(bot.skill, 2);
  assert.equal(mod.admin(room, null, { a: 'botSkill', id: bot.id, skill: 0 }), true);
  assert.equal(bot.skill, 0);
  assert.equal(mod.admin(room, null, { a: 'skip' }), true);
  assert.equal(mod.admin(room, null, { a: 'heal' }), true);
  assert.equal(mod.admin(room, null, { a: 'restart' }), true);
  assert.equal(room.synced, 5, 'elke actie ververst de spelerslijst');
  assert.equal(mod.admin(room, null, { a: 'onbekend' }), false);
  assert.equal(room.synced, 5);

  // upgrade kiezen en doorsturen naar de speler zelf; bots hebben geen verbinding
  game.rollChoices(p);
  p.pending = 1;
  const choice = p.choices[0];
  mod.message(room, { player: p }, { t: 'pick', id: choice });
  assert.equal(p.pending, 0);
  assert.equal(p.ups[choice], 1);
  p.dirty = true;
  bot.dirty = true;
  room.sockets.set(p.id, 'ws-a');
  mod.afterSend(room);
  assert.equal(room.sent.length, 1);
  assert.equal(room.sent[0][0], 'ws-a');
  assert.equal(room.sent[0][1].t, 'me');
  assert.equal(p.dirty, false);
  assert.equal(bot.dirty, true);
  mod.afterSend(room);
  assert.equal(room.sent.length, 1, 'niets meer te sturen');
});

/* ---------- klassen (diep.io-achtig: sniper, healer, machinegeweer…) ---------- */

const CL = require('../games/aapjes/classes');

// Een speler direct een klas geven (level en stats kloppen dan mee).
function giveClass(game, p, id) {
  const lin = CL.lineage(id);
  p.level = Math.max(p.level, CL.TIERS[lin.length - 1]);
  p.cls = id;
  p.clsTier = lin.length;
  game.restat(p);
  game.refreshClass(p);
  p.hp = p.st.maxHp;
}

// Rustige wave zonder aapjes in beweging: genoeg voor tests over auras, kogels en stats.
function quietWave(n = 2) {
  const game = new Game();
  const players = [];
  for (let i = 0; i < n; i++) players.push(game.addPlayer(`P${i}`));
  clearMap(game);
  game.phase = 'wave';
  game.freeze = 1e9;
  game.spawnMonkey(0, 1500, 100);
  game.pickups = [];
  for (const p of players) {
    p.x = 400;
    p.y = 450;
  }
  return { game, players };
}

test('klassenboom: 5 basisklassen, 10 gespecialiseerd, 20 eindklassen, elk met twee keuzes eronder', () => {
  assert.deepEqual(CL.TIERS, [5, 12, 20]);
  const byTier = (t) => CL.CLASSES.filter((c) => c.tier === t);
  assert.equal(byTier(1).length, 5);
  assert.equal(byTier(2).length, 10);
  assert.equal(byTier(3).length, 20);
  assert.equal(new Set(CL.CLASSES.map((c) => c.id)).size, 35, 'unieke id\'s');
  assert.deepEqual(CL.CLASSES.map((c) => c.n), CL.CLASSES.map((_, i) => i + 1), 'nummers lopen van 1 en kloppen met BY_N');
  for (const c of CL.CLASSES) {
    assert.ok(c.name && c.icon && c.desc && /^\d+,\d+,\d+$/.test(c.color), `${c.id} is volledig beschreven`);
    if (c.tier === 1) assert.equal(c.parent, null);
    else assert.equal(CL.BY_ID.get(c.parent).tier, c.tier - 1, `${c.id} hangt onder een klas van de vorige stap`);
    if (c.tier < 3) assert.equal(CL.CHILDREN.get(c.id).length, c.tier === 1 || c.tier === 2 ? 2 : 0, `${c.id} heeft twee vervolgkeuzes`);
  }
  assert.deepEqual(['sniper', 'machine', 'healer', 'tank', 'bomber'], CL.optionsFor(null, 0, 5));
});

test('klassen stapelen: een eindklas draagt alles van zijn tak mee, en niets van een andere tak', () => {
  const sniper = CL.classMods('sniper');
  const assassin = CL.classMods('assassin');
  const deadeye = CL.classMods('deadeye');
  assert.ok(Math.abs(deadeye.dmg - 1.7 * 1.5 * 1.45) < 1e-9, 'schade vermenigvuldigt');
  assert.equal(deadeye.pierce, 1 + 1 + 3, 'doorboren telt op');
  assert.ok(Math.abs(deadeye.crit - 0.5) < 1e-9);
  assert.equal(deadeye.bullet, CL.BULLET.SNIPER, 'kogelsoort erft van de basisklas');
  assert.ok(assassin.dmg > sniper.dmg && deadeye.dmg > assassin.dmg);
  assert.equal(CL.classMods('flame').bullet, CL.BULLET.FLAME, 'eigen kogelsoort overschrijft');
  assert.equal(CL.classMods('hawk').bullets, 2, 'Jager +1, Havik +1');
  assert.equal(CL.classMods('crossbow').bullets, 0, 'Kruisboog haalt de tweede pijl weer weg');
  assert.equal(CL.classMods('sun').ring, 6);
  assert.equal(CL.classMods('wheel').ring, 3);
  assert.deepEqual(CL.classMods('angel').aura, { r: 290, heal: 15 }, 'aura: de nieuwste waarden gelden');
  assert.deepEqual(CL.classMods('drummer').aura, { r: 240, heal: 3, armor: 0.85, buff: 0.3 });
  assert.equal(CL.classMods('thorn').thorns, 1.2 + 2);
  assert.equal(CL.classMods(null), CL.NEUTRAL);
  assert.equal(CL.NEUTRAL.dmg, 1);
  assert.equal(CL.classMods('deadeye'), deadeye, 'resultaat wordt onthouden');
});

test('elke klas is speelbaar: schade, tempo en HP blijven binnen redelijke grenzen', () => {
  for (const c of CL.CLASSES) {
    const m = CL.classMods(c.id);
    const bullets = Math.max(1, 1 + m.bullets);
    const perDirection = m.dmg * m.rate * bullets; // schade per seconde richting één doelwit, ten opzichte van zonder klas
    assert.ok(perDirection >= 0.4 && perDirection <= 3.5, `${c.id}: schade per seconde ×${perDirection.toFixed(2)}`);
    assert.ok(m.spd >= 0.55 && m.spd <= 1.35, `${c.id}: tempo ×${m.spd.toFixed(2)}`);
    assert.ok(m.hp >= 0.85 && m.hp <= 4.2, `${c.id}: HP ×${m.hp.toFixed(2)}`);
    assert.ok(m.armor >= 0.4 && m.armor <= 1.2, `${c.id}: schade-opname ×${m.armor.toFixed(2)}`);
    assert.ok(Number.isFinite(m.life) && m.life > 0.3 && m.splash > -50, `${c.id}: bereik en ontploffing`);
  }
  const machine = CL.classMods('rain');
  assert.ok(machine.spd < 0.7, 'machinegeweer-eindklassen lopen echt trager');
  assert.ok(CL.classMods('bastion').spd < 0.7 && CL.classMods('ghost').spd > 1.1);
});

test('klassen worden gekozen op level 5, 12 en 20, en alleen in je eigen tak', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  assert.equal(p.classOpts, null);
  game.giveXp(p, 0);
  p.level = 4;
  game.refreshClass(p);
  assert.equal(p.classOpts, null, 'level 4: nog niets');

  p.level = 5;
  game.refreshClass(p);
  assert.deepEqual(p.classOpts, ['sniper', 'machine', 'healer', 'tank', 'bomber']);
  assert.equal(game.chooseClass(p, 'assassin'), false, 'geen stap overslaan');
  assert.equal(game.chooseClass(p, 'bestaat-niet'), false);
  assert.equal(p.cls, null);
  const hpBefore = p.st.maxHp;
  assert.equal(game.chooseClass(p, 'tank'), true);
  assert.equal(p.cls, 'tank');
  assert.ok(p.st.maxHp > hpBefore * 1.6, 'Bewaker heeft veel meer HP');
  assert.equal(p.hp, p.st.maxHp, 'extra HP is er meteen');
  assert.equal(p.classOpts, null, 'level 5 is pas weer iets te kiezen op level 12');
  assert.equal(game.chooseClass(p, 'sniper'), false, 'niet nog een keer kiezen');
  assert.ok(game.snapshot().ev.some((e) => e[0] === 'cl' && e[1] === p.id && e[4] === CL.BY_ID.get('tank').n));

  p.level = 12;
  game.refreshClass(p);
  assert.deepEqual(p.classOpts, ['fortress', 'thorn']);
  assert.equal(game.chooseClass(p, 'assassin'), false, 'andere tak mag niet');
  assert.equal(game.chooseClass(p, 'thorn'), true);

  p.level = 19;
  game.refreshClass(p);
  assert.equal(p.classOpts, null);
  p.level = 20;
  game.refreshClass(p);
  assert.deepEqual(p.classOpts, ['hedgehog', 'berserker']);
  assert.equal(game.chooseClass(p, 'berserker'), true);
  assert.equal(p.classOpts, null, 'daarna valt er niets meer te kiezen');
  p.level = 40;
  game.refreshClass(p);
  assert.equal(p.classOpts, null);
});

test('levelen via XP geeft de klaskeuze op het juiste moment, en een sprong over meerdere stappen kiest één voor één', () => {
  const game = new Game();
  const p = game.addPlayer('A');
  let guard = 0;
  while (p.level < 5 && guard++ < 1000) game.giveXp(p, 100);
  assert.ok(p.level >= 5);
  assert.equal(p.classOpts.length, 5, 'zodra level 5 is gehaald');
  assert.equal(game.meInfo(p).nextClass, 5);

  p.level = 14;
  game.refreshClass(p);
  game.chooseClass(p, 'healer');
  assert.deepEqual(p.classOpts, ['medic', 'guardian'], 'level 14 ≥ 12: meteen de volgende stap');
  game.chooseClass(p, 'guardian');
  assert.equal(p.classOpts, null);
  assert.equal(game.meInfo(p).nextClass, 20);
  assert.equal(game.meInfo(p).cls, 'guardian');
});

test('startLevel, laat-binnenkomers, restart en de regel "klassen" werken met klassen mee', () => {
  const game = new Game();
  game.setRules({ startLevel: 10 });
  const a = game.addPlayer('A');
  assert.equal(a.classOpts.length, 5, 'beginnen op level 10: meteen een basisklas kiezen');

  game.chooseClass(a, 'sniper');
  a.level = 13;
  game.refreshClass(a);
  assert.deepEqual(a.classOpts, ['assassin', 'hunter']);

  const late = game.addPlayer('Laat');
  late.level = 13;
  game.refreshClass(late);
  assert.equal(late.classOpts.length, 5, 'laat-binnenkomer kiest ook eerst een basisklas');
  assert.equal(late.cls, null);

  game.chooseClass(a, 'hunter');
  const maxWith = a.st.maxHp;
  const dmgWith = a.st.damage;
  game.setRules({ classes: false });
  assert.equal(game.snapshot().p.find((r) => r[0] === a.id)[19], 0, 'klas niet zichtbaar als klassen uit staan');
  assert.equal(a.classOpts, null, 'niets te kiezen als klassen uit staan');
  assert.equal(late.classOpts, null);
  assert.equal(game.meInfo(a).cls, '');
  assert.equal(a.st.damage, 10, 'zonder klas weer de gewone schade');
  assert.equal(a.st.maxHp, maxWith);

  game.setRules({ classes: true });
  assert.equal(a.cls, 'hunter', 'de klas wordt onthouden');
  assert.ok(Math.abs(a.st.damage - dmgWith) < 1e-9);
  assert.equal(late.classOpts.length, 5);

  game.command('restart');
  assert.equal(a.cls, null, 'nieuwe run: klassen opnieuw');
  assert.equal(a.clsTier, 0);
  assert.equal(a.level, 10);
  assert.equal(a.classOpts.length, 5);
});

test('machinegeweer schiet veel sneller maar loopt trager, sniper vliegt verder en gaat dwars door', () => {
  const { game, players } = quietWave(3);
  const [plain, mg, sn] = players;
  giveClass(game, mg, 'rain');
  giveClass(game, sn, 'deadeye');
  assert.ok(mg.st.fireRate > plain.st.fireRate * 4, `vuursnelheid ${mg.st.fireRate} vs ${plain.st.fireRate}`);
  assert.ok(mg.st.speed < plain.st.speed * 0.7, 'trager lopen');
  assert.ok(mg.st.damage < plain.st.damage, 'minder schade per kogel');
  assert.ok(sn.st.range > plain.st.range * 2, `bereik ${Math.round(sn.st.range)} vs ${Math.round(plain.st.range)}`);
  assert.ok(sn.st.pierce >= 5 && sn.st.crit >= 0.5);
  assert.ok(sn.st.fireRate < plain.st.fireRate, 'sniper schiet langzaam');

  // echt in het spel: het geweer schiet in dezelfde tijd veel meer kogels
  clearMap(game);
  mg.x = 200;
  mg.y = 200;
  plain.x = 200;
  plain.y = 700;
  game.setInput(mg, { dx: 0, dy: 0, ang: 0, f: 1 });
  game.setInput(plain, { dx: 0, dy: 0, ang: 0, f: 1 });
  const fired = { [mg.id]: 0, [plain.id]: 0 };
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    game.step(DT);
    for (const b of game.bullets) {
      if (!seen.has(b.id)) fired[b.owner]++;
      seen.add(b.id);
    }
  }
  assert.ok(fired[mg.id] > fired[plain.id] * 3, `machinegeweer ${fired[mg.id]} schoten tegen ${fired[plain.id]}`);
});

test('schietrichtingen: Rondschieter schiet in drie richtingen, Zonnewiel in zes, Havik in een waaier van drie', () => {
  const { game, players } = quietWave(3);
  const [w, s, h] = players;
  giveClass(game, w, 'wheel');
  giveClass(game, s, 'sun');
  giveClass(game, h, 'hawk');
  for (const [p, n] of [[w, 3], [s, 6], [h, 3]]) {
    game.bullets = [];
    p.ang = 0.5;
    game.fire(p);
    const mine = game.bullets.filter((b) => b.owner === p.id);
    assert.equal(mine.length, n, `${p.cls}: ${mine.length} kogels per schot`);
  }
  const angle = (b) => ((b.ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  game.bullets = [];
  w.ang = 0;
  game.fire(w);
  const found = game.bullets.map(angle).sort((a, b) => a - b);
  // Rondschieter heeft een beetje richtfout (±0,1 rad), dus de hoeken zijn bijna precies 0, 120 en 240 graden
  const want = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3];
  for (const target of want) {
    const near = found.some((a) => Math.min(Math.abs(a - target), Math.PI * 2 - Math.abs(a - target)) < 0.11);
    assert.ok(near, `er gaat een kogel richting ${Math.round((target * 180) / Math.PI)}°: ${found}`);
  }

  game.bullets = [];
  h.ang = 0;
  game.fire(h);
  const fan = game.bullets.map((b) => b.ang).sort((a, b) => a - b);
  assert.ok(Math.abs(fan[1]) < 1e-9 && Math.abs(fan[2] - fan[1] - 0.07) < 1e-9, 'smalle waaier');
  assert.ok(game.bullets.every((b) => b.sty === CL.BULLET.SNIPER));
});

test('Verzorger: aura geneest maatjes in de buurt (niet erbuiten, niet zichzelf) en redt sneller', () => {
  const { game, players } = quietWave(2);
  const [healer, mate] = players;
  giveClass(game, healer, 'medic');
  const r = healer.st.aura.r;
  healer.x = 800;
  healer.y = 450;
  mate.x = 800 + r * 0.5;
  mate.y = 450;
  mate.hp = 20;
  healer.hp = 20;
  for (let i = 0; i < 60; i++) game.step(DT);
  assert.ok(mate.hp > 20 + healer.st.aura.heal * 0.9, `maatje is genezen (${mate.hp.toFixed(1)})`);
  assert.ok(Math.abs(healer.hp - 20 - healer.st.regen) < 1.5, 'de healer heelt zichzelf niet met zijn aura (alleen regeneratie)');

  mate.x = 800 + r + 40;
  mate.hp = 20;
  for (let i = 0; i < 60; i++) game.step(DT);
  assert.equal(Math.round(mate.hp), 20, 'buiten de aura gebeurt er niets');

  // sneller redden
  const steps = (cls) => {
    const g = quietWave(2);
    const [a, b] = g.players;
    g.game.setRules({ reviveTime: 4 });
    if (cls) giveClass(g.game, a, cls);
    g.game.hurtPlayer(b, 1e6);
    a.x = b.x + REVIVE_R / 2;
    a.y = b.y;
    let n = 0;
    while (!b.alive && n < 1200) {
      g.game.step(DT);
      n++;
    }
    return n;
  };
  const base = steps(null);
  const angel = steps('angel');
  assert.ok(Math.abs(base - 240) <= 2);
  assert.ok(angel < base / 3.5, `Engel redt in ${angel} stappen tegen ${base}`);
});

test('helende kogels: vliegen door een maatje heen, genezen hem één keer en raken daarna nog steeds aapjes', () => {
  const { game, players } = quietWave(2);
  const [healer, mate] = players;
  giveClass(game, healer, 'medic');
  game.freeze = 0;
  game.monkeys.length = 0;
  healer.x = 200;
  healer.y = 450;
  mate.x = 420;
  mate.y = 450;
  mate.hp = 30;
  game.spawnMonkey(0, 700, 450);
  const monkey = game.monkeys[0];
  game.freeze = 1e9;
  const hp = monkey.hp;
  healer.ang = 0;
  healer.cd = 0;
  game.fire(healer);
  assert.equal(game.bullets.length, 1);
  assert.equal(game.bullets[0].heal, healer.st.heal);
  for (let i = 0; i < 70; i++) game.step(DT);
  assert.equal(mate.hp, Math.min(mate.st.maxHp, 30 + healer.st.heal), 'precies één keer genezen');
  assert.ok(monkey.hp < hp || monkey.dead, 'de kogel raakte daarna nog het aapje');
  assert.ok(game.snapshot().ev.some((e) => e[0] === 'hl'));

  // een gewone kogel geneest niemand, en je eigen kogel geneest jezelf niet
  const { game: g2, players: [a2, b2] } = quietWave(2);
  b2.hp = 10;
  b2.x = 420;
  b2.y = 450;
  a2.x = 200;
  a2.y = 450;
  a2.ang = 0;
  g2.fire(a2);
  for (let i = 0; i < 30; i++) g2.step(DT);
  assert.equal(b2.hp, 10);
});

test('Beschermer en Bewaker: maatjes in de aura en jijzelf nemen minder schade op', () => {
  const { game, players } = quietWave(3);
  const [guard, mate, far] = players;
  giveClass(game, guard, 'shield');
  guard.x = 800;
  guard.y = 450;
  mate.x = 900;
  mate.y = 450;
  far.x = 800 + guard.st.aura.r + 200;
  far.y = 450;
  for (const p of players) p.hp = p.st.maxHp;
  game.step(DT);
  game.hurtPlayer(mate, 20);
  game.hurtPlayer(far, 20);
  game.hurtPlayer(guard, 20);
  assert.ok(Math.abs(mate.st.maxHp - mate.hp - 20 * 0.68) < 0.01, `maatje in de aura: ${mate.st.maxHp - mate.hp}`);
  assert.equal(far.st.maxHp - far.hp, 20, 'ver weg: volle schade');
  assert.ok(Math.abs(guard.st.maxHp - guard.hp - 20 * 0.68 * 0.85 * 0.9) < 0.01, 'de beschermer zelf: aura én eigen pantser (0,9 van Beschermer)');

  // tank: veel HP en minder schade
  const t = quietWave(1);
  const [tank] = t.players;
  const plainHp = tank.st.maxHp;
  giveClass(t.game, tank, 'bastion');
  assert.ok(tank.st.maxHp > plainHp * 3.5);
  const before = tank.hp;
  t.game.hurtPlayer(tank, 20);
  assert.ok(before - tank.hp < 20 * 0.5, 'Bastion neemt minder dan de helft op');
});

test('Trommelaar: maatjes in de buurt schieten sneller', () => {
  const { game, players } = quietWave(2);
  const [drummer, mate] = players;
  giveClass(game, drummer, 'drummer');
  drummer.x = 800;
  drummer.y = 450;
  mate.x = 900;
  mate.y = 450;
  const interval = (p) => {
    p.cd = 0;
    game.setInput(p, { dx: 0, dy: 0, ang: 0, f: 1 });
    game.step(DT);
    return p.cd + DT; // na de stap is er al één DT van afgegaan
  };
  const near = interval(mate);
  mate.x = 1500;
  mate.y = 800;
  const far = interval(mate);
  assert.ok(Math.abs(near - far / 1.3) < 0.002, `bij de trommelaar ${near.toFixed(3)}s tegen ${far.toFixed(3)}s`);
});

test('doornen: aapjes die een tank aanraken krijgen schade, een gewone speler niet', () => {
  const run = (cls) => {
    const { game, players } = quietWave(1);
    const [p] = players;
    if (cls) giveClass(game, p, cls);
    game.freeze = 0;
    game.monkeys.length = 0;
    p.x = 800;
    p.y = 450;
    game.spawnMonkey(2, 800 + 20 + 27, 450); // een tank-aap die al tegen je aan staat
    const m = game.monkeys[0];
    const hp = m.hp;
    for (let i = 0; i < 90; i++) {
      p.inv = 1e9;
      game.step(DT);
    }
    return { lost: m.dead ? hp : hp - m.hp, dead: m.dead };
  };
  assert.equal(run(null).lost, 0);
  const egel = run('hedgehog');
  assert.ok(egel.dead, `Egel doodt een tank-aap met alleen doornen (schade ${Math.round(egel.lost)})`);
  const tank = run('tank');
  assert.ok(tank.lost > 0 && tank.lost < egel.lost, `Bewaker steekt minder hard (${Math.round(tank.lost)})`);
});

test('klas-eigenschappen: Berserker haalt HP terug per kill, Schim rolt bijna non-stop, Alchemist laat aapjes branden', () => {
  const { game, players } = quietWave(3);
  const [bers, ghost, alch] = players;
  giveClass(game, bers, 'berserker');
  giveClass(game, ghost, 'ghost');
  giveClass(game, alch, 'alchemist');
  assert.ok(bers.st.vamp >= 9);
  bers.hp = 10;
  game.freeze = 0;
  game.monkeys.length = 0;
  game.spawnMonkey(0, 900, 100);
  game.killMonkey(game.monkeys[0], bers);
  assert.ok(bers.hp >= 10 + bers.st.vamp - 0.01);
  assert.ok(ghost.st.dashCd < 1.2, `rol wachttijd ${ghost.st.dashCd.toFixed(2)}s`);
  assert.ok(alch.st.burn > 0 && alch.st.frost > 0 && alch.st.heal > 0);
});

test('bommenwerpers: ontploffing en bereik groeien per stap', () => {
  const { game, players } = quietWave(1);
  const [p] = players;
  const stats = (id) => {
    giveClass(game, p, id);
    return { ...p.st };
  };
  const bomber = stats('bomber');
  const mortar = stats('mortar');
  const artillery = stats('artillery');
  const cluster = stats('cluster');
  const nova = stats('nova');
  assert.deepEqual([bomber.splash, mortar.splash, artillery.splash], [70, 120, 180]);
  assert.equal(cluster.splash, 50);
  assert.equal(nova.splash, 160);
  assert.equal(nova.bullets, 1, 'Supernova schiet één grote bom');
  assert.equal(cluster.bullets, 3);
  assert.ok(artillery.range > bomber.range * 1.5);
});

test('snapshot en meInfo bevatten klas en kogelsoort; welkom stuurt de hele boom mee', () => {
  const { game, players } = quietWave(1);
  const [p] = players;
  giveClass(game, p, 'flame');
  game.fire(p);
  const snap = game.snapshot();
  const row = snap.p[0];
  assert.equal(row.length, 20);
  assert.equal(row[19], CL.BY_ID.get('flame').n);
  assert.equal(snap.b.length, 1);
  assert.equal(snap.b[0][6], CL.BULLET.FLAME);
  assert.equal(CL.BY_N[row[19]].id, 'flame');

  const info = game.meInfo(p);
  assert.equal(info.cls, 'flame');
  assert.deepEqual(info.clsOpts, []);
  assert.equal(info.nextClass, 0);

  const welcome = mod.welcome(game, p);
  assert.equal(welcome.classes.length, 35);
  assert.deepEqual(welcome.tiers, [5, 12, 20]);
  const angel = welcome.classes.find((c) => c.id === 'angel');
  assert.equal(angel.aura.r, 290);
  assert.equal(angel.parent, 'medic');
  assert.ok(welcome.classes.every((c) => c.n >= 1 && c.n <= 35 && c.mods));
  JSON.stringify(welcome);

  // klas kiezen via het netwerkbericht
  const q = game.addPlayer('Q');
  q.level = 5;
  game.refreshClass(q);
  const room = { game, sockets: new Map(), send() {}, syncRoster() {} };
  mod.message(room, { player: q }, { t: 'cls', id: 'healer' });
  assert.equal(q.cls, 'healer');
  mod.message(room, { player: q }, { t: 'cls', id: 'tank' });
  assert.equal(q.cls, 'healer', 'tweede keer negeren');
  assert.ok(RULES.some((r) => r.key === 'classes' && r.type === 'toggle' && r.default === true));
});

test('bots kiezen zelf een klas, verspreiden zich over rollen en spelen er mee', () => {
  const game = new Game();
  game.setRules({ bots: 3 });
  const human = game.addPlayer('Mens');
  clearMap(game);
  game.timer = 1000;
  human.level = 5;
  game.refreshClass(human);
  for (const b of bots(game)) {
    b.level = 5;
    game.refreshClass(b);
  }
  for (let i = 0; i < 60 * 3; i++) game.step(DT);
  const roots = bots(game).map((b) => CL.lineage(b.cls)[0].id);
  assert.ok(bots(game).every((b) => b.cls && b.clsTier === 1), 'elke bot heeft een basisklas');
  assert.ok(new Set(roots).size >= 2, `bots kiezen verschillende rollen: ${roots}`);
  assert.equal(human.cls, null, 'een mens moet zelf kiezen');
  assert.ok(human.classOpts);

  for (const b of bots(game)) {
    b.level = 12;
    game.refreshClass(b);
  }
  for (let i = 0; i < 60 * 3; i++) game.step(DT);
  assert.ok(bots(game).every((b) => b.clsTier === 2 && CL.BY_ID.get(b.cls).parent === roots[bots(game).indexOf(b)]), 'volgende stap blijft in dezelfde tak');
});

test('bot-healer volgt zijn maatjes en loopt naar wie gewond is; tank-bot blijft dichtbij', () => {
  const game = new Game();
  game.setRules({ bots: 1 });
  const human = game.addPlayer('Mens');
  const bot = bots(game)[0];
  clearMap(game);
  game.timer = 1000;
  giveClass(game, bot, 'medic');
  human.x = 1300;
  human.y = 700;
  human.hp = 20;
  bot.x = 300;
  bot.y = 200;
  for (let i = 0; i < 60 * 12; i++) {
    human.inv = 0;
    game.step(DT);
    human.x = 1300;
    human.y = 700;
  }
  assert.ok(dist(bot, human) < bot.st.aura.r, `healer staat in de aura (${Math.round(dist(bot, human))}px)`);
  assert.ok(human.hp > 20, 'maatje is genezen');

  // tank-bot staat midden in het gewoel
  const g2 = new Game();
  g2.setRules({ bots: 1 });
  const h2 = g2.addPlayer('Mens');
  const tankBot = bots(g2)[0];
  clearMap(g2);
  g2.phase = 'wave';
  g2.wave = 1;
  h2.star = 1e9;
  h2.x = 1500;
  h2.y = 100;
  giveClass(g2, tankBot, 'hedgehog');
  tankBot.skill = 2;
  tankBot.x = 800;
  tankBot.y = 450;
  g2.spawnMonkey(2, 1100, 450);
  g2.monkeys[0].hp = g2.monkeys[0].maxHp = 1e9; // blijft staan, zodat de bot er zelf naartoe moet
  g2.freeze = 1e9;
  let closest = Infinity;
  for (let i = 0; i < 60 * 8; i++) {
    tankBot.hp = tankBot.st.maxHp;
    g2.step(DT);
    for (const m of g2.monkeys) if (!m.dead) closest = Math.min(closest, dist(tankBot, m) - m.r);
  }
  assert.ok(closest < 60, `tank-bot zoekt de vechtpartij op (dichtst bij: ${Math.round(closest)}px)`);
});

test('alle 20 eindklassen draaien een korte golf met bots zonder fouten', () => {
  for (const c of CL.CLASSES.filter((x) => x.tier === 3)) {
    const game = new Game();
    game.setRules({ bots: 1, startWave: 5 });
    const human = game.addPlayer('Mens');
    const bot = bots(game)[0];
    clearMap(game);
    giveClass(game, bot, c.id);
    giveClass(game, human, c.id === 'angel' ? 'sniper' : 'angel');
    human.star = 1e9;
    game.timer = 0;
    let shots = 0;
    for (let i = 0; i < 60 * 12; i++) {
      game.step(DT);
      if (bot.input.fire) shots++;
      bot.hp = Math.max(bot.hp, 1);
      if (i % 2) game.snapshot();
      assert.ok(Number.isFinite(bot.x) && Number.isFinite(bot.y) && Number.isFinite(bot.input.ang), `${c.id}: bot heeft een geldige stand`);
      for (const b of game.bullets) assert.ok(Number.isFinite(b.x) && Number.isFinite(b.dmg), `${c.id}: kogel is geldig`);
    }
    assert.ok(shots > 0, `${c.id}: bot schiet`);
  }
});
