'use strict';

/**
 * De kern van Bananen-battle: de klasse `Game` met spelers en bots-beheer, de regels van de admin,
 * de wedstrijd-flow (ronde starten/beëindigen), de hoofdlus `step` en de `snapshot` voor de clients.
 * Al het andere staat in eigen bestanden en wordt onderaan aan `Game` gehangen:
 *   movement.js (lopen, rollen, zones), combat.js (schieten, schade, schillen), bots.js (AI),
 *   pickups.js (cadeautjes), hazards.js (natuurrampen), crown.js (Gouden Kroon).
 * Vaste getallen staan in config.js, admin-regels in rules.js, de kaart in maps.js.
 */

const { W, H, BIOME_COUNT, SPAWNS, generateArena } = require('./maps');
const { defaults, applyRules } = require('../../lib/rules');
const {
  COUNTDOWN, OVER_TIME, MAX_HP, DASH_CD, PEEL_CD, COLORS, BOT_NAMES, P_WEAPON,
} = require('./config');
const { BOT_SKILLS, RULES } = require('./rules');
const { clamp, int, round, shuffle } = require('./util');

class Game {
  constructor(opts = {}) {
    this.autoFill = opts.autoFill !== false;
    this.rules = defaults(RULES);
    this.players = new Map();
    this.nextId = 1;
    this.time = 0;
    this.tick = 0;
    this.events = [];
    this.phase = 'idle';
    this.timer = 0;
    this.matchNo = 0;
    this.matchTime = 0;
    this.overtime = false;
    this.biome = 0;
    this.nextBiome = -1;
    this.cratesBroken = false;
    this.aliveList = [];
    this.mapVersion = 0;
    this.mapDirty = false;
    this.rosterDirty = false;
    this.results = null;
    this.syncing = false;
    this.obstacles = [];
    this.crates = [];
    this.zones = [];
    this.spots = [];
    this.clearField();
  }

  clearField() {
    this.bullets = [];
    this.pickups = [];
    this.hazards = [];
    this.peels = [];
    this.crown = null;
  }

  humanCount() {
    let n = 0;
    for (const p of this.players.values()) if (!p.bot) n++;
    return n;
  }

  maxPlayers() {
    return this.rules.maxPlayers;
  }

  roster() {
    const out = [];
    for (const p of this.players.values()) out.push({ id: p.id, name: p.name, color: p.color, slot: p.slot, bot: p.bot, skill: p.bot ? p.skill : undefined });
    return out;
  }

  /* ---------- spelers ---------- */

  addPlayer(name, opts = {}) {
    const bot = !!opts.bot;
    if (this.players.size >= this.maxPlayers()) {
      if (bot) return null;
      let victim = null;
      for (const q of this.players.values()) if (q.bot) victim = q;
      if (!victim) return null;
      this.removePlayer(victim.id);
    }
    const used = new Set();
    for (const q of this.players.values()) used.add(q.slot);
    let slot = 0;
    while (used.has(slot)) slot++;
    const p = {
      id: this.nextId++,
      name,
      slot,
      bot,
      color: COLORS[slot],
      input: { dx: 0, dy: 0, fire: false, ang: 0, dash: false, peel: false },
      ang: 0,
      x: W / 2,
      y: H / 2,
      wins: 0,
      speedMul: 1,
      skill: bot ? (Number.isInteger(opts.skill) ? opts.skill : this.rules.skill) : 0,
    };
    this.players.set(p.id, p);
    this.resetStats(p);
    this.rosterDirty = true;
    if (this.phase === 'idle') {
      if (!bot) this.newMatch();
    } else {
      this.spawnPlayer(p);
    }
    this.syncBots();
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (this.crown && this.crown.holder === id) this.dropCrown(p.x, p.y);
    this.players.delete(id);
    this.peels = this.peels.filter((e) => e.owner !== id);
    this.rosterDirty = true;
    if (this.humanCount() === 0) {
      this.players.clear();
      this.phase = 'idle';
      this.clearField();
      this.events = [];
    } else {
      this.syncBots();
    }
  }

