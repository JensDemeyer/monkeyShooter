'use strict';

/** De klassenboom (diep.io-achtig: sniper, healer, machinegeweer…): de boom zelf, kiezen op level 5/12/20 en het effect van klassen in het spel. */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Game } = require('../game');
const CL = require('../classes');
const { REVIVE_R } = require('../config');
const { DT, clearMap, bots, giveClass, quietWave } = require('./helpers');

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
