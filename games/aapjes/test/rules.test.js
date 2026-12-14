'use strict';

/** De admin-regels van Aapjes-aanval (schema, presets, effect van elke regel), het aantal bots en de admin-commando's. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game } = require('../game');
const { RULES, PRESETS } = require('../rules');
const { BOT_NAMES, REVIVE_R } = require('../config');
const { defaults } = require('../../../lib/rules');
const { DT, clearMap, bots, humans } = require('./helpers');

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

/* ---------- aantal AI-maatjes ---------- */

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
