'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game, WEAPONS } = require('../games/battle/game');
const { generateArena, SPAWNS, W, H } = require('../games/battle/maps');

// Een rustige arena zonder obstakels, pickups of gebeurtenissen, midden in een wedstrijd.
function arena(n = 2) {
  const game = new Game({ autoFill: false });
  const players = [];
  for (let i = 0; i < n; i++) players.push(game.addPlayer(`P${i}`));
  game.phase = 'play';
  game.obstacles = [];
  game.crates = [];
  game.zones = [];
  game.pickups = [];
  game.hazards = [];
  game.pickT = 1e9;
  game.envT = 1e9;
  game.crownT = 1e9;
  for (const p of players) {
    p.inv = 0;
    p.x = 800;
    p.y = 450;
  }
  return { game, players };
}

function runFor(game, seconds) {
  const events = [];
  for (let i = 0; i < seconds * 30; i++) {
    game.step(1 / 30);
    events.push(...game.snapshot().ev);
  }
  return events;
}

test('arena is eerlijk: alles gespiegeld, spawns en midden vrij, portalen gekoppeld', () => {
  for (let i = 0; i < 25; i++) {
    const m = generateArena();
    assert.ok(m.obstacles.length >= 10, 'genoeg obstakels voor dekking');
    for (const o of m.obstacles) {
      assert.ok(m.obstacles.some((q) => q.x === W - o.x && q.y === H - o.y && q.r === o.r), 'obstakel heeft een spiegelbeeld');
      assert.ok(Math.hypot(o.x - W / 2, o.y - H / 2) > 85 + o.r, 'midden blijft vrij');
      for (const [sx, sy] of SPAWNS) assert.ok(Math.hypot(o.x - sx, o.y - sy) > 75 + o.r, 'spawnplek blijft vrij');
    }
    const portals = m.zones.filter((z) => z.kind === 3);
    assert.equal(portals.length, 2);
    assert.equal(m.zones[portals[0].link], portals[1]);
    assert.equal(m.zones[portals[1].link], portals[0]);
    assert.ok(m.spots.length >= 8, 'plekken voor wapens en power-ups');
  }
});

test('bomen en rotsen blokkeren spelers en kogels, kratten gaan kapot', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  game.obstacles = [{ kind: 1, x: 500, y: 450, r: 30, v: 0 }];
  a.x = 300;
  a.y = 450;
  b.x = 700;
  b.y = 450;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  runFor(game, 1.5);
  assert.equal(b.hp, 100, 'de rots vangt de banaan op');

  game.setInput(a, { dx: 1, dy: 0, ang: 0, f: 0 });
  runFor(game, 2);
  assert.ok(a.x <= 500 - 30 - 18 + 0.5, `speler liep door de rots: ${a.x}`);

  game.obstacles = [];
  game.crates = [{ id: 999, x: 600, y: 450, r: 20, hp: 10, maxHp: 10, dead: false }];
  a.x = 300;
  a.y = 450;
  b.x = 800;
  b.y = 100;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  const events = runFor(game, 1);
  assert.ok(events.some((e) => e[0] === 'cr'), 'krat breekt');
  assert.ok(game.pickups.length >= 1, 'krat laat een cadeautje vallen');
});

test('wapens: hagel, raket met terugslag, ammo raakt op', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  a.x = 300;
  b.x = 800;

  a.weapon = 1;
  a.ammo = 2;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  game.step(1 / 30);
  assert.equal(game.bullets.length, WEAPONS[1].count, 'hagel schiet meerdere kogels');
  assert.equal(a.ammo, 1);
  runFor(game, 1);
  assert.equal(a.weapon, 0, 'zonder ammo terug naar de banaanblaster');

  game.bullets = [];
  b.hp = 100;
  b.kx = 0;
  b.x = 500;
  b.y = 450;
  a.x = 300;
  a.y = 450;
  a.weapon = 2;
  a.ammo = 3;
  a.cd = 0;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  runFor(game, 0.7);
  assert.ok(b.hp < 100, 'raket raakt');
  assert.ok(Math.abs(b.kx) > 10 || b.x > 505, 'raket duwt de tegenstander weg');
});

test('treffers geven punten, de dode staat na een paar seconden weer op met schone lei', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  a.x = 300;
  b.x = 600;
  b.hp = 5;
  b.weapon = 3;
  b.ammo = 4;
  a.hp = 50;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  const events = runFor(game, 0.6);
  assert.equal(b.alive, false);
  const kl = events.find((e) => e[0] === 'kl');
  assert.ok(kl && kl[1] === a.id && kl[2] === b.id, 'killfeed-gebeurtenis');
  assert.equal(a.score, 1);
  assert.equal(a.kills, 1);
  assert.ok(a.hp > 50, 'winnaar krijgt wat leven terug');
  assert.ok(game.pickups.some((k) => k.kind === 5 && k.w === 3), 'dode laat zijn wapen vallen');

  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 0 });
  runFor(game, game.rules.respawn + 0.5);
  assert.equal(b.alive, true);
  assert.equal(b.weapon, 0);
  assert.equal(b.hp, 100);
  assert.ok(b.inv > 0, 'even onkwetsbaar na het opstaan');
});

