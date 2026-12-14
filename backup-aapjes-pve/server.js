'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const { Game, W, H, MAX_PLAYERS, PLAYER_R, UPGRADES, MONKEY_TYPES, BOSSES, DASH_TIME, DASH_SPEED, MUD_SLOW } = require('./game');

const PUBLIC_DIR = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
const SEND_INTERVAL_MS = 33;
const STEP_MS = 16;

function lanUrls(port) {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const nic of list || []) {
      if (nic.family === 'IPv4' && !nic.internal) urls.push(`http://${nic.address}:${port}`);
    }
  }
  return urls;
}

function cleanName(raw, fallback) {
  const name = String(raw || '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 14);
  return name || fallback;
}

function createGameServer() {
  const game = new Game();
  const sockets = new Map();
  let port = 0;

  const server = http.createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch {
      res.writeHead(400).end('Bad request');
      return;
    }
    if (urlPath === '/') urlPath = '/index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, urlPath));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404).end('Niet gevonden');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
    });
  });

  const wss = new WebSocketServer({ server, maxPayload: 2048 });

  const send = (ws, obj) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
  };
  const broadcastRoster = () => {
    const msg = JSON.stringify({ t: 'roster', max: MAX_PLAYERS, players: game.roster() });
    for (const ws of wss.clients) if (ws.readyState === ws.OPEN) ws.send(msg);
  };

  wss.on('connection', (ws) => {
    ws.isAlive = true;
    ws.player = null;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    send(ws, { t: 'hello', urls: lanUrls(port), max: MAX_PLAYERS, players: game.roster() });

    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.t === 'join' && !ws.player) {
        const player = game.addPlayer(cleanName(msg.name, `Speler${game.players.size + 1}`));
        if (!player) {
          send(ws, { t: 'full', max: MAX_PLAYERS });
          return;
        }
        ws.player = player;
        sockets.set(player.id, ws);
        send(ws, {
          t: 'welcome',
          id: player.id,
          world: { w: W, h: H, pr: PLAYER_R, dashTime: DASH_TIME, dashSpeed: DASH_SPEED, mud: MUD_SLOW },
          upgrades: UPGRADES,
          mtypes: MONKEY_TYPES.map((m) => ({ emoji: m.emoji, r: m.r })),
          bosses: BOSSES.map((b) => ({ name: b.name, emoji: b.emoji, hat: b.hat, hue: b.hue, color: b.color })),
          color: player.color,
        });
        send(ws, game.mapMsg());
        send(ws, game.meInfo(player));
        player.dirty = false;
        broadcastRoster();
      } else if (msg.t === 'input' && ws.player) {
        game.setInput(ws.player, msg);
      } else if (msg.t === 'pick' && ws.player) {
        game.chooseUpgrade(ws.player, msg.id);
      } else if (msg.t === 'ping') {
        send(ws, { t: 'pong', ts: msg.ts });
      }
    });

    ws.on('close', () => {
      if (ws.player) {
        sockets.delete(ws.player.id);
        game.removePlayer(ws.player.id);
        ws.player = null;
        broadcastRoster();
      }
    });
    ws.on('error', () => {});
  });

  let last = process.hrtime.bigint();
  let sinceSend = 0;
  const loop = setInterval(() => {
    const now = process.hrtime.bigint();
    const dt = Math.min(Number(now - last) / 1e9, 0.05);
    last = now;
    game.step(dt);
    sinceSend += dt * 1000;
    if (sinceSend < SEND_INTERVAL_MS - 2) return;
    sinceSend = 0;
    if (game.players.size === 0) return;

    if (game.mapDirty) {
      game.mapDirty = false;
      const mapPayload = JSON.stringify(game.mapMsg());
      for (const ws of sockets.values()) if (ws.readyState === ws.OPEN) ws.send(mapPayload);
    }

    const payload = JSON.stringify(game.snapshot());
    for (const ws of sockets.values()) {
      if (ws.readyState === ws.OPEN && ws.bufferedAmount < 512 * 1024) ws.send(payload);
    }
    for (const p of game.players.values()) {
      if (!p.dirty) continue;
      p.dirty = false;
      const ws = sockets.get(p.id);
      if (ws) send(ws, game.meInfo(p));
    }
  }, STEP_MS);

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 10000);

  return {
    game,
    server,
    listen(p = 0, host = '0.0.0.0') {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(p, host, () => {
          port = server.address().port;
          resolve(port);
        });
      });
    },
    close() {
      clearInterval(loop);
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const app = createGameServer();
  app
    .listen(port)
    .then(() => {
      console.log('\n🐵  Aapjes-aanval draait!  (max ' + MAX_PLAYERS + ' spelers)\n');
      console.log('  Op deze laptop:  http://localhost:' + port);
      const urls = lanUrls(port);
      if (urls.length) console.log('  Voor anderen op het LAN:');
      for (const u of urls) console.log('    ' + u);
      console.log('\n  Stoppen: Ctrl+C\n');
    })
    .catch((err) => {
      console.error(err.code === 'EADDRINUSE' ? `Poort ${port} is al in gebruik. Probeer: set PORT=3001` : err);
      process.exit(1);
    });
}

module.exports = { createGameServer, lanUrls };
