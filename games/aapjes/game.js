'use strict';

/**
 * De kern van Aapjes-aanval: class Game met de toestand van één kamer (spelers, golven, kaart) en alles wat daar
 * de levensloop van bepaalt: spelers erbij en eraf, AI-maatjes bijhouden, regels toepassen, admin-commando's,
 * upgrades en klassen kiezen, XP, het stappen van de tijd (step), golven starten en afronden, en de berichten
 * naar de clients (meInfo, snapshot). De rest staat in aparte bestanden, per onderwerp:
 *   config.js (getallen en tabellen), rules.js (admin-regels, presets, botniveaus), stats.js, util.js, grid.js,
 *   field.js (kaart), players.js (spelers per tik), monkeys.js (aapjes), combat.js (kogels en schade),
 *   pickups.js (cadeautjes), bots.js (AI-maatjes), classes.js (klassenboom), bosses.js, world.js.
 */

const { W, H } = require('./world');
const { defaults, applyRules } = require('../../lib/rules');
const { TIERS, BY_ID, classMods, optionsFor, NEUTRAL } = require('./classes');
const {
  MAX_PLAYERS, MAX_ALIVE, START_TIME, OVER_TIME, COLORS, BOT_NAMES, UPGRADES, UPGRADE_IDS, NONE, T_BOSS, T_GOLD,
} = require('./config');
const { RULES, validSkill } = require('./rules');
const { computeStats, xpNeed } = require('./stats');
const { clamp, shuffle, dropDead } = require('./util');
const { MonkeyGrid, SolidGrid } = require('./grid');

class Game {
  constructor() {
    this.rules = defaults(RULES);
    this.players = new Map();
    this.list = []; // dezelfde spelers als in 'players', om zonder iterators te kunnen lopen
    this.nextId = 1;
    this.best = 0;
    this.time = 0;
    this.events = [];
    this.mapVersion = 0;
    this.mapDirty = false;
    this.rosterDirty = false;
    this.syncing = false;
    this.freeze = 0;
    this.grid = new MonkeyGrid();
    this.solids = new SolidGrid();
    this.aliveBuf = [];
    this.aliveTmp = [];
    this.scaleRules();
    this.resetState();
    this.phase = 'idle';
  }

  // Moeilijkheid: aapjes krijgen meer HP (×v) en slaan harder (×(1+(v-1)·0,7)).
  scaleRules() {
    const v = this.rules.difficulty;
    this.hpF = v;
    this.dmgF = 1 + (v - 1) * 0.7;
  }

  resetState() {
    this.wave = this.rules.startWave - 1;
    this.phase = 'break';
    this.timer = START_TIME;
    this.monkeys = [];
    this.bullets = [];
    this.ebullets = [];
    this.pickups = [];
    this.hazards = [];
    this.toSpawn = [];
    this.waveTotal = 0;
    this.spawnTimer = 0;
    this.tick = 0;
    this.freeze = 0;
    for (const p of this.list) this.resetPlayer(p);
    this.buildMap(this.wave + 1);
  }

  // Upgrades plus (als klassen aan staan) de gekozen klas.
  statsFor(p) {
    return computeStats(p.ups, this.rules.classes ? classMods(p.cls) : NEUTRAL);
  }

  // Nieuwe stats nemen, met behoud van het aandeel HP (en extra HP direct erbij als je maximum stijgt).
  restat(p) {
    const old = p.st.maxHp;
    p.st = this.statsFor(p);
    const max = p.st.maxHp;
    p.hp = max > old ? Math.min(max, p.hp + (max - old)) : Math.min(max, p.hp);
    p.dirty = true;
  }

  resetPlayer(p) {
    p.level = this.rules.startLevel;
    p.xp = 0;
    p.pending = p.level - 1;
    p.ups = {};
    p.cls = null;
    p.clsTier = 0;
    p.classOpts = null;
    p.kills = 0;
    p.damage = 0;
    p.choices = null;
    p.st = this.statsFor(p);
    p.hp = p.st.maxHp;
    p.alive = true;
    p.inv = 0;
    p.cd = 0;
    p.dashCd = 0;
    p.dashT = 0;
    p.ddx = 0;
    p.ddy = 0;
    p.star = 0;
    p.rapid = 0;
    p.slow = 0;
    p.rev = 0;
    p.auraArmor = 1;
    p.auraBuff = 0;
    p.x = W / 2 + (p.slot - 1.5) * 80;
    p.y = H / 2;
    p.dirty = true;
    p.ai = null;
    if (p.pending > 0) this.rollChoices(p);
    this.refreshClass(p);
  }