  // Bots vullen het veld aan tot het gekozen aantal deelnemers.
  syncBots() {
    if (!this.autoFill || this.syncing) return;
    const humans = this.humanCount();
    if (humans === 0) return;
    this.syncing = true;
    const max = this.maxPlayers();
    const want = clamp(Math.min(this.rules.fill, max) - humans, 0, max - humans);
    const bots = [];
    for (const p of this.players.values()) if (p.bot) bots.push(p);
    while (bots.length < want) {
      const taken = new Set([...this.players.values()].map((p) => p.name));
      const name = BOT_NAMES.find((n) => !taken.has(n)) || `Bot${bots.length + 1}`;
      const b = this.addPlayer(name, { bot: true });
      if (!b) break;
      bots.push(b);
    }
    while (bots.length > want) {
      bots.sort((a, b) => a.score - b.score);
      this.removePlayer(bots.shift().id);
    }
    this.syncing = false;
  }

  // Past regels van de admin toe en geeft de veranderde sleutels terug.
  setRules(patch) {
    const r = this.rules;
    const changed = applyRules(RULES, r, patch);
    if (!changed.length) return changed;
    const humans = this.humanCount();
    r.maxPlayers = Math.max(r.maxPlayers, humans);
    r.fill = Math.min(r.fill, r.maxPlayers);
    if (changed.includes('skill')) for (const p of this.players.values()) if (p.bot) p.skill = r.skill;
    if (changed.includes('biome') && this.phase === 'over') this.nextBiome = this.chooseBiome();
    this.syncBots();
    return changed;
  }

  // Een extra bot erbij (admin).
  addBot(skill) {
    if (this.players.size >= this.maxPlayers() || this.humanCount() === 0) return null;
    this.rules.fill = this.players.size + 1;
    const before = new Set(this.players.keys());
    this.syncBots();
    for (const p of this.players.values()) {
      if (!before.has(p.id) && Number.isInteger(skill) && skill >= 0 && skill < BOT_SKILLS.length) p.skill = skill;
      if (!before.has(p.id)) return p;
    }
    return null;
  }

  // Een bot weghalen (admin): het aantal deelnemers gaat mee omlaag, anders komt hij meteen terug.
  dismissBot(id) {
    const p = this.players.get(id);
    if (!p || !p.bot) return false;
    this.rules.fill = Math.max(1, this.players.size - 1);
    this.removePlayer(id);
    return true;
  }

  setBotSkill(id, skill) {
    const p = this.players.get(id);
    if (p && p.bot && Number.isInteger(skill) && skill >= 0 && skill < BOT_SKILLS.length) {
      p.skill = skill;
      this.rosterDirty = true;
    }
  }

  // Admin-acties: 'restart' begint meteen een nieuwe ronde in dezelfde wereld, 'finish' sluit de lopende ronde af.
  command(name) {
    if (this.phase === 'idle') return;
    if (name === 'restart') {
      this.nextBiome = this.rules.biome >= 0 ? this.rules.biome : this.biome;
      this.newMatch();
    } else if (name === 'finish' && this.phase === 'play') {
      this.endMatch(this.ranking()[0]);
    }
  }

  setInput(p, msg) {
    const num = (v, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : 0);
    p.input.dx = num(msg.dx, -1, 1);
    p.input.dy = num(msg.dy, -1, 1);
    p.input.ang = num(msg.ang, -10, 10);
    p.input.fire = !!msg.f;
    if (msg.d) p.input.dash = true;
    if (msg.e) p.input.peel = true;
  }

  resetStats(p) {
    p.score = 0;
    p.kills = 0;
    p.deaths = 0;
    p.streak = 0;
    p.bestStreak = 0;
    p.crownTime = 0;
    p.crownAcc = 0;
    p.shots = 0;
    p.hits = 0;
    this.resetCombat(p);
  }