test('Gouden Kroon: punten voor wie hem vasthoudt, valt bij sneuvelen', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  a.x = 200;
  a.y = 200;
  b.x = 1400;
  b.y = 700;
  game.crown = { x: 200, y: 200, holder: 0, lock: 0 };
  game.step(1 / 30);
  assert.equal(game.crown.holder, a.id, 'wie op de kroon staat pakt hem');
  runFor(game, 8.5);
  assert.ok(a.score >= 2, `kroonpunten: ${a.score}`);
  assert.ok(a.crownTime > 8);

  game.hurt(a, 1000, b.id, 0);
  assert.equal(game.crown.holder, 0, 'kroon valt');
  assert.equal(b.score, 1, 'de killer krijgt een punt');
});

test('bananenschil laat een tegenstander uitglijden, de eigenaar niet', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  a.x = 300;
  a.y = 450;
  b.x = 900;
  b.y = 450;
  a.lastDx = 1;
  a.lastDy = 0;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, e: 1 });
  game.step(1 / 30);
  assert.equal(game.peels.length, 1);
  const peel = game.peels[0];
  b.x = peel.x + 200;
  b.y = peel.y;
  runFor(game, 1);
  assert.equal(a.slipT <= 0, true, 'eigenaar glijdt niet');
  b.x = peel.x + 5;
  b.y = peel.y;
  game.step(1 / 30);
  assert.ok(b.slipT > 0.5, 'tegenstander glijdt uit');
  assert.equal(game.peels.length, 0, 'schil is op');
});

test('rollen: snel, onkwetsbaar, daarna even wachten', () => {
  const { game, players } = arena(1);
  const [a] = players;
  a.x = 300;
  game.setInput(a, { dx: 1, dy: 0, ang: 0, d: 1 });
  game.step(1 / 30);
  assert.ok(a.dashT > 0 && a.inv > 0);
  for (let i = 0; i < 6; i++) game.step(1 / 30);
  assert.ok(a.x - 300 > 120, `rol te kort: ${a.x - 300}`);
  const cd = a.dashCd;
  game.setInput(a, { dx: 1, dy: 0, ang: 0, d: 1 });
  game.step(1 / 30);
  assert.ok(a.dashT <= 0 && a.dashCd < cd, 'tweede rol meteen erna mag niet');
});

test('portalen: je komt bij de tweeling uit en kaatst niet meteen terug', () => {
  const { game, players } = arena(2);
  const [a] = players;
  game.zones = [
    { kind: 3, x: 200, y: 200, r: 34, link: 1 },
    { kind: 3, x: 1400, y: 700, r: 34, link: 0 },
  ];
  a.x = 200;
  a.y = 200;
  const events = runFor(game, 0.5);
  assert.ok(events.some((e) => e[0] === 'tp'));
  assert.ok(Math.hypot(a.x - 1400, a.y - 700) < 5, `speler staat bij het andere portaal: ${a.x},${a.y}`);
});

test('wedstrijd eindigt bij de puntenlimiet en start daarna in een nieuwe wereld', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  const firstBiome = game.biome;
  a.score = game.rules.scoreLimit - 1;
  a.x = 300;
  b.x = 600;
  b.hp = 1;
  game.setInput(a, { dx: 0, dy: 0, ang: 0, f: 1 });
  const events = runFor(game, 1);
  assert.equal(game.phase, 'over');
  assert.ok(events.some((e) => e[0] === 'win' && e[1] === a.id));
  assert.equal(a.wins, 1);
  assert.equal(game.snapshot().res[0][0], a.id, 'uitslag bevat de winnaar bovenaan');

  runFor(game, 15);
  assert.equal(game.phase, 'countdown');
  assert.equal(game.matchNo, 2);
  assert.notEqual(game.biome, firstBiome, 'nieuwe wereld');
  assert.equal(a.score, 0);
});

