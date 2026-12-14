'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const zlib = require('node:zlib');
const WebSocket = require('ws');
const { createGameServer } = require('../server');
const { Loop, STEP } = require('../lib/loop');
const { Room } = require('../lib/room');
const { WEAPONS } = require('../games/battle/game');

/* ---------- hulpjes ---------- */

async function start() {
  const app = createGameServer();
  const port = await app.listen(0, '127.0.0.1');
  const open = [];
  const waitFor = async (ws, pred, label = 'bericht') => {
    for (let i = 0; i < 120; i++) {
      const hit = ws.msgs.find(pred);
      if (hit) return hit;
      await new Promise((r) => setTimeout(r, 25));
    }
    throw new Error(`timeout: ${label}`);
  };
  const connect = (game = 'battle') =>
    new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/${game}`);
      ws.msgs = [];
      ws.on('message', (d) => ws.msgs.push(JSON.parse(d.toString())));
      ws.on('open', () => resolve(ws));
      open.push(ws);
    });
  const join = async (game, name, cid) => {
    const ws = await connect(game);
    ws.send(JSON.stringify({ t: 'join', name, cid }));
    ws.welcome = await waitFor(ws, (m) => m.t === 'welcome', `welcome ${name}`);
    return ws;
  };
  const admin = (ws, msg) => ws.send(JSON.stringify({ t: 'admin', ...msg }));
  const last = (ws, t) => [...ws.msgs].reverse().find((m) => m.t === t);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const get = (path, headers = {}) =>
    new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port, path, headers }, (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });
  const stop = async () => {
    for (const ws of open) ws.terminate();
    await app.close();
  };
  return { app, port, connect, join, waitFor, admin, last, sleep, get, stop };
}

/* ---------- pagina's en startscherm ---------- */

test('startscherm, beide games en gedeelde bestanden worden geserveerd (met cache en gzip)', async () => {
  const s = await start();
  try {
    const home = await s.get('/');
    assert.equal(home.status, 200);
    assert.match(home.body.toString(), /Kies je game/);
    for (const game of ['battle', 'aapjes']) {
      const page = await s.get(`/${game}/`);
      assert.equal(page.status, 200, `/${game}/ bestaat`);
      assert.match(page.body.toString(), /<canvas/);
      const slashless = await s.get(`/${game}`);
      assert.equal(slashless.status, 301);
      assert.equal(slashless.headers.location, `/${game}/`);
    }
    const js = await s.get('/shared/admin.js', { 'Accept-Encoding': 'gzip' });
    assert.equal(js.status, 200);
    assert.equal(js.headers['content-encoding'], 'gzip');
    assert.match(zlib.gunzipSync(js.body).toString(), /createAdmin/);
    const again = await s.get('/shared/admin.js', { 'If-None-Match': js.headers.etag });
    assert.equal(again.status, 304, 'ongewijzigd bestand = 304');
    assert.equal((await s.get('/nope.js')).status, 404);
    assert.notEqual((await s.get('/..%2Fserver.js')).status, 200, 'geen bestanden buiten public');

    const api = JSON.parse((await s.get('/api/games')).body.toString());
    assert.deepEqual(api.games.map((g) => g.id), ['battle', 'aapjes']);
    assert.ok(api.games.every((g) => g.humans === 0 && g.admin === null));
  } finally {
    await s.stop();
  }
});

/* ---------- kamers en admin ---------- */

test('elke game heeft zijn eigen kamer en zijn eigen admin', async () => {
  const s = await start();
  try {
    const a = await s.join('battle', 'Anna');
    const b = await s.join('aapjes', 'Bram');
    assert.equal(a.welcome.game, 'battle');
    assert.equal(b.welcome.game, 'aapjes');
    const ra = await s.waitFor(a, (m) => m.t === 'roster' && m.admin === a.welcome.id);
    const rb = await s.waitFor(b, (m) => m.t === 'roster' && m.admin === b.welcome.id);
    assert.ok(ra.players.every((p) => p.name !== 'Bram'), 'kamers zijn gescheiden');
    assert.ok(rb.players.every((p) => p.name !== 'Anna'));

    const api = JSON.parse((await s.get('/api/games')).body.toString());
    const battle = api.games.find((g) => g.id === 'battle');
    const aapjes = api.games.find((g) => g.id === 'aapjes');
    assert.equal(battle.admin, 'Anna');
    assert.equal(aapjes.admin, 'Bram');
    assert.equal(battle.humans, 1);
    assert.equal(aapjes.humans, 1);

    const lobby = await s.connect('battle');
    const hello = await s.waitFor(lobby, (m) => m.t === 'hello');
    assert.ok(hello.schema.length > 5 && hello.presets.length >= 3 && hello.actions.length >= 1, 'schema, presets en acties gaan mee');
    assert.equal(hello.admin, a.welcome.id);
    assert.equal(hello.game.id, 'battle');
  } finally {
    await s.stop();
  }
});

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

test('alleen de admin mag regels, bots en spelers beheren; regels worden gecontroleerd', async () => {
  const s = await start();
  try {
    const boss = await s.join('battle', 'Admin');
    const pal = await s.join('battle', 'Maatje');
    await s.waitFor(pal, (m) => m.t === 'roster' && m.players.filter((p) => !p.bot).length === 2);

    s.admin(pal, { a: 'rules', rules: { scoreLimit: 50 } });
    s.admin(pal, { a: 'kick', id: boss.welcome.id });
    s.admin(pal, { a: 'addBot' });
    await s.sleep(150);
    const game = s.app.rooms.get('battle').game;
    assert.equal(game.rules.scoreLimit, 15, 'maatje is geen admin');
    assert.ok(game.players.has(boss.welcome.id));

    s.admin(boss, { a: 'rules', rules: { scoreLimit: 7, matchTime: 120, weapons: ['rocket'], bogus: 1 } });
    const r = await s.waitFor(pal, (m) => m.t === 'roster' && m.rules.matchTime === 120, 'regels bij iedereen');
    assert.equal(r.rules.scoreLimit, 5);
    assert.deepEqual(r.rules.weapons, ['rocket']);
    assert.equal(r.rules.bogus, undefined);

    s.admin(boss, { a: 'preset', id: 'snel' });
    await s.waitFor(pal, (m) => m.t === 'roster' && m.rules.respawn === 1, 'preset');
    s.admin(boss, { a: 'preset', id: 'bestaat-niet' });

    s.admin(boss, { a: 'say', text: '  Nog één ronde! <b>x</b>' });
    const say = await s.waitFor(pal, (m) => m.t === 'say' && m.from === 'Admin');
    assert.equal(say.text, 'Nog één ronde! bx/b');
  } finally {
    await s.stop();
  }
});

test('bots toevoegen, bijstellen en weghalen door de admin', async () => {
  const s = await start();
  try {
    const boss = await s.join('battle', 'Admin');
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.length === 3);
    s.admin(boss, { a: 'rules', rules: { fill: 1 } });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.length === 1);
    s.admin(boss, { a: 'addBot', skill: 2 });
    const added = await s.waitFor(boss, (m) => m.t === 'roster' && m.players.length === 2 && m.players.some((p) => p.bot && p.skill === 2), 'pittige bot');
    const bot = added.players.find((p) => p.bot);
    s.admin(boss, { a: 'botSkill', id: bot.id, skill: 0 });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.some((p) => p.id === bot.id && p.skill === 0), 'bot niveau');
    s.admin(boss, { a: 'kick', id: bot.id });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.length === 1 && m.rules.fill === 1, 'bot weg');
    s.admin(boss, { a: 'restart' });
    for (let i = 0; i < 40 && s.app.rooms.get('battle').game.matchNo < 2; i++) await s.sleep(25);
    assert.equal(s.app.rooms.get('battle').game.matchNo >= 2, true, 'ronde herstart');
  } finally {
    await s.stop();
  }
});

test('kicken en weren: weggestuurde spelers kunnen terug, geweerde niet (tot de admin het opheft)', async () => {
  const s = await start();
  try {
    const boss = await s.join('battle', 'Admin');
    const guest = await s.join('battle', 'Gast', 'cid-gast');
    const room = s.app.rooms.get('battle');

    s.admin(boss, { a: 'kick', id: boss.welcome.id });
    await s.sleep(100);
    assert.ok(room.game.players.has(boss.welcome.id), 'admin kan zichzelf niet kicken');

    s.admin(boss, { a: 'kick', id: guest.welcome.id });
    await s.waitFor(guest, (m) => m.t === 'kicked' && !m.ban);
    await s.waitFor(boss, (m) => m.t === 'roster' && m.players.filter((p) => !p.bot).length === 1);
    guest.send(JSON.stringify({ t: 'join', name: 'Gast', cid: 'cid-gast' }));
    const again = await s.waitFor(guest, (m) => m.t === 'welcome' && m.id !== guest.welcome.id, 'opnieuw welkom');
    assert.ok(again.id);

    s.admin(boss, { a: 'kick', id: again.id, ban: true });
    await s.waitFor(guest, (m) => m.t === 'kicked' && m.ban);
    guest.send(JSON.stringify({ t: 'join', name: 'Gast', cid: 'cid-gast' }));
    const denied = await s.waitFor(guest, (m) => m.t === 'denied' && m.why === 'banned');
    assert.ok(denied.text);
    const adm = await s.waitFor(boss, (m) => m.t === 'adm' && m.bans.length === 1);

    s.admin(boss, { a: 'unban', id: adm.bans[0].id });
    await s.waitFor(boss, (m) => m.t === 'adm' && m.bans.length === 0);
    guest.send(JSON.stringify({ t: 'join', name: 'Gast', cid: 'cid-gast' }));
    await s.waitFor(guest, (m) => m.t === 'welcome' && m.id > again.id, 'na opheffen weer welkom');
  } finally {
    await s.stop();
  }
});

test('toegang: open, goedkeuren en gesloten', async () => {
  const s = await start();
  try {
    const boss = await s.join('battle', 'Admin');
    s.admin(boss, { a: 'join', mode: 'approve' });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.joinMode === 'approve');

    const yes = await s.connect('battle');
    yes.send(JSON.stringify({ t: 'join', name: 'Ja' }));
    await s.waitFor(yes, (m) => m.t === 'wait');
    const no = await s.connect('battle');
    no.send(JSON.stringify({ t: 'join', name: 'Nee' }));
    await s.waitFor(no, (m) => m.t === 'wait');
    const adm = await s.waitFor(boss, (m) => m.t === 'adm' && m.pending.length === 2, 'verzoeken bij admin');
    const [rYes, rNo] = [adm.pending.find((p) => p.name === 'Ja'), adm.pending.find((p) => p.name === 'Nee')];

    s.admin(boss, { a: 'let', rid: rYes.rid, ok: true });
    s.admin(boss, { a: 'let', rid: rNo.rid, ok: false });
    await s.waitFor(yes, (m) => m.t === 'welcome');
    const refused = await s.waitFor(no, (m) => m.t === 'denied' && m.why === 'rejected');
    assert.ok(refused.text);
    await s.waitFor(boss, (m) => m.t === 'adm' && m.pending.length === 0);

    s.admin(boss, { a: 'join', mode: 'locked' });
    await s.waitFor(boss, (m) => m.t === 'roster' && m.joinMode === 'locked');
    const late = await s.connect('battle');
    late.send(JSON.stringify({ t: 'join', name: 'Te laat' }));
    await s.waitFor(late, (m) => m.t === 'denied' && m.why === 'locked');

    s.admin(boss, { a: 'join', mode: 'approve' });
    const waiter = await s.connect('battle');
    waiter.send(JSON.stringify({ t: 'join', name: 'Wachter' }));
    await s.waitFor(waiter, (m) => m.t === 'wait');
    s.admin(boss, { a: 'join', mode: 'open' });
    await s.waitFor(waiter, (m) => m.t === 'welcome', 'openzetten laat wachtenden binnen');
  } finally {
    await s.stop();
  }
});

test('admin gaat weg: wie het langst meespeelt neemt over; admin kan de rol ook doorgeven', async () => {
  const s = await start();
  try {
    const one = await s.join('battle', 'Een');
    const two = await s.join('battle', 'Twee');
    const three = await s.join('battle', 'Drie');
    await s.waitFor(three, (m) => m.t === 'roster' && m.players.filter((p) => !p.bot).length === 3);

    s.admin(one, { a: 'admin', id: three.welcome.id });
    await s.waitFor(two, (m) => m.t === 'roster' && m.admin === three.welcome.id);
    s.admin(one, { a: 'rules', rules: { scoreLimit: 30 } });
    await s.sleep(100);
    assert.equal(s.app.rooms.get('battle').game.rules.scoreLimit, 15, 'oude admin heeft geen rechten meer');

    three.close();
    const r = await s.waitFor(one, (m) => m.t === 'roster' && m.admin === one.welcome.id && !m.players.some((p) => p.id === three.welcome.id), 'oudste speler wordt admin');
    assert.ok(r.players.some((p) => p.id === one.welcome.id));
    const say = await s.waitFor(two, (m) => m.t === 'say' && /Een is nu admin/.test(m.text));
    assert.match(say.text, /Een/);

    one.close();
    await s.waitFor(two, (m) => m.t === 'roster' && m.admin === two.welcome.id);
    s.admin(two, { a: 'rules', rules: { scoreLimit: 30 } });
    await s.waitFor(two, (m) => m.t === 'roster' && m.rules.scoreLimit === 30);

    two.close();
    await s.sleep(150);
    const room = s.app.rooms.get('battle');
    assert.equal(room.game.players.size, 0);
    assert.equal(room.game.rules.scoreLimit, 15, 'lege kamer begint weer met standaardregels');
    assert.equal(room.adminId, 0);
  } finally {
    await s.stop();
  }
});

test('pauze: de wereld staat stil terwijl snapshots blijven komen', async () => {
  const s = await start();
  try {
    const boss = await s.join('battle', 'Admin');
    const game = s.app.rooms.get('battle').game;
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
  const s = await start();
  try {
    const ws = await s.join('battle', 'Spam');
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

/* ---------- de rekenlus ---------- */

function fakeRoom() {
  const sent = [];
  const game = {
    players: new Map([[1, {}]]),
    rules: {},
    steps: 0,
    humanCount: () => 1,
    maxPlayers: () => 4,
    roster: () => [],
    setRules: () => [],
    step() {
      this.steps++;
    },
    snapshot: () => ({ t: 's' }),
  };
  const mod = { id: 'fake', name: 'f', icon: 'f', kind: 'f', blurb: 'f', schema: [], presets: [], create: () => game, welcome: () => ({}), intro: () => [] };
  const room = new Room(mod);
  room.sockets.set(1, { readyState: 1, bufferedAmount: 0, send: (m) => sent.push(JSON.parse(m)) });
  return { room, game, sent };
}

// Simuleert een timer die op zijn eigen ritme tikt (Windows: ~15,6 ms) en meet wanneer er snapshots uitgaan.
function simulate(wakes, seconds = 10) {
  const { room, game, sent } = fakeRoom();
  let now = 1000;
  const sendTimes = [];
  const origSend = room.sendSnapshot.bind(room);
  room.sendSnapshot = (t) => {
    sendTimes.push(t);
    origSend(t);
  };
  const loop = new Loop([room], () => now);
  loop.last = now;
  loop.timer = {};
  let i = 0;
  const end = now + seconds * 1000;
  while (now < end) {
    now += wakes[i++ % wakes.length];
    loop.tick(now);
  }
  const gaps = sendTimes.slice(1).map((t, k) => t - sendTimes[k]);
  return { game, sent, gaps, seconds, loop };
}

test('rekenlus: vaste 60 Hz-stappen en een gelijkmatige stroom snapshots bij elk timerritme', () => {
  const patterns = {
    'Windows (31,2 ms)': [31.2],
    'Windows wisselend (15,6 / 31,2)': [15.6, 31.2],
    'timer van 16 ms': [16],
    'snelle timer (8 ms)': [8],
    'onregelmatig': [10, 25, 12, 31, 16],
  };
  for (const [name, wakes] of Object.entries(patterns)) {
    const { game, gaps, seconds } = simulate(wakes);
    assert.ok(Math.abs(game.steps - seconds * 60) <= 2, `${name}: ${game.steps} stappen in ${seconds}s`);
    const rate = (gaps.length / seconds);
    assert.ok(rate >= 24 && rate <= 62, `${name}: ${rate.toFixed(1)} snapshots per seconde`);
    const worst = Math.max(...gaps);
    assert.ok(worst <= 66, `${name}: grootste gat tussen snapshots ${worst.toFixed(1)} ms`);
  }
});

test('rekenlus: na een grote hapering niet in één keer inhalen, en stoppen als er niemand speelt', () => {
  const { room, game } = fakeRoom();
  let now = 0;
  const loop = new Loop([room], () => now);
  loop.ensure();
  loop.last = 0;
  now = 5000;
  loop.tick(now);
  assert.ok(game.steps <= 6, `maximaal 6 stappen per tik, kreeg ${game.steps}`);

  game.players.clear();
  now += 20;
  loop.tick(now);
  assert.equal(loop.running, false, 'lege server gebruikt geen processortijd');
  loop.stop();
});

test('de stap is een vaste 1/60 s', () => {
  assert.equal(STEP, 1 / 60);
});
