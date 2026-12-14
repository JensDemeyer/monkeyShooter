'use strict';

/** Het gedrag van de AI-maatjes: bewegen, richten, schieten, ontwijken, redden, upgrades en klassen kiezen. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game } = require('../game');
const CL = require('../classes');
const { BOT_SKILLS } = require('../rules');
const { REVIVE_R } = require('../config');
const { DT, clearMap, bots, humans, dist, giveClass } = require('./helpers');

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