  resetCombat(p) {
    p.hp = MAX_HP;
    p.alive = true;
    p.weapon = 0;
    p.ammo = 0;
    p.inv = 0;
    p.cd = 0;
    p.dashCd = 0;
    p.dashT = 0;
    p.ddx = 0;
    p.ddy = 0;
    p.peelCd = 0;
    p.portalCd = 0;
    p.star = 0;
    p.rapid = 0;
    p.speedT = 0;
    p.slow = 0;
    p.slipT = 0;
    p.slipDx = 0;
    p.slipDy = 0;
    p.shield = 0;
    p.kx = 0;
    p.ky = 0;
    p.mvx = 0;
    p.mvy = 0;
    p.lastDx = 1;
    p.lastDy = 0;
    p.lastBy = 0;
    p.lastT = -99;
    p.respawnT = 0;
  }

  /* ---------- wedstrijd ---------- */

  // Eerste ronde willekeurig, daarna elke keer een andere wereld, tenzij de admin er één heeft vastgezet.
  chooseBiome(first = false) {
    const pick = this.rules.biome;
    if (pick >= 0) return pick;
    return first ? int(BIOME_COUNT) : (this.biome + 1 + int(BIOME_COUNT - 1)) % BIOME_COUNT;
  }

  newMatch() {
    this.matchNo++;
    this.biome = this.nextBiome >= 0 ? this.nextBiome : this.chooseBiome(this.matchNo === 1);
    this.nextBiome = -1;
    this.clearField();
    this.buildMap();
    const spawns = shuffle(SPAWNS.slice(0, 4));
    let i = 0;
    for (const p of this.players.values()) {
      this.resetStats(p);
      const s = spawns[i++ % spawns.length];
      p.x = s[0];
      p.y = s[1];
      p.ang = Math.atan2(H / 2 - s[1], W / 2 - s[0]);
    }
    this.phase = 'countdown';
    this.timer = COUNTDOWN;
    this.matchTime = 0;
    this.overtime = false;
    this.results = null;
    this.pickT = 3;
    this.envT = 14;
    this.crownT = 6;
    for (let k = 0; k < 4; k++) this.spawnPickup(k < 3 ? P_WEAPON : undefined);
    this.events.push(['m', this.biome, this.matchNo]);
  }

  buildMap() {
    const m = generateArena();
    this.obstacles = m.obstacles;
    this.zones = m.zones;
    this.spots = m.spots;
    this.crates = m.crates.map((c) => ({ id: this.nextId++, x: c.x, y: c.y, r: c.r, hp: 45, maxHp: 45, dead: false }));
    this.mapVersion++;
    this.mapDirty = true;
  }

  mapMsg() {
    return {
      t: 'map',
      v: this.mapVersion,
      biome: this.biome,
      obs: this.obstacles.map((o) => [o.kind, o.x, o.y, o.r, o.v]),
      zones: this.zones.map((z) => [z.kind, z.x, z.y, z.r, z.link]),
    };
  }