test('bots vullen aan tot 3 spelers (1 tegen 1 tegen 1) en maken plaats voor mensen', () => {
  const game = new Game();
  const h1 = game.addPlayer('Ik');
  assert.equal(game.players.size, 3);
  assert.equal([...game.players.values()].filter((p) => p.bot).length, 2);

  game.setRules({ fill: 2 });
  assert.equal(game.players.size, 2);
  game.setRules({ fill: 4 });
  assert.equal(game.players.size, 4);

  game.addPlayer('Vriend');
  assert.equal(game.players.size, 4, 'bot maakt plaats voor de vriend');
  game.addPlayer('Vriend2');
  game.addPlayer('Vriend3');
  assert.equal([...game.players.values()].filter((p) => !p.bot).length, 4);
  assert.equal(game.addPlayer('Te laat'), null);

  game.removePlayer(h1.id);
  assert.equal([...game.players.values()].filter((p) => !p.bot).length, 3);
});

test('drie bots vechten een hele wedstrijd uit zonder fouten', () => {
  const game = new Game({ autoFill: false });
  const first = game.addPlayer('A');
  game.addPlayer('B', { bot: true });
  game.addPlayer('C', { bot: true });
  first.bot = true;
  let kills = 0;
  for (let i = 0; i < 30 * 320 && game.phase !== 'over'; i++) {
    game.step(1 / 30);
    for (const e of game.snapshot().ev) if (e[0] === 'kl') kills++;
    for (const p of game.players.values()) {
      assert.ok(p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H, 'speler blijft in de arena');
    }
  }
  assert.equal(game.phase, 'over', 'wedstrijd eindigt');
  assert.ok(kills >= 5, `bots maken elkaar af: ${kills}`);
  assert.ok(game.ranking()[0].score >= 1);
});

test('regels van de admin worden gecontroleerd en doen hun werk', () => {
  const game = new Game({ autoFill: false });
  assert.deepEqual(game.setRules({ scoreLimit: 7, matchTime: 9999, dmgMul: 3, nonsense: 1, crown: 'ja' }), ['scoreLimit', 'matchTime']);
  assert.equal(game.rules.scoreLimit, 5, 'puntenlimiet klopt op de stap van 5');
  assert.equal(game.rules.matchTime, 600, 'tijdslimiet is begrensd');
  assert.equal(game.rules.dmgMul, 1, 'waarde buiten de keuzes wordt genegeerd');
  assert.equal(game.rules.crown, true, 'een schakelaar wil true of false');
  assert.deepEqual(game.setRules({ weapons: ['rocket', 'tank'] }), ['weapons']);
  assert.deepEqual(game.rules.weapons, ['rocket']);
});

test('schade, tempo, terugkomtijd en puntenlimiet volgen de regels', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  game.setRules({ dmgMul: 2, respawn: 7, speedMul: 1.5, scoreLimit: 5 });
  b.hp = 100;
  game.hurt(b, 10, a.id, 0);
  assert.equal(b.hp, 80, 'dubbele schade');
  game.hurt(b, 1000, a.id, 0);
  assert.equal(b.respawnT, 7);

  a.x = 300;
  a.y = 450;
  game.setInput(a, { dx: 1, dy: 0, ang: 0, f: 0 });
  game.step(1);
  assert.ok(a.x - 300 > 235 * 1.4 && a.x - 300 < 235 * 1.6, `tempo ×1,5: ${a.x - 300}`);

  a.score = 5;
  game.step(1 / 30);
  assert.equal(game.phase, 'over', 'lagere puntenlimiet beslist meteen');
});

test('zonder tijdslimiet gaat de ronde door, met tijdslimiet wint wie voorstaat', () => {
  const { game, players } = arena(2);
  const [a, b] = players;
  game.setRules({ matchTime: 0 });
  game.matchTime = 5000;
  a.score = 3;
  game.step(1 / 30);
  assert.equal(game.phase, 'play');
  assert.equal(game.snapshot().mt, -1, 'client krijgt −1 voor "geen limiet"');

  game.setRules({ matchTime: 60 });
  game.matchTime = 61;
  b.score = 3;
  game.step(1 / 30);
  assert.equal(game.phase, 'play');
  assert.equal(game.overtime, true, 'gelijkstand geeft verlenging');
  a.score = 4;
  game.step(1 / 30);
  assert.equal(game.phase, 'over');
  assert.equal(game.snapshot().res[0][0], a.id);
});

test('wapens, power-ups, rampen en kroon kunnen uit', () => {
  const { game } = arena(2);
  game.pickups = [];
  game.spots = [{ x: 100, y: 100 }, { x: 200, y: 200 }, { x: 300, y: 300 }, { x: 400, y: 400 }, { x: 500, y: 500 }, { x: 600, y: 600 }];
  game.setRules({ weapons: ['slime'] });
  for (let i = 0; i < 6; i++) game.spawnPickup(5);
  assert.ok(game.pickups.length > 0 && game.pickups.every((k) => WEAPONS[k.w].id === 'slime'), 'alleen toegestane wapens');

  game.setRules({ weapons: [] });
  game.pickups = [];
  for (let i = 0; i < 40; i++) game.spawnPickup();
  assert.ok(game.pickups.length > 0 && game.pickups.every((k) => k.kind !== 5), 'geen wapens meer op de grond');

  game.setRules({ events: false, crown: false });
  game.envT = 0;
  game.crownT = 0;
  game.biome = 1;
  game.step(1 / 30);
  assert.equal(game.hazards.length, 0, 'geen natuurrampen');
  assert.equal(game.crown, null, 'geen kroon');
});

