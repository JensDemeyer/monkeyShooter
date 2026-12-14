'use strict';

/**
 * Tests van de kamer-motor (lib/room.js): admin, regels, kicken en weren, toegang, pauze.
 * Ze draaien op een nepspel (test/fake-game.js), dus ze hangen van geen enkele echte game af.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { start } = require('./helpers');
const { fakeModule } = require('./fake-game');

const begin = () => start({ games: [fakeModule('fake'), fakeModule('fake2')] });

test('elke game heeft zijn eigen kamer en zijn eigen admin', async () => {
  const s = await begin();
  try {
    const a = await s.join('fake', 'Anna');
    const b = await s.join('fake2', 'Bram');
    assert.equal(a.welcome.game, 'fake');
    assert.equal(b.welcome.game, 'fake2');
    assert.equal(a.welcome.extra, 'welkom', 'de game mag eigen velden in het welkom-bericht zetten');
    const ra = await s.waitFor(a, (m) => m.t === 'roster' && m.admin === a.welcome.id);
    const rb = await s.waitFor(b, (m) => m.t === 'roster' && m.admin === b.welcome.id);
    assert.ok(ra.players.every((p) => p.name !== 'Bram'), 'kamers zijn gescheiden');
    assert.ok(rb.players.every((p) => p.name !== 'Anna'));

    const api = JSON.parse((await s.get('/api/games')).body.toString());
    assert.deepEqual(api.games.map((g) => g.id), ['fake', 'fake2']);
    assert.equal(api.games[0].admin, 'Anna');
    assert.equal(api.games[1].admin, 'Bram');
    assert.deepEqual(api.games[0].card, { art: ['🧪'], colors: ['#ffe58a', '#ffb86b'] }, 'kaartje voor het startscherm komt uit de game');
    assert.equal(api.games[0].phases.play, 'Bezig');

    const lobby = await s.connect('fake');
    const hello = await s.waitFor(lobby, (m) => m.t === 'hello');
    assert.equal(hello.schema.length, 5);
    assert.equal(hello.presets.length, 2);
    assert.deepEqual(hello.actions, [{ id: 'reset', label: 'Reset' }]);
    assert.equal(hello.admin, a.welcome.id);
    assert.equal(hello.game.id, 'fake');
  } finally {
    await s.stop();
  }
});

test('de eerste mens is admin; de game krijgt berichten en een map bij het welkom', async () => {
  const s = await begin();
  try {
    const one = await s.join('fake', 'Een');
    await s.waitFor(one, (m) => m.t === 'map', 'intro-bericht van de game');
    const roster = await s.waitFor(one, (m) => m.t === 'roster' && m.admin === one.welcome.id);
    assert.equal(roster.rules.points, 15, 'regels gaan mee in elk roster-bericht');
    assert.equal(roster.max, 4);

    one.send(JSON.stringify({ t: 'echo', text: 'hoi' }));
    const echoed = await s.waitFor(one, (m) => m.t === 'echoed');
    assert.equal(echoed.text, 'hoi', 'onbekende berichten gaan naar mod.message');

    await s.waitFor(one, (m) => m.t === 's' && m.p.length === 1, 'snapshots komen binnen');
    assert.ok(s.app.rooms.get('fake').afterSends > 0, 'mod.afterSend wordt na elke snapshot aangeroepen');
  } finally {
    await s.stop();
  }
});

test('alleen de admin mag regels en spelers beheren; regels worden gecontroleerd', async () => {
  const s = await begin();
  try {
    const boss = await s.join('fake', 'Admin');
    const pal = await s.join('fake', 'Maatje');
    await s.waitFor(pal, (m) => m.t === 'roster' && m.players.length === 2);
    const game = s.app.rooms.get('fake').game;

    s.admin(pal, { a: 'rules', rules: { points: 50 } });
    s.admin(pal, { a: 'kick', id: boss.welcome.id });
    s.admin(pal, { a: 'addBot' });
    await s.sleep(150);
    assert.equal(game.rules.points, 15, 'maatje is geen admin');
    assert.ok(game.players.has(boss.welcome.id));
    assert.equal(game.players.size, 2);

    s.admin(boss, { a: 'rules', rules: { points: 7, speed: 3, crown: 'ja', tags: ['a', 'zzz'], bogus: 1 } });
    const r = await s.waitFor(pal, (m) => m.t === 'roster' && m.rules.points === 5, 'regels bij iedereen');
    assert.equal(r.rules.speed, 1, 'waarde buiten de keuzes wordt genegeerd');
    assert.equal(r.rules.crown, true, 'een schakelaar wil true of false');
    assert.deepEqual(r.rules.tags, ['a'], 'onbekende opties vallen weg');
    assert.equal(r.rules.bogus, undefined);

    s.admin(boss, { a: 'rules', rules: { points: 9999 } });
    await s.waitFor(pal, (m) => m.t === 'roster' && m.rules.points === 50, 'begrensd op het maximum');

    s.admin(boss, { a: 'preset', id: 'snel' });
    await s.waitFor(pal, (m) => m.t === 'roster' && m.rules.points === 5 && m.rules.speed === 2, 'preset');
    s.admin(boss, { a: 'preset', id: 'bestaat-niet' });
    s.admin(boss, { a: 'rules', rules: 'kapot' });
    await s.sleep(80);
    assert.equal(game.rules.points, 5, 'onzin verandert niets');

    s.admin(boss, { a: 'say', text: '  Nog één ronde! <b>x</b>' });
    const say = await s.waitFor(pal, (m) => m.t === 'say' && m.from === 'Admin');
    assert.equal(say.text, 'Nog één ronde! bx/b', 'tekens die HTML kunnen maken worden weggehaald');
  } finally {
    await s.stop();
  }
});

test('game-eigen admin-acties: bots toevoegen, bijstellen en weghalen', async () => {
  const s = await begin();
  try {
    const boss = await s.join('fake', 'Admin');
    s.admin(boss, { a: 'addBot', skill: 2 });
    const added = await s.waitFor(boss, (m) => m.t === 'roster' && m.players.some((p) => p.bot && p.skill === 2), 'bot met niveau');
    const bot = added.players.find((p) => p.bot);
    s.admin(boss, { a: 'botSkill', id: bot.id, skill: 0 });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.some((p) => p.id === bot.id && p.skill === 0), 'bot niveau gewijzigd');
    s.admin(boss, { a: 'kick', id: bot.id });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.length === 1, 'bot weg');
    s.admin(boss, { a: 'reset' });
    s.admin(boss, { a: 'onbekend' });
    await s.sleep(80);
    assert.deepEqual(s.app.rooms.get('fake').game.commands, ['reset']);
  } finally {
    await s.stop();
  }
});

test('kicken en weren: weggestuurde spelers kunnen terug, geweerde niet (tot de admin het opheft)', async () => {
  const s = await begin();
  try {
    const boss = await s.join('fake', 'Admin');
    const guest = await s.join('fake', 'Gast', 'cid-gast');
    const room = s.app.rooms.get('fake');

    s.admin(boss, { a: 'kick', id: boss.welcome.id });
    await s.sleep(100);
    assert.ok(room.game.players.has(boss.welcome.id), 'admin kan zichzelf niet kicken');

    s.admin(boss, { a: 'kick', id: guest.welcome.id });
    await s.waitFor(guest, (m) => m.t === 'kicked' && !m.ban);
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.length === 1);
    guest.send(JSON.stringify({ t: 'join', name: 'Gast', cid: 'cid-gast' }));
    const again = await s.waitFor(guest, (m) => m.t === 'welcome' && m.id !== guest.welcome.id, 'opnieuw welkom');

    s.admin(boss, { a: 'kick', id: again.id, ban: true });
    await s.waitFor(guest, (m) => m.t === 'kicked' && m.ban);
    guest.send(JSON.stringify({ t: 'join', name: 'Gast', cid: 'cid-gast' }));
    const denied = await s.waitFor(guest, (m) => m.t === 'denied' && m.why === 'banned');
    assert.ok(denied.text);
    const adm = await s.waitFor(boss, (m) => m.t === 'adm' && m.bans.length === 1);
    assert.equal(adm.bans[0].name, 'Gast');

    s.admin(boss, { a: 'unban', id: adm.bans[0].id });
    await s.waitFor(boss, (m) => m.t === 'adm' && m.bans.length === 0);
    guest.send(JSON.stringify({ t: 'join', name: 'Gast', cid: 'cid-gast' }));
    await s.waitFor(guest, (m) => m.t === 'welcome' && m.id > again.id, 'na opheffen weer welkom');
  } finally {
    await s.stop();
  }
});

test('toegang: open, goedkeuren en gesloten', async () => {
  const s = await begin();
  try {
    const boss = await s.join('fake', 'Admin');
    s.admin(boss, { a: 'join', mode: 'approve' });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.joinMode === 'approve');

    const yes = await s.connect('fake');
    yes.send(JSON.stringify({ t: 'join', name: 'Ja' }));
    await s.waitFor(yes, (m) => m.t === 'wait');
    const no = await s.connect('fake');
    no.send(JSON.stringify({ t: 'join', name: 'Nee' }));
    await s.waitFor(no, (m) => m.t === 'wait');
    const adm = await s.waitFor(boss, (m) => m.t === 'adm' && m.pending.length === 2, 'verzoeken bij admin');
    const rYes = adm.pending.find((p) => p.name === 'Ja');
    const rNo = adm.pending.find((p) => p.name === 'Nee');

    s.admin(boss, { a: 'let', rid: rYes.rid, ok: true });
    s.admin(boss, { a: 'let', rid: rNo.rid, ok: false });
    await s.waitFor(yes, (m) => m.t === 'welcome');
    const refused = await s.waitFor(no, (m) => m.t === 'denied' && m.why === 'rejected');
    assert.ok(refused.text);
    await s.waitFor(boss, (m) => m.t === 'adm' && m.pending.length === 0);

    s.admin(boss, { a: 'join', mode: 'locked' });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.joinMode === 'locked');
    const late = await s.connect('fake');
    late.send(JSON.stringify({ t: 'join', name: 'Te laat' }));
    await s.waitFor(late, (m) => m.t === 'denied' && m.why === 'locked');

    s.admin(boss, { a: 'join', mode: 'approve' });
    const waiter = await s.connect('fake');
    waiter.send(JSON.stringify({ t: 'join', name: 'Wachter' }));
    await s.waitFor(waiter, (m) => m.t === 'wait');
    s.admin(boss, { a: 'join', mode: 'open' });
    await s.waitFor(waiter, (m) => m.t === 'welcome', 'openzetten laat wachtenden binnen');
  } finally {
    await s.stop();
  }
});

test('een verzoek dat niet beantwoord wordt, verloopt', async () => {
  const s = await begin();
  try {
    const boss = await s.join('fake', 'Admin');
    s.admin(boss, { a: 'join', mode: 'approve' });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.joinMode === 'approve');
    const waiter = await s.connect('fake');
    waiter.send(JSON.stringify({ t: 'join', name: 'Wachter' }));
    await s.waitFor(waiter, (m) => m.t === 'wait');
    s.app.rooms.get('fake').housekeeping(Date.now() + 10 * 60 * 1000);
    const denied = await s.waitFor(waiter, (m) => m.t === 'denied' && m.why === 'timeout');
    assert.ok(denied.text);
  } finally {
    await s.stop();
  }
});

test('vol is vol: een extra speler krijgt "full"', async () => {
  const s = await begin();
  try {
    const boss = await s.join('fake', 'Admin');
    s.admin(boss, { a: 'rules', rules: { maxPlayers: 1 } });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.max === 1);
    const extra = await s.connect('fake');
    extra.send(JSON.stringify({ t: 'join', name: 'Extra' }));
    const full = await s.waitFor(extra, (m) => m.t === 'full');
    assert.equal(full.max, 1);
  } finally {
    await s.stop();
  }
});

test('admin gaat weg: wie het langst meespeelt neemt over; admin kan de rol ook doorgeven', async () => {
  const s = await begin();
  try {
    const one = await s.join('fake', 'Een');
    const two = await s.join('fake', 'Twee');
    const three = await s.join('fake', 'Drie');
    await s.waitFor(three, (m) => m.t === 'roster' && m.players.length === 3);
    const room = s.app.rooms.get('fake');

    s.admin(one, { a: 'admin', id: three.welcome.id });
    await s.waitFor(two, (m) => m.t === 'roster' && m.admin === three.welcome.id);
    s.admin(one, { a: 'rules', rules: { points: 30 } });
    await s.sleep(100);
    assert.equal(room.game.rules.points, 15, 'oude admin heeft geen rechten meer');

    three.close();
    const r = await s.waitFor(one, (m) => m.t === 'roster' && m.admin === one.welcome.id && !m.players.some((p) => p.id === three.welcome.id), 'oudste speler wordt admin');
    assert.ok(r.players.some((p) => p.id === one.welcome.id));
    await s.waitFor(two, (m) => m.t === 'say' && /Een is nu admin/.test(m.text));

    one.close();
    await s.waitFor(two, (m) => m.t === 'roster' && m.admin === two.welcome.id);
    s.admin(two, { a: 'rules', rules: { points: 30 } });
    await s.waitFor(two, (m) => m.t === 'roster' && m.rules.points === 30);

    two.close();
    await s.sleep(150);
    assert.equal(room.game.players.size, 0);
    assert.equal(room.game.rules.points, 15, 'lege kamer begint weer met standaardregels');
    assert.equal(room.adminId, 0);
  } finally {
    await s.stop();
  }
});

test('pauze: de wereld staat stil terwijl snapshots blijven komen', async () => {
  const s = await begin();
  try {
    const boss = await s.join('fake', 'Admin');
    const game = s.app.rooms.get('fake').game;
    await s.sleep(200);
    s.admin(boss, { a: 'pause', on: true });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.paused === true);
    const tick = game.tick;
    const ts = (await s.waitFor(boss, (m) => m.t === 's' && m.pz === 1)).ts;
    await s.sleep(500);
    assert.equal(game.tick, tick, 'geen rekenstappen tijdens de pauze');
    const later = s.last(boss, 's');
    assert.equal(later.pz, 1);
    assert.ok(later.ts > ts, 'klok loopt door, zodat de client niet uit de pas raakt');

    s.admin(boss, { a: 'pause', on: false });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.paused === false);
    await s.sleep(200);
    assert.ok(game.tick > tick, 'daarna loopt het spel weer');
  } finally {
    await s.stop();
  }
});

test('een spammende client wordt afgeremd en onzin crasht niets', async () => {
  const s = await begin();
  try {
    const ws = await s.join('fake', 'Spam');
    for (let i = 0; i < 600; i++) ws.send(JSON.stringify({ t: 'ping', ts: i }));
    ws.send('geen json');
    ws.send(JSON.stringify([1, 2]));
    ws.send(JSON.stringify({ t: 'admin', a: 'rules', rules: 'kapot' }));
    ws.send(JSON.stringify({ t: 'admin', a: 'kick', id: 'x' }));
    await s.sleep(300);
    assert.ok(ws.msgs.filter((m) => m.t === 'pong').length <= 260, 'maximaal ~240 berichten per seconde');
    ws.send(JSON.stringify({ t: 'input', dx: 'a', dy: null, ang: {}, f: 1 }));
    await s.sleep(100);
    assert.equal(ws.readyState, WebSocket.OPEN);
  } finally {
    await s.stop();
  }
});

test('een onbekend game-pad in de WebSocket-URL wordt geweigerd', async () => {
  const s = await begin();
  try {
    const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws/bestaat-niet`);
    const outcome = await new Promise((resolve) => {
      ws.on('open', () => resolve('open'));
      ws.on('error', () => resolve('error'));
      ws.on('close', () => resolve('closed'));
    });
    assert.notEqual(outcome, 'open');
  } finally {
    await s.stop();
  }
});
