'use strict';

/**
 * Hulpjes voor tests die de echte server (HTTP + WebSocket) opstarten.
 *
 *   const { start } = require('../../../test/helpers');
 *   const s = await start();                      // alle echte games
 *   const s = await start({ games: [mijnGame] }); // alleen deze game(s)
 *   const ws = await s.join('battle', 'Anna');    // verbinden + meedoen (wacht op 'welcome')
 *   ...
 *   await s.stop();
 */

const http = require('node:http');
const WebSocket = require('ws');
const { createGameServer } = require('../server');

async function start(opts = {}) {
  const app = createGameServer(opts);
  const port = await app.listen(0, '127.0.0.1');
  const open = [];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Wacht tot er een bericht aankomt dat aan 'pred' voldoet (en geeft dat bericht terug).
  const waitFor = async (ws, pred, label = 'bericht') => {
    for (let i = 0; i < 120; i++) {
      const hit = ws.msgs.find(pred);
      if (hit) return hit;
      await sleep(25);
    }
    throw new Error(`timeout: ${label}`);
  };

  const connect = (gameId) =>
    new Promise((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/${gameId}`);
      ws.msgs = [];
      ws.on('message', (d) => ws.msgs.push(JSON.parse(d.toString())));
      ws.on('open', () => resolve(ws));
      open.push(ws);
    });

  const join = async (gameId, name, cid) => {
    const ws = await connect(gameId);
    ws.send(JSON.stringify({ t: 'join', name, cid }));
    ws.welcome = await waitFor(ws, (m) => m.t === 'welcome', `welcome ${name}`);
    return ws;
  };

  const admin = (ws, msg) => ws.send(JSON.stringify({ t: 'admin', ...msg }));
  const last = (ws, t) => [...ws.msgs].reverse().find((m) => m.t === t);

  const get = (path, headers = {}) =>
    new Promise((resolve, reject) => {
      http
        .get({ host: '127.0.0.1', port, path, headers }, (res) => {
          const chunks = [];
          res.on('data', (c) => chunks.push(c));
          res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        })
        .on('error', reject);
    });

  const stop = async () => {
    for (const ws of open) ws.terminate();
    await app.close();
  };

  return { app, port, connect, join, waitFor, admin, last, sleep, get, stop };
}

module.exports = { start };
