'use strict';

const { WebSocketServer } = require('ws');
const { STEP, SEND_MS, SEND_SLACK_MS, IDLE_PAUSE_PING_MS } = require('./loop');

const JOIN_MODES = ['open', 'approve', 'locked'];
const MAX_MSGS_PER_SEC = 240;
const MAX_BUFFERED = 512 * 1024;
const PENDING_TTL_MS = 90 * 1000;

function cleanName(raw, fallback) {
  const name = String(raw || '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 14);
  return name || fallback;
}

function cleanText(raw, max) {
  return String(raw || '')
    .replace(/[\u0000-\u001f<>]/g, '')
    .trim()
    .slice(0, max);
}

/**
 * Eén kamer per game: eigen spel, eigen spelers en een eigen admin.
 *
 * De eerste mens die binnenkomt is admin. Verlaat de admin de game, dan krijgt wie het langst
 * meespeelt de rol. De admin past regels aan, zet bots neer, zet spelers eruit (of voorgoed
 * buiten de deur), regelt wie er mag meedoen, pauzeert en stuurt berichten.
 *
 * De kamer kent geen enkele game bij naam: alles wat hij van een game nodig heeft staat in het
 * "gamemodule-contract" (de export van games/<id>/index.js, uitgelegd in README-AANPASSEN.md).
 */
class Room {
  constructor(mod, hooks = {}) {
    this.mod = mod;
    this.id = mod.id;
    this.hooks = { onActive() {}, urls: () => [], ...hooks };
    this.pending = new Map();
    this.nextPending = 1;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
    this.wss.on('connection', (ws, req) => this.connect(ws, req));
    this.reset();
  }

  reset() {
    this.game = this.mod.create();
    this.sockets = new Map(); // spelers-id -> websocket
    this.order = new Map(); // spelers-id (mensen) -> volgorde van binnenkomst
    this.joinSeq = 0;
    this.adminId = 0;
    this.joinMode = 'open';
    this.paused = false;
    this.bans = [];
    this.nextBan = 1;
    this.clock = 0;
    this.lastSend = -1e9;
    this.sendDebt = 0;
  }

  active() {
    return this.game.players.size > 0;
  }

  handleUpgrade(req, socket, head) {
    this.wss.handleUpgrade(req, socket, head, (ws) => this.wss.emit('connection', ws, req));
  }

  /* ---------- berichten ---------- */

  send(ws, obj) {
    if (ws.readyState === 1) ws.send(JSON.stringify(obj));
  }

  broadcast(obj) {
    const payload = JSON.stringify(obj);
    for (const ws of this.wss.clients) if (ws.readyState === 1) ws.send(payload);
  }

  rosterMsg() {
    const g = this.game;
    return {
      t: 'roster',
      max: g.maxPlayers(),
      players: g.roster(),
      admin: this.adminId,
      joinMode: this.joinMode,
      paused: this.paused,
      rules: g.rules,
    };
  }

  broadcastRoster() {
    this.broadcast(this.rosterMsg());
  }

  // Na een wijziging door de game zelf (bots erbij of weg): meteen doorgeven en niet nog eens bij de volgende snapshot.
  syncRoster() {
    this.game.rosterDirty = false;
    this.broadcastRoster();
  }

  announce(text) {
    this.broadcast({ t: 'say', from: '', text });
  }

  // Alleen de admin krijgt de lijst met wachtenden en verbannen spelers.
  sendAdm() {
    const ws = this.sockets.get(this.adminId);
    if (!ws) return;
    this.send(ws, {
      t: 'adm',
      pending: [...this.pending].map(([rid, p]) => ({ rid, name: p.name })),
      bans: this.bans.map(({ id, name }) => ({ id, name })),
    });
  }

  info() {
    const g = this.game;
    const admin = g.players.get(this.adminId);
    return {
      id: this.id,
      name: this.mod.name,
      icon: this.mod.icon,
      kind: this.mod.kind,
      blurb: this.mod.blurb,
      card: this.mod.card || null, // plaatje en kleuren voor het kaartje op het startscherm
      phases: this.mod.phases || {}, // leesbare namen voor game.phase
      players: g.players.size,
      humans: g.humanCount(),
      max: g.maxPlayers(),
      phase: g.phase,
      admin: admin ? admin.name : null,
      joinMode: this.joinMode,
      paused: this.paused,
    };
  }

  /* ---------- verbindingen ---------- */

  connect(ws, req) {
    ws.isAlive = true;
    ws.player = null;
    ws.pendingId = 0;
    ws.cid = '';
    ws.ip = String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
    ws.local = ws.ip === '127.0.0.1' || ws.ip === '::1';
    ws.rl = { at: 0, n: 0 };
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    this.send(ws, {
      ...this.rosterMsg(),
      t: 'hello',
      game: { id: this.id, name: this.mod.name, icon: this.mod.icon },
      urls: this.hooks.urls(),
      schema: this.mod.schema,
      actions: this.mod.actions || [],
      presets: this.mod.presets.map(({ id, name, icon, desc }) => ({ id, name, icon, desc })),
    });

    ws.on('message', (data) => {
      const now = Date.now();
      if (now - ws.rl.at > 1000) {
        ws.rl.at = now;
        ws.rl.n = 0;
      }
      if (++ws.rl.n > MAX_MSGS_PER_SEC) return;
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (msg && typeof msg === 'object') this.onMessage(ws, msg);
    });
    ws.on('close', () => this.disconnect(ws));
    ws.on('error', () => {});
  }

  onMessage(ws, msg) {
    switch (msg.t) {
      case 'join':
        this.join(ws, msg);
        break;
      case 'input':
        if (ws.player) this.game.setInput(ws.player, msg);
        break;
      case 'ping':
        this.send(ws, { t: 'pong', ts: msg.ts });
        break;
      case 'admin':
        if (ws.player && ws.player.id === this.adminId) this.admin(ws, msg);
        break;
      default:
        if (ws.player && this.mod.message) this.mod.message(this, ws, msg);
    }
  }

  disconnect(ws) {
    if (ws.pendingId) {
      this.pending.delete(ws.pendingId);
      ws.pendingId = 0;
      this.sendAdm();
    }
    if (ws.player) this.leave(ws.player.id);
  }

  /* ---------- meedoen ---------- */

  isBanned(ws) {
    return this.bans.some((b) => (b.cid && b.cid === ws.cid) || (b.ip && b.ip === ws.ip));
  }

  join(ws, msg) {
    if (ws.player || ws.pendingId) return;
    const name = cleanName(msg.name, `Speler${this.game.humanCount() + 1}`);
    ws.cid = typeof msg.cid === 'string' ? msg.cid.replace(/[^\w-]/g, '').slice(0, 40) : '';
    if (this.isBanned(ws)) {
      this.send(ws, { t: 'denied', why: 'banned', text: 'De admin heeft je uit deze game gezet.' });
      return;
    }
    if (this.game.humanCount() > 0) {
      if (this.joinMode === 'locked') {
        this.send(ws, { t: 'denied', why: 'locked', text: 'De admin heeft de game gesloten voor nieuwe spelers.' });
        return;
      }
      if (this.joinMode === 'approve') {
        const rid = this.nextPending++;
        ws.pendingId = rid;
        this.pending.set(rid, { ws, name, at: Date.now() });
        this.send(ws, { t: 'wait' });
        this.sendAdm();
        return;
      }
    }
    this.admit(ws, name);
  }

  admit(ws, name) {
    const game = this.game;
    ws.pendingId = 0;
    const player = game.addPlayer(name);
    if (!player) {
      this.send(ws, { t: 'full', max: game.maxPlayers() });
      return false;
    }
    ws.player = player;
    this.sockets.set(player.id, ws);
    this.order.set(player.id, ++this.joinSeq);
    if (!this.sockets.has(this.adminId)) this.adminId = player.id;
    game.rosterDirty = false;
    this.send(ws, { t: 'welcome', id: player.id, game: this.id, color: player.color, ...this.mod.welcome(game, player) });
    for (const m of this.mod.intro(game, player)) this.send(ws, m);
    this.broadcastRoster();
    this.sendAdm();
    this.hooks.onActive();
    return true;
  }

  leave(id) {
    const ws = this.sockets.get(id);
    this.sockets.delete(id);
    this.order.delete(id);
    if (ws) ws.player = null;
    this.game.removePlayer(id);
    if (this.game.humanCount() === 0) {
      this.empty();
      return;
    }
    if (id === this.adminId) this.promote();
    this.broadcastRoster();
    this.sendAdm();
  }

  // Iedereen is weg: de game begint weer met standaardregels en de eerste wachtende wordt admin.
  empty() {
    const waiting = [...this.pending.values()];
    this.pending.clear();
    this.reset();
    this.broadcastRoster();
    for (const w of waiting) if (w.ws.readyState === 1) this.admit(w.ws, w.name);
  }

  promote(preferId) {
    let best = preferId && this.order.has(preferId) ? preferId : 0;
    if (!best) {
      let bestSeq = Infinity;
      for (const [id, seq] of this.order) {
        if (seq < bestSeq) {
          best = id;
          bestSeq = seq;
        }
      }
    }
    this.adminId = best;
    const p = this.game.players.get(best);
    if (p) this.announce(`👑 ${p.name} is nu admin`);
  }

  /* ---------- admin ---------- */

  admin(ws, msg) {
    const id = Number(msg.id) | 0;
    switch (msg.a) {
      case 'rules':
        this.setRules(msg.rules);
        break;
      case 'preset': {
        const preset = this.mod.presets.find((p) => p.id === msg.id);
        if (preset) this.setRules(preset.rules);
        break;
      }
      case 'kick':
        this.kick(id, !!msg.ban, ws);
        break;
      case 'unban':
        this.bans = this.bans.filter((b) => b.id !== id);
        this.sendAdm();
        break;
      case 'admin':
        if (id !== this.adminId && this.order.has(id)) {
          this.promote(id);
          this.broadcastRoster();
          this.sendAdm();
        }
        break;
      case 'join':
        if (JOIN_MODES.includes(msg.mode)) this.setJoinMode(msg.mode);
        break;
      case 'let':
        this.decide(Number(msg.rid) | 0, !!msg.ok);
        break;
      case 'pause':
        if (this.paused !== !!msg.on) {
          this.paused = !!msg.on;
          this.broadcastRoster();
        }
        break;
      case 'say': {
        const text = cleanText(msg.text, 80);
        const me = this.game.players.get(this.adminId);
        if (text) this.broadcast({ t: 'say', from: me ? me.name : '', text });
        break;
      }
      default:
        if (this.mod.admin) this.mod.admin(this, ws, msg);
    }
  }

  setRules(patch) {
    if (this.game.setRules(patch).length) this.syncRoster();
  }

  setJoinMode(mode) {
    if (mode === this.joinMode) return;
    this.joinMode = mode;
    if (mode !== 'approve') for (const rid of [...this.pending.keys()]) this.decide(rid, mode === 'open');
    this.broadcastRoster();
  }

  decide(rid, ok) {
    const p = this.pending.get(rid);
    if (!p) return;
    this.pending.delete(rid);
    p.ws.pendingId = 0;
    if (p.ws.readyState === 1) {
      if (ok) this.admit(p.ws, p.name);
      else this.send(p.ws, { t: 'denied', why: 'rejected', text: 'De admin heeft je verzoek niet goedgekeurd.' });
    }
    this.sendAdm();
  }

  kick(id, ban, adminWs) {
    const p = this.game.players.get(id);
    if (!p || id === this.adminId) return;
    if (p.bot) {
      this.game.dismissBot(id);
      this.syncRoster();
      return;
    }
    const ws = this.sockets.get(id);
    if (ban && ws) {
      this.bans.push({ id: this.nextBan++, name: p.name, cid: ws.cid, ip: ws.local || ws.ip === adminWs.ip ? '' : ws.ip });
    }
    this.leave(id);
    if (ws) this.send(ws, { t: 'kicked', ban: !!ban });
  }

  /* ---------- tikken ---------- */

  advance(steps, elapsed, nowMs) {
    if (this.paused) {
      this.clock += elapsed;
      if (nowMs - this.lastSend >= IDLE_PAUSE_PING_MS) this.sendSnapshot(nowMs);
      return;
    }
    const game = this.game;
    for (let i = 0; i < steps; i++) {
      game.step(STEP);
      this.clock += STEP;
    }
    // Een snapshot per ~33 ms, maar nooit minder dan één per timer-tik zodra die tikken trager zijn (rest telt mee voor de volgende).
    this.sendDebt = Math.min(this.sendDebt + elapsed * 1000, 2 * SEND_MS);
    if (steps > 0 && this.sendDebt >= SEND_MS - SEND_SLACK_MS) {
      this.sendDebt = Math.max(0, this.sendDebt - SEND_MS);
      this.sendSnapshot(nowMs);
    }
  }

  sendSnapshot(nowMs) {
    this.lastSend = nowMs;
    const game = this.game;
    if (game.rosterDirty) {
      game.rosterDirty = false;
      this.broadcastRoster();
    }
    if (game.mapDirty) {
      game.mapDirty = false;
      const map = JSON.stringify(game.mapMsg());
      for (const ws of this.sockets.values()) if (ws.readyState === 1) ws.send(map);
    }
    const snap = game.snapshot();
    snap.ts = Math.round(this.clock * 1000);
    if (this.paused) snap.pz = 1;
    const payload = JSON.stringify(snap);
    for (const ws of this.sockets.values()) {
      if (ws.readyState === 1 && ws.bufferedAmount < MAX_BUFFERED) ws.send(payload);
    }
    if (this.mod.afterSend) this.mod.afterSend(this);
  }

  // Elke paar seconden: dode verbindingen opruimen en verlopen toegangsverzoeken afwijzen.
  housekeeping(now = Date.now()) {
    for (const ws of this.wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
    for (const [rid, p] of this.pending) {
      if (now - p.at > PENDING_TTL_MS) {
        this.pending.delete(rid);
        p.ws.pendingId = 0;
        this.send(p.ws, { t: 'denied', why: 'timeout', text: 'De admin heeft niet gereageerd. Probeer het opnieuw.' });
        this.sendAdm();
      }
    }
  }

  close() {
    for (const ws of this.wss.clients) ws.terminate();
    this.wss.close();
  }
}

module.exports = { Room, cleanName };
