'use strict';

const http = require('http');
const os = require('os');
const path = require('path');
const { Room } = require('./lib/room');
const { Loop } = require('./lib/loop');
const { createStatic } = require('./lib/static');

const GAMES = require('./games');
const PUBLIC_DIR = path.join(__dirname, 'public');
const HOUSEKEEPING_MS = 10000;

function lanUrls(port) {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const nic of list || []) {
      if (nic.family === 'IPv4' && !nic.internal) urls.push(`http://${nic.address}:${port}`);
    }
  }
  return urls;
}

/**
 * Eén server voor alle games: het startscherm op /, elke game op /<id>/ met een eigen kamer
 * (eigen spelers, eigen admin) achter /ws/<id>. Welke games er zijn staat in games/index.js;
 * tests kunnen een eigen lijst meegeven.
 */
function createGameServer({ games = GAMES } = {}) {
  let port = 0;
  const rooms = new Map();
  const roomList = [];
  const loop = new Loop(roomList);
  for (const mod of games) {
    const room = new Room(mod, { onActive: () => loop.ensure(), urls: () => lanUrls(port) });
    rooms.set(mod.id, room);
    roomList.push(room);
  }

  const serveStatic = createStatic(PUBLIC_DIR);
  const server = http.createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch {
      res.writeHead(400).end('Bad request');
      return;
    }
    if (urlPath === '/api/games') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ games: roomList.map((r) => r.info()), urls: lanUrls(port) }));
      return;
    }
    serveStatic(req, res, urlPath).catch(() => {
      if (res.headersSent) res.end();
      else res.writeHead(500).end('Serverfout');
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const match = /^\/ws\/([a-z0-9-]+)\/?(\?.*)?$/.exec(req.url || '');
    const room = match && rooms.get(match[1]);
    if (!room) {
      socket.destroy();
      return;
    }
    room.handleUpgrade(req, socket, head);
  });

  const housekeeping = setInterval(() => roomList.forEach((r) => r.housekeeping()), HOUSEKEEPING_MS);

  return {
    rooms,
    loop,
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
      clearInterval(housekeeping);
      loop.stop();
      for (const room of roomList) room.close();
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
      console.log('\n🎮  Spelletjes-server draait!  Kies op het startscherm:');
      for (const g of GAMES) console.log(`    ${g.icon}  ${g.name}  (${g.kind})`);
      console.log('\n  Op deze laptop:  http://localhost:' + port);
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