  humanCount() {
    let n = 0;
    for (const p of this.list) if (!p.bot) n++;
    return n;
  }

  botCount() {
    let n = 0;
    for (const p of this.list) if (p.bot) n++;
    return n;
  }

  maxPlayers() {
    return this.rules.maxPlayers;
  }

  lastBot() {
    for (let i = this.list.length - 1; i >= 0; i--) if (this.list[i].bot) return this.list[i];
    return null;
  }

  addPlayer(name, opts = {}) {
    const bot = !!opts.bot;
    if (bot && this.humanCount() === 0) return null;
    if (this.players.size >= this.maxPlayers()) {
      if (bot) return null;
      const victim = this.lastBot();
      if (!victim) return null;
      this.syncing = true;
      this.removePlayer(victim.id);
      this.syncing = false;
    }
    const used = new Set();
    for (const q of this.list) used.add(q.slot);
    let slot = 0;
    while (used.has(slot)) slot++;
    const p = {
      id: this.nextId++,
      name,
      slot,
      bot,
      color: COLORS[slot],
      input: { dx: 0, dy: 0, fire: false, ang: 0, dash: false },
      ang: 0,
      skill: bot ? (validSkill(opts.skill) ? opts.skill : this.rules.botSkill) : 0,
      ai: null,
    };
    const others = this.list.slice();
    this.players.set(p.id, p);
    this.list.push(p);
    this.rosterDirty = true;
    if (this.phase === 'idle') {
      this.resetState();
    } else {
      this.resetPlayer(p);
      if (this.wave > 0 && others.length) {
        const avg = Math.round(others.reduce((s, o) => s + o.level, 0) / others.length);
        p.level = Math.max(this.rules.startLevel, avg);
        p.pending = p.level - 1;
        this.rollChoices(p);
        this.refreshClass(p);
      }
    }
    this.syncBots();
    return p;
  }

  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    this.players.delete(id);
    this.list.splice(this.list.indexOf(p), 1);
    this.rosterDirty = true;
    if (this.humanCount() === 0) {
      this.players.clear();
      this.list.length = 0;
      this.phase = 'idle';
      this.monkeys = [];
      this.bullets = [];
      this.ebullets = [];
      this.pickups = [];
      this.hazards = [];
      this.events = [];
    } else {
      this.syncBots();
    }
  }

  // De AI-maatjes vullen het team aan tot 'bots', maar mensen gaan voor en het totaal blijft binnen maxPlayers.
  syncBots() {
    if (this.syncing) return;
    const humans = this.humanCount();
    if (humans === 0) return;
    this.syncing = true;
    const want = clamp(Math.min(this.rules.bots, this.maxPlayers() - humans), 0, MAX_PLAYERS);
    let have = this.botCount();
    while (have < want) {
      const taken = new Set();
      for (const q of this.list) taken.add(q.name);
      const name = BOT_NAMES.find((n) => !taken.has(n)) || `Bot${have + 1}`;
      if (!this.addPlayer(name, { bot: true })) break;
      have++;
    }
    while (have > want) {
      this.removePlayer(this.lastBot().id);
      have--;
    }
    this.syncing = false;
  }

  // Past regels van de admin toe en geeft de veranderde sleutels terug.
  setRules(patch) {
    const r = this.rules;
    const before = { ...r };
    const asked = applyRules(RULES, r, patch);
    const humans = this.humanCount();
    r.maxPlayers = Math.max(r.maxPlayers, humans);
    if (asked.includes('bots') || asked.includes('maxPlayers')) r.bots = Math.min(r.bots, r.maxPlayers - Math.max(1, humans));
    const changed = RULES.filter((rule) => r[rule.key] !== before[rule.key]).map((rule) => rule.key);
    if (!changed.length) return changed;
    if (changed.includes('difficulty')) this.scaleRules();
    if (changed.includes('classes')) {
      for (const p of this.list) {
        this.restat(p);
        this.refreshClass(p);
      }
    }
    if (changed.includes('botSkill')) for (const p of this.list) if (p.bot) p.skill = r.botSkill;
    this.rosterDirty = true;
    this.syncBots();
    return changed;
  }

  // Een extra AI-maatje erbij (admin).
  addBot(skill) {
    if (this.players.size >= this.maxPlayers() || this.humanCount() === 0) return null;
    this.rules.bots = this.botCount() + 1;
    const before = new Set(this.players.keys());
    this.syncBots();
    for (const p of this.list) {
      if (before.has(p.id)) continue;
      if (validSkill(skill)) p.skill = skill;
      return p;
    }
    return null;
  }

  // Een bot weghalen (admin): het aantal bots gaat mee omlaag, anders komt hij meteen terug.
  dismissBot(id) {
    const p = this.players.get(id);
    if (!p || !p.bot) return false;
    this.rules.bots = Math.max(0, this.botCount() - 1);
    this.removePlayer(id);
    return true;
  }

  setBotSkill(id, skill) {
    const p = this.players.get(id);
    if (p && p.bot && validSkill(skill)) {
      p.skill = skill;
      this.rosterDirty = true;
    }
  }

  // Admin-acties: 'restart' begint een nieuwe run met de huidige regels, 'skip' rondt de golf meteen af,
  // 'heal' geneest iedereen en haalt gevallen spelers terug.
  command(name) {
    if (this.phase === 'idle') return false;
    if (name === 'restart') {
      this.resetState();
      return true;
    }
    if (name === 'skip' && this.phase === 'wave') {
      for (const m of this.monkeys) m.dead = true;
      this.monkeys.length = 0;
      this.toSpawn.length = 0;
      this.endWave();
      return true;
    }
    if (name === 'heal' && (this.phase === 'wave' || this.phase === 'break')) {
      for (const p of this.list) {
        if (!p.alive) {
          p.alive = true;
          p.rev = 0;
          p.inv = 2;
          this.events.push(['r', p.id, Math.round(p.x), Math.round(p.y)]);
        }
        p.hp = p.st.maxHp;
      }
      return true;
    }
    return false;
  }

  roster() {
    const out = [];
    for (const p of this.list) out.push({ id: p.id, name: p.name, color: p.color, slot: p.slot, bot: p.bot, skill: p.bot ? p.skill : undefined });
    return out;
  }

  setInput(p, msg) {
    const num = (v, lo, hi) => (Number.isFinite(v) ? clamp(v, lo, hi) : 0);
    p.input.dx = num(msg.dx, -1, 1);
    p.input.dy = num(msg.dy, -1, 1);
    p.input.ang = num(msg.ang, -10, 10);
    p.input.fire = !!msg.f;
    if (msg.d) p.input.dash = true;
  }

  rollChoices(p) {
    const open = UPGRADES.filter((u) => (p.ups[u.id] || 0) < u.max).map((u) => u.id);
    if (open.length === 0) {
      p.pending = 0;
      p.choices = null;
    } else {
      p.choices = shuffle(open).slice(0, 3);
    }
    p.dirty = true;
  }

  chooseUpgrade(p, id) {
    if (!p.choices || p.pending <= 0 || !UPGRADE_IDS.has(id) || !p.choices.includes(id)) return;
    p.ups[id] = (p.ups[id] || 0) + 1;
    const hpBefore = p.st.maxHp;
    p.st = this.statsFor(p);
    if (id === 'hp' && p.alive) p.hp = Math.min(p.st.maxHp, p.hp + (p.st.maxHp - hpBefore));
    p.pending--;
    p.choices = null;
    if (p.pending > 0) this.rollChoices(p);
    p.dirty = true;
  }

  // Wat mag deze speler nu als klas kiezen? Dat staat in p.classOpts (leeg = niets).
  refreshClass(p) {
    const opts = this.rules.classes ? optionsFor(p.cls, p.clsTier, p.level) : [];
    const same = (p.classOpts || NONE).join() === opts.join();
    p.classOpts = opts.length ? opts : null;
    if (!same) p.dirty = true;
  }

  // Een klas kiezen (level 5, 12 en 20). Zolang er een klas te kiezen valt, wachten de upgrade-kaarten.
  chooseClass(p, id) {
    if (!p.classOpts || !p.classOpts.includes(id)) return false;
    p.cls = id;
    p.clsTier++;
    this.restat(p);
    this.refreshClass(p);
    this.events.push(['cl', p.id, Math.round(p.x), Math.round(p.y), BY_ID.get(id).n]);
    return true;
  }

  giveXp(killer, amount) {
    amount *= this.rules.xpMul;
    for (const p of this.list) {
      if (!p.alive) continue;
      p.xp += p === killer ? amount : amount * 0.5;
      let leveled = false;
      while (p.xp >= xpNeed(p.level)) {
        p.xp -= xpNeed(p.level);
        p.level++;
        p.pending++;
        p.dirty = true;
        leveled = true;
        this.events.push(['l', p.id, Math.round(p.x), Math.round(p.y)]);
      }
      if (p.pending > 0 && !p.choices) this.rollChoices(p);
      if (leveled) this.refreshClass(p);
    }
  }

  // Let op: dit is een hergebruikte lijst; direct gebruiken en niet bewaren.
  alivePlayers() {
    return this.fillAlive(this.aliveTmp);
  }

  fillAlive(out) {
    out.length = 0;
    for (const p of this.list) if (p.alive) out.push(p);
    return out;
  }

  aliveCount() {
    let n = 0;
    for (const p of this.list) if (p.alive) n++;
    return n;
  }

  step(dt) {
    this.time += dt;
    if (this.phase === 'idle') return;
    this.tick++;

    if (this.phase === 'break') {
      this.timer -= dt;
      if (this.timer <= 0) this.startWave();
    } else if (this.phase === 'wave') {
      this.spawnTimer -= dt;
      while (this.spawnTimer <= 0 && this.toSpawn.length && this.monkeys.length < MAX_ALIVE) {
        this.spawnMonkey(this.toSpawn.shift());
        this.spawnTimer += this.spawnInterval;
      }
      if (this.spawnTimer < 0) this.spawnTimer = 0;
    } else if (this.phase === 'over') {
      this.timer -= dt;
      if (this.timer <= 0) this.resetState();
    }

    this.updatePlayers(dt);
    if (this.freeze > 0) this.freeze = Math.max(0, this.freeze - dt);
    if (this.phase === 'wave') {
      this.updateMonkeys(dt);
      this.updateBullets(dt);
      this.updateEnemyBullets(dt);
      this.updateHazards(dt);
      dropDead(this.monkeys);
      dropDead(this.crates);
      if (this.aliveCount() === 0) {
        this.phase = 'over';
        this.timer = OVER_TIME;
        this.hazards = [];
        this.best = Math.max(this.best, this.wave);
      } else if (!this.toSpawn.length && !this.monkeys.length) {
        this.endWave();
      }
    }
    this.updatePickups(dt);
  }

  startWave() {
    this.wave++;
    this.best = Math.max(this.best, this.wave);
    this.phase = 'wave';
    const w = this.wave;
    const pc = this.players.size;
    const scale = (0.65 + 0.35 * pc) * this.rules.swarm;
    const count = Math.max(1, Math.round((6 + 3.6 * (w - 1)) * scale));
    const list = [];
    for (let i = 0; i < count; i++) list.push(this.pickType(w));
    const boss = w % 5 === 0;
    if (boss) list.splice(Math.floor(list.length * 0.3), 0, T_BOSS);
    if (w >= 2 && Math.random() < 0.2) list.splice(Math.floor(Math.random() * list.length), 0, T_GOLD);
    this.toSpawn = list;
    this.waveTotal = list.length;
    this.spawnInterval = Math.max(0.1, 0.8 - 0.03 * w) / scale;
    this.spawnTimer = 0.5;
    this.events.push(['w', w, this.biome, boss ? 1 : 0]);
  }

  endWave() {
    this.phase = 'break';
    this.timer = this.rules.breakTime;
    this.ebullets = [];
    this.bullets = [];
    this.hazards = [];
    this.freeze = 0;
    for (const p of this.list) {
      if (!p.alive) {
        p.alive = true;
        p.hp = Math.round(p.st.maxHp * 0.6);
        p.inv = 2;
        p.rev = 0;
        p.x = W / 2 + (p.slot - 1.5) * 80;
        p.y = H / 2;
      } else {
        p.hp = Math.min(p.st.maxHp, p.hp + p.st.maxHp * 0.5);
      }
    }
    this.buildMap(this.wave + 1);
    this.events.push(['c', this.wave, this.biome]);
  }

  meInfo(p) {
    const st = p.st;
    const tier = this.rules.classes ? p.clsTier : 3;
    return {
      t: 'me',
      ups: p.ups,
      pending: p.pending,
      choices: p.choices || [],
      cls: this.rules.classes && p.cls ? p.cls : '',
      clsOpts: p.classOpts || [],
      nextClass: tier < TIERS.length ? TIERS[tier] : 0,
      speed: st.speed,
      dashCd: st.dashCd,
      stats: {
        damage: Math.round(st.damage * 10) / 10,
        fireRate: Math.round(st.fireRate * 10) / 10,
        bullets: st.bullets * st.ring,
        speed: Math.round(st.speed),
        maxHp: st.maxHp,
      },
    };
  }

  snapshot() {
    const r = Math.round;
    const snap = {
      t: 's',
      n: this.tick,
      ts: r(this.time * 1000),
      ph: this.phase,
      w: this.wave,
      tm: r(Math.max(0, this.timer)),
      left: this.toSpawn.length + this.monkeys.length,
      best: this.best,
      bi: this.biome,
      mv: this.mapVersion,
      fz: Math.round(this.freeze * 10) / 10,
      p: this.list.map((p) => [
        p.id, r(p.x), r(p.y), Math.round(p.ang * 100) / 100, r(p.hp), p.st.maxHp,
        p.alive ? 1 : 0, p.inv > 0 ? 1 : 0, p.level, r(p.xp), xpNeed(p.level), p.pending, p.kills, r(p.damage),
        // 14: vlaggen (1 rol, 2 ster, 4 turbo, 8 vertraagd), 15: rol klaar in %, 16: redden in %, 17/18: resterende ster/turbo in 0,1s
        (p.dashT > 0 ? 1 : 0) | (p.star > 0 ? 2 : 0) | (p.rapid > 0 ? 4 : 0) | (p.slow > 0 ? 8 : 0),
        r(100 * (1 - clamp(p.dashCd / p.st.dashCd, 0, 1))),
        r(p.rev * 100),
        r(Math.max(0, p.star) * 10),
        r(Math.max(0, p.rapid) * 10),
        // 19: klas (0 = geen; zie classes.js)
        this.rules.classes && p.cls ? BY_ID.get(p.cls).n : 0,
      ]),
      // 6: vlaggen (1 brandend, 2 bevroren/vertraagd, 4 lont brandt), 7: soort baas
      m: this.monkeys.map((m) => [
        m.id, m.type, r(m.x), r(m.y), Math.max(1, Math.ceil((m.hp / m.maxHp) * 100)), m.state,
        (m.burnT > 0 ? 1 : 0) | (m.slowT > 0 || this.freeze > 0 ? 2 : 0) | (m.fuse > 0 ? 4 : 0),
        m.boss,
      ]),
      // 6: uiterlijk van de kogel (zie BULLET in classes.js)
      b: this.bullets.map((b) => [b.id, r(b.x), r(b.y), Math.round(b.ang * 100) / 100, b.crit ? 1 : 0, b.owner, b.sty]),
      e: this.ebullets.map((b) => [b.id, r(b.x), r(b.y), b.kind, b.r]),
      k: this.pickups.map((k) => [k.id, r(k.x), r(k.y), k.kind]),
      c: this.crates.filter((c) => !c.dead).map((c) => [c.id, r(c.x), r(c.y), c.r, Math.max(1, Math.ceil((c.hp / c.maxHp) * 100))]),
      hz: this.hazards.map((h) => [h.id, r(h.x), r(h.y), r(h.r), r((1 - h.t / h.max) * 100), h.fx]),
      ev: this.events,
    };
    this.events = [];
    return snap;
  }
}

// De rest van de methodes staat per onderwerp in eigen bestanden; zo blijven game.botThink(), game.fire() enz. gewoon bestaan.
Object.assign(
  Game.prototype,
  require('./field'),
  require('./players'),
  require('./monkeys'),
  require('./combat'),
  require('./pickups'),
  require('./bots'),
);

module.exports = { Game };