  ranking() {
    return [...this.players.values()].sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths);
  }

  // Draait elke rekenstap: zoekt de koploper zonder lijsten aan te maken of te sorteren.
  checkEnd() {
    let top = null;
    let second = -1;
    for (const p of this.players.values()) {
      const better = !top || p.score > top.score || (p.score === top.score && (p.kills > top.kills || (p.kills === top.kills && p.deaths < top.deaths)));
      if (better) {
        if (top && top.score > second) second = top.score;
        top = p;
      } else if (p.score > second) {
        second = p.score;
      }
    }
    if (!top) return;
    if (top.score >= this.rules.scoreLimit) {
      this.endMatch(top);
    } else if (this.rules.matchTime > 0 && this.matchTime >= this.rules.matchTime) {
      if (top.score > second) this.endMatch(top);
      else this.overtime = true;
    }
  }

  endMatch(winner) {
    this.phase = 'over';
    this.timer = OVER_TIME;
    this.hazards = [];
    this.bullets = [];
    winner.wins++;
    this.results = this.ranking().map((p) => [
      p.id, p.score, p.kills, p.deaths, round(p.crownTime), p.bestStreak, p.shots ? round((100 * p.hits) / p.shots) : 0,
    ]);
    // De volgende wereld staat nu al vast, zodat de client hem alvast kan schilderen tijdens het eindscherm.
    this.nextBiome = this.chooseBiome();
    this.events.push(['win', winner.id]);
  }

  /* ---------- hoofdlus ---------- */

  step(dt) {
    this.time += dt;
    if (this.phase === 'idle') return;
    this.tick++;

    if (this.phase === 'countdown') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.phase = 'play';
        this.events.push(['go']);
      }
    } else if (this.phase === 'play') {
      this.matchTime += dt;
      this.updateSpawner(dt);
      this.updateEnv(dt);
      this.updateCrown(dt);
      this.checkEnd();
    } else if (this.phase === 'over') {
      this.timer -= dt;
      if (this.timer <= 0) this.newMatch();
    }

    this.updatePlayers(dt);
    this.updateBullets(dt);
    this.updateHazards(dt);
    this.updatePeels(dt);
    this.updatePickups(dt);
    if (this.cratesBroken) {
      this.cratesBroken = false;
      this.crates = this.crates.filter((c) => !c.dead);
    }
  }

  /* ---------- weergave voor de clients ---------- */

  snapshot() {
    const r = Math.round;
    const snap = {
      t: 's',
      n: this.tick,
      ts: r(this.time * 1000),
      ph: this.phase,
      tm: r(Math.max(0, this.timer)),
      mt: this.rules.matchTime > 0 ? r(Math.max(0, this.rules.matchTime - this.matchTime)) : -1,
      lim: this.rules.scoreLimit,
      ot: this.overtime ? 1 : 0,
      bi: this.biome,
      nb: this.phase === 'over' ? this.nextBiome : -1,
      mv: this.mapVersion,
      mn: this.matchNo,
      p: [...this.players.values()].map((p) => [
        p.id, r(p.x), r(p.y), Math.round(p.ang * 100) / 100, r(p.hp), p.alive ? 1 : 0, p.inv > 0 ? 1 : 0,
        p.score, p.kills, p.deaths, p.weapon, p.ammo,
        // 12: vlaggen (1 rol, 2 ster, 4 turbo, 8 vertraagd, 16 uitglijden, 32 snelheid, 64 kroon)
        (p.dashT > 0 ? 1 : 0) | (p.star > 0 ? 2 : 0) | (p.rapid > 0 ? 4 : 0) | (p.slow > 0 ? 8 : 0) |
          (p.slipT > 0 ? 16 : 0) | (p.speedT > 0 ? 32 : 0) | (this.crown && this.crown.holder === p.id ? 64 : 0),
        r(100 * (1 - clamp(p.dashCd / DASH_CD, 0, 1))), r(100 * (1 - clamp(p.peelCd / PEEL_CD, 0, 1))),
        p.streak, r(p.shield), r(Math.max(0, p.respawnT) * 10), r(Math.max(0, p.star) * 10),
        r(Math.max(0, p.rapid) * 10), r(Math.max(0, p.speedT) * 10), p.wins,
      ]),
      b: this.bullets.map((b) => [b.id, r(b.x), r(b.y), Math.round(b.ang * 100) / 100, b.w, b.owner]),
      k: this.pickups.map((k) => [k.id, r(k.x), r(k.y), k.kind, k.w]),
      pl: this.peels.map((e) => [e.id, r(e.x), r(e.y), e.owner]),
      c: this.crates.filter((c) => !c.dead).map((c) => [c.id, r(c.x), r(c.y), c.r, Math.max(1, Math.ceil((c.hp / c.maxHp) * 100))]),
      hz: this.hazards.map((h) => [h.id, r(h.x), r(h.y), r(h.r), r((1 - h.t / h.max) * 100), h.fx]),
      cr: this.crown ? [r(this.crown.x), r(this.crown.y), this.crown.holder] : null,
      ev: this.events,
    };
    if (this.phase === 'over') snap.res = this.results;
    this.events = [];
    return snap;
  }
}

// De methodes uit de losse bestanden horen bij `Game`; zo blijven game.fire(...), game.botThink(...) enz. gewoon bestaan.
Object.assign(
  Game.prototype,
  require('./movement'),
  require('./combat'),
  require('./bots'),
  require('./pickups'),
  require('./hazards'),
  require('./crown'),
);

module.exports = { Game };