test('wereld vastzetten en de volgende wereld alvast doorgeven in het eindscherm', () => {
  const { game, players } = arena(2);
  game.setRules({ biome: 3 });
  game.command('finish');
  assert.equal(game.phase, 'over');
  assert.equal(game.snapshot().nb, 3, 'volgende wereld is al bekend');
  game.setRules({ biome: 5 });
  assert.equal(game.snapshot().nb, 5, 'de admin kan hem nog wijzigen');
  game.timer = 0;
  game.step(1 / 30);
  assert.equal(game.phase, 'countdown');
  assert.equal(game.biome, 5);
  assert.equal(game.snapshot().nb, -1);

  game.setRules({ biome: -1 });
  game.phase = 'play';
  game.command('finish');
  const next = game.snapshot().nb;
  assert.notEqual(next, 5, 'willekeurig = altijd een andere wereld');
  assert.ok(next >= 0 && next < 6);
  game.timer = 0;
  game.step(1 / 30);
  assert.equal(game.biome, next);
  assert.equal(players.length, 2);
});

test('herstart: nieuwe ronde, schone scores, zelfde wereld', () => {
  const { game, players } = arena(2);
  const [a] = players;
  a.score = 4;
  const biome = game.biome;
  const no = game.matchNo;
  game.command('restart');
  assert.equal(game.phase, 'countdown');
  assert.equal(game.matchNo, no + 1);
  assert.equal(game.biome, biome);
  assert.equal(a.score, 0);
  game.phase = 'play';
  game.command('finish');
  assert.equal(game.phase, 'over');
  game.command('restart');
  assert.equal(game.phase, 'countdown', 'ook vanuit het eindscherm');
});

test('bots per niveau toevoegen, bijstellen en weghalen; maximum volgt de regel', () => {
  const game = new Game();
  const me = game.addPlayer('Ik');
  assert.equal(game.players.size, 3);

  game.setRules({ skill: 0 });
  assert.ok([...game.players.values()].filter((p) => p.bot).every((p) => p.skill === 0), 'niveau voor alle bots');

  game.setRules({ fill: 1 });
  assert.equal(game.players.size, 1, 'oefenen zonder bots mag');
  const bot = game.addBot(2);
  assert.equal(bot.bot, true);
  assert.equal(bot.skill, 2);
  assert.equal(game.rules.fill, 2);
  game.setBotSkill(bot.id, 1);
  assert.equal(bot.skill, 1);
  assert.equal(game.roster().find((p) => p.id === bot.id).skill, 1);

  game.addBot();
  game.addBot();
  assert.equal(game.addBot(), null, 'vol');
  assert.equal(game.players.size, 4);
  assert.equal(game.dismissBot(bot.id), true);
  assert.equal(game.players.size, 3);
  assert.equal(game.rules.fill, 3, 'weggehaalde bot komt niet terug');
  assert.equal(game.dismissBot(me.id), false, 'mensen zijn geen bots');

  game.setRules({ maxPlayers: 2 });
  assert.equal(game.players.size, 2, 'te veel bots verdwijnen');
  game.addPlayer('Vriend');
  assert.equal(game.humanCount(), 2);
  assert.equal(game.setRules({ maxPlayers: 2 }).length, 0);
  game.rules.maxPlayers = 4;
  game.setRules({ maxPlayers: 2 });
  assert.ok(game.rules.maxPlayers >= 2);
});

test('een zwakke en een pittige bot verschillen in nauwkeurigheid', () => {
  const hits = (skill) => {
    let total = 0;
    for (let round = 0; round < 6; round++) {
      const { game, players } = arena(2);
      const [shooter, target] = players;
      shooter.bot = true;
      shooter.skill = skill;
      game.phase = 'play';
      shooter.x = 300;
      shooter.y = 450;
      target.x = 900;
      target.y = 450;
      target.hp = 1e6;
      game.step(1 / 30);
      for (let i = 0; i < 30 * 6; i++) {
        target.hp = 1e6;
        game.step(1 / 30);
        for (const e of game.snapshot().ev) if (e[0] === 'p' && e[1] === target.id) total++;
      }
    }
    return total;
  };
  const easy = hits(0);
  const hard = hits(2);
  assert.ok(hard > easy, `pittig (${hard}) raakt vaker dan makkelijk (${easy})`);
});
