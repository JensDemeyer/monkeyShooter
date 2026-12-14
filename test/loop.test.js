'use strict';

/**
 * Tests van de rekenlus (lib/loop.js): vaste 60 Hz-stappen en een gelijkmatige stroom snapshots,
 * ook als de timer van het besturingssysteem onregelmatig tikt (Windows: ~15,6 ms).
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { Loop, STEP } = require('../lib/loop');
const { Room } = require('../lib/room');
const { fakeModule } = require('./fake-game');

// Een kamer met één speler en een nep-verbinding die alle snapshots opvangt.
function oneRoom() {
  const room = new Room(fakeModule());
  const game = room.game;
  const player = game.addPlayer('A');
  const sent = [];
  room.sockets.set(player.id, { readyState: 1, bufferedAmount: 0, send: (m) => sent.push(JSON.parse(m)) });
  return { room, game, sent };
}

// Simuleert een timer die op zijn eigen ritme tikt en meet wanneer er snapshots uitgaan.
function simulate(wakes, seconds = 10) {
  const { room, game } = oneRoom();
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
  return { game, gaps, seconds };
}

test('vaste 60 Hz-stappen en een gelijkmatige stroom snapshots bij elk timerritme', () => {
  const patterns = {
    'Windows (31,2 ms)': [31.2],
    'Windows wisselend (15,6 / 31,2)': [15.6, 31.2],
    'timer van 16 ms': [16],
    'snelle timer (8 ms)': [8],
    onregelmatig: [10, 25, 12, 31, 16],
  };
  for (const [name, wakes] of Object.entries(patterns)) {
    const { game, gaps, seconds } = simulate(wakes);
    assert.ok(Math.abs(game.tick - seconds * 60) <= 2, `${name}: ${game.tick} stappen in ${seconds}s`);
    const rate = gaps.length / seconds;
    assert.ok(rate >= 24 && rate <= 62, `${name}: ${rate.toFixed(1)} snapshots per seconde`);
    const worst = Math.max(...gaps);
    assert.ok(worst <= 66, `${name}: grootste gat tussen snapshots ${worst.toFixed(1)} ms`);
  }
});

test('na een grote hapering niet in één keer inhalen, en stoppen als er niemand speelt', () => {
  const { room, game } = oneRoom();
  let now = 0;
  const loop = new Loop([room], () => now);
  loop.ensure();
  loop.last = 0;
  now = 5000;
  loop.tick(now);
  assert.ok(game.tick <= 6, `maximaal 6 stappen per tik, kreeg ${game.tick}`);

  game.players.clear();
  now += 20;
  loop.tick(now);
  assert.equal(loop.running, false, 'lege server gebruikt geen processortijd');
  loop.stop();
});

test('de stap is een vaste 1/60 s', () => {
  assert.equal(STEP, 1 / 60);
});
