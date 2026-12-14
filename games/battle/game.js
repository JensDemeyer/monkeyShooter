'use strict';

const { W, H, PLAYER_R, BIOME_COUNT, SPAWNS, generateArena } = require('./maps');
const { defaults, applyRules } = require('../../lib/rules');

const MAX_PLAYERS = 4;
const COUNTDOWN = 4;
const OVER_TIME = 14;
const SPAWN_PROTECTION = 2;
const MAX_HP = 100;
const BASE_SPEED = 235;
const DASH_TIME = 0.2;
const DASH_SPEED = 760;
const DASH_CD = 2.2;
const PEEL_CD = 5;
const MAX_PEELS = 3;
const MUD_SLOW = 0.55;
const BOOST_MUL = 1.6;
const CROWN_TICK = 4;
const COLORS = ['#ff5a5a', '#4da6ff', '#5ee07f', '#ffd43b'];
const AVATARS = ['🐵', '🦊', '🐼', '🐸'];
const BOT_NAMES = ['Bobbie', 'Kiki', 'Mo', 'Zazu', 'Pip', 'Nala'];

// ammo 0 = onbeperkt. kb = terugslag (duw) bij een treffer.
const WEAPONS = [
  { id: 'banana', name: 'Banaanblaster', icon: '🍌', dmg: 12, rate: 4.2, speed: 780, life: 0.8, count: 1, spread: 0.02, r: 6, ammo: 0, kb: 60 },
  { id: 'coco', name: 'Kokosnoot-hagel', icon: '🥥', dmg: 8, rate: 1.4, speed: 720, life: 0.5, count: 7, spread: 0.55, r: 5, ammo: 16, kb: 70 },
  { id: 'rocket', name: 'Bananenraket', icon: '🚀', dmg: 34, rate: 0.95, speed: 520, life: 1.5, count: 1, spread: 0, r: 9, splash: 115, ammo: 8, kb: 460 },
  { id: 'rail', name: 'Bliksemstraal', icon: '⚡', dmg: 46, rate: 0.75, speed: 1900, life: 0.55, count: 1, spread: 0, r: 5, pierce: 9, ammo: 7, kb: 120 },
  { id: 'bounce', name: 'Stuiterbal', icon: '🏀', dmg: 17, rate: 2.5, speed: 640, life: 2.4, count: 1, spread: 0.04, r: 8, bounce: 4, ammo: 20, kb: 80 },
  { id: 'slime', name: 'Slijmkanon', icon: '🟢', dmg: 9, rate: 3.2, speed: 560, life: 0.9, count: 1, spread: 0.07, r: 9, slow: 1.8, ammo: 22, kb: 40 },
];

const P_HEART = 0;
const P_STAR = 1;
const P_RAPID = 2;
const P_SHIELD = 3;
const P_SPEED = 4;
const P_WEAPON = 5;
const PICKUP_WEIGHTS = [22, 6, 10, 12, 10, 40];

const BOT_SKILLS = [
  { name: 'makkelijk', err: 0.2, react: 0.55, dodge: 0, peel: 0.04, lead: 0.55, speed: 0.82 },
  { name: 'normaal', err: 0.09, react: 0.3, dodge: 0.05, peel: 0.1, lead: 0.95, speed: 0.93 },
  { name: 'pittig', err: 0.035, react: 0.12, dodge: 0.16, peel: 0.22, lead: 1, speed: 1 },
];

const BIOME_OPTIONS = [
  { v: -1, label: '🎲 Willekeurig' },
  { v: 0, label: '🌴 Jungle' },
  { v: 1, label: '🏖️ Strand' },
  { v: 2, label: '🍭 Snoepland' },
  { v: 3, label: '🌋 Vulkaan' },
  { v: 4, label: '❄️ IJswereld' },
  { v: 5, label: '🚀 Ruimte' },
];

// Wat de admin kan aanpassen (de UI en de validatie komen allebei uit dit schema).
const RULES = [
  { key: 'scoreLimit', group: 'Wedstrijd', label: 'Puntenlimiet', icon: '🏁', type: 'range', min: 5, max: 50, step: 5, default: 15, hint: 'Wie het eerst zoveel punten haalt wint' },
  { key: 'matchTime', group: 'Wedstrijd', label: 'Tijdslimiet', icon: '⏱️', type: 'range', min: 0, max: 600, step: 30, default: 240, unit: 's', zero: '∞', hint: 'Daarna wint wie voorstaat' },
  { key: 'respawn', group: 'Wedstrijd', label: 'Terugkomtijd', icon: '💤', type: 'range', min: 1, max: 10, step: 1, default: 3, unit: 's' },
  { key: 'biome', group: 'Wedstrijd', label: 'Wereld', icon: '🗺️', type: 'select', options: BIOME_OPTIONS, default: -1, hint: 'Geldt vanaf de volgende ronde' },
  { key: 'dmgMul', group: 'Gevecht', label: 'Schade', icon: '💥', type: 'select', options: [{ v: 0.5, label: '½×' }, { v: 1, label: '1×' }, { v: 1.5, label: '1,5×' }, { v: 2, label: '2×' }], default: 1 },
  { key: 'speedMul', group: 'Gevecht', label: 'Looptempo', icon: '👟', type: 'select', options: [{ v: 0.8, label: 'Rustig' }, { v: 1, label: 'Normaal' }, { v: 1.25, label: 'Snel' }, { v: 1.5, label: 'Razend' }], default: 1 },
  { key: 'weapons', group: 'Gevecht', label: 'Wapens op de grond', icon: '🔫', type: 'multi', options: WEAPONS.slice(1).map((w) => ({ v: w.id, label: w.name, icon: w.icon })), hint: 'De banaanblaster heb je altijd' },
  { key: 'pickups', group: 'Arena', label: 'Power-ups', icon: '🎁', type: 'select', options: [{ v: 0.5, label: 'Weinig' }, { v: 1, label: 'Normaal' }, { v: 2, label: 'Veel' }], default: 1 },
  { key: 'events', group: 'Arena', label: 'Natuurrampen', icon: '🌋', type: 'toggle', default: true, hint: 'Mijnen, meteoren, sneeuwstormen…' },
  { key: 'crown', group: 'Arena', label: 'Gouden Kroon', icon: '👑', type: 'toggle', default: true },
  { key: 'maxPlayers', group: 'Spelers & bots', label: 'Maximaal aantal spelers', icon: '👥', type: 'range', min: 2, max: MAX_PLAYERS, step: 1, default: MAX_PLAYERS },
  { key: 'fill', group: 'Spelers & bots', label: 'Deelnemers (bots vullen aan)', icon: '🤖', type: 'range', min: 1, max: MAX_PLAYERS, step: 1, default: 3 },
  { key: 'skill', group: 'Spelers & bots', label: 'Niveau van alle bots', icon: '🎯', type: 'select', options: BOT_SKILLS.map((s, i) => ({ v: i, label: ['😊 ', '😎 ', '🔥 '][i] + s.name })), default: 1 },
];

// Vaste instellingen om met één klik te kiezen (bots en aantal spelers blijven zoals ze zijn).
const BASE_PRESET = { scoreLimit: 15, matchTime: 240, respawn: 3, biome: -1, dmgMul: 1, speedMul: 1, pickups: 1, events: true, crown: true, weapons: WEAPONS.slice(1).map((w) => w.id) };
const PRESETS = [
  { id: 'standaard', name: 'Standaard', icon: '🍌', desc: 'Het gewone potje', rules: { ...BASE_PRESET } },
  { id: 'snel', name: 'Snel potje', icon: '⚡', desc: 'Tot 5 punten, meteen terug', rules: { ...BASE_PRESET, scoreLimit: 5, matchTime: 120, respawn: 1, speedMul: 1.25, pickups: 2 } },
  { id: 'chaos', name: 'Chaos', icon: '🌪️', desc: 'Harde klappen en veel wapens', rules: { ...BASE_PRESET, scoreLimit: 25, matchTime: 300, respawn: 2, dmgMul: 1.5, speedMul: 1.25, pickups: 2 } },
  { id: 'duel', name: 'Zuiver duel', icon: '🥊', desc: 'Alleen de blaster, geen rampen', rules: { ...BASE_PRESET, pickups: 0.5, events: false, crown: false, weapons: [] } },
];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rand = (a, b) => a + Math.random() * (b - a);
const int = (n) => Math.floor(Math.random() * n);
const round = Math.round;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function segDist2(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const len2 = abx * abx + aby * aby;
  const t = len2 > 0 ? clamp(((px - ax) * abx + (py - ay) * aby) / len2, 0, 1) : 0;
  const dx = ax + abx * t - px;
  const dy = ay + aby * t - py;
  return dx * dx + dy * dy;
}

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

  /* ---------- botsing en zones ---------- */

  pushFrom(o, r, ob) {
    const dx = o.x - ob.x;
    const dy = o.y - ob.y;
    const min = r + ob.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return false;
    const d = Math.sqrt(d2) || 0.01;
    o.x = ob.x + (dx / d) * min;
    o.y = ob.y + (dy / d) * min;
    return true;
  }

  pushOut(o, r) {
    let hit = false;
    for (const ob of this.obstacles) if (this.pushFrom(o, r, ob)) hit = true;
    for (const c of this.crates) if (!c.dead && this.pushFrom(o, r, c)) hit = true;
    return hit;
  }

  segObstacle(ax, ay, bx, by, pad) {
    for (const ob of this.obstacles) {
      const rr = ob.r + pad;
      if (segDist2(ob.x, ob.y, ax, ay, bx, by) < rr * rr) return ob;
    }
    for (const c of this.crates) {
      const rr = c.r + pad;
      if (!c.dead && segDist2(c.x, c.y, ax, ay, bx, by) < rr * rr) return c;
    }
    return null;
  }

  // bit 1 modder, 2 genezend, 4 boost
  zoneFlags(x, y) {
    let f = 0;
    for (const z of this.zones) {
      if (z.kind === 3) continue;
      const dx = x - z.x;
      const dy = y - z.y;
      if (dx * dx + dy * dy < z.r * z.r) f |= z.kind === 0 ? 1 : z.kind === 1 ? 2 : 4;
    }
    return f;
  }

  /* ---------- spelers ---------- */

  pickSpawn(p) {
    let best = SPAWNS[0];
    let bestScore = -1;
    for (const s of SPAWNS) {
      let near = Infinity;
      for (const q of this.players.values()) {
        if (q === p || !q.alive) continue;
        near = Math.min(near, Math.hypot(q.x - s[0], q.y - s[1]));
      }
      const score = Math.min(near, 1500) + Math.random() * 250;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  spawnPlayer(p) {
    const s = this.pickSpawn(p);
    this.resetCombat(p);
    p.x = s[0];
    p.y = s[1];
    p.inv = SPAWN_PROTECTION;
    p.ang = Math.atan2(H / 2 - s[1], W / 2 - s[0]);
    this.events.push(['rs', p.id, round(p.x), round(p.y)]);
  }

  updatePlayers(dt) {
    const crownHolder = this.crown ? this.crown.holder : 0;
    for (const p of this.players.values()) {
      if (p.bot) this.botThink(p, dt);
      if (p.inv > 0) p.inv -= dt;
      if (p.star > 0) p.star -= dt;
      if (p.rapid > 0) p.rapid -= dt;
      if (p.speedT > 0) p.speedT -= dt;
      if (p.slow > 0) p.slow -= dt;
      if (p.slipT > 0) p.slipT -= dt;
      if (p.dashCd > 0) p.dashCd -= dt;
      if (p.peelCd > 0) p.peelCd -= dt;
      if (p.portalCd > 0) p.portalCd -= dt;

      if (!p.alive) {
        p.input.dash = false;
        p.input.peel = false;
        if (p.respawnT > 0) {
          p.respawnT -= dt;
          if (p.respawnT <= 0) this.spawnPlayer(p);
        }
        continue;
      }

      let { dx, dy } = p.input;
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }
      if (len > 0.1) {
        const l2 = Math.hypot(dx, dy) || 1;
        p.lastDx = dx / l2;
        p.lastDy = dy / l2;
      }

      if (p.input.dash) {
        p.input.dash = false;
        if (p.dashCd <= 0 && p.dashT <= 0) {
          p.ddx = len > 0.1 ? p.lastDx : Math.cos(p.input.ang);
          p.ddy = len > 0.1 ? p.lastDy : Math.sin(p.input.ang);
          p.dashT = DASH_TIME;
          p.dashCd = DASH_CD;
          p.slipT = 0;
          p.inv = Math.max(p.inv, DASH_TIME + 0.06);
          this.events.push(['ds', p.id, round(p.x), round(p.y)]);
        }
      }
      if (p.input.peel) {
        p.input.peel = false;
        this.placePeel(p);
      }

      const zf = this.zoneFlags(p.x, p.y);
      const sp = BASE_SPEED * this.rules.speedMul * (p.speedMul || 1) * (zf & 1 ? MUD_SLOW : 1) * (zf & 4 ? BOOST_MUL : 1) *
        (p.slow > 0 ? 0.6 : 1) * (p.speedT > 0 ? 1.35 : 1) * (crownHolder === p.id ? 0.9 : 1);
      let mx;
      let my;
      if (p.dashT > 0) {
        p.dashT -= dt;
        mx = p.ddx * DASH_SPEED;
        my = p.ddy * DASH_SPEED;
      } else if (p.slipT > 0) {
        mx = p.slipDx * BASE_SPEED * 1.25;
        my = p.slipDy * BASE_SPEED * 1.25;
      } else {
        mx = dx * sp;
        my = dy * sp;
      }
      const decay = Math.exp(-dt * 6);
      p.kx *= decay;
      p.ky *= decay;
      mx += p.kx;
      my += p.ky;
      p.mvx = mx;
      p.mvy = my;
      p.x = clamp(p.x + mx * dt, PLAYER_R, W - PLAYER_R);
      p.y = clamp(p.y + my * dt, PLAYER_R, H - PLAYER_R);
      if (this.pushOut(p, PLAYER_R)) {
        p.x = clamp(p.x, PLAYER_R, W - PLAYER_R);
        p.y = clamp(p.y, PLAYER_R, H - PLAYER_R);
      }
      p.ang = p.input.ang;

      if (zf & 2 && p.hp < MAX_HP) p.hp = Math.min(MAX_HP, p.hp + 10 * dt);
      if (p.portalCd <= 0) {
        for (const z of this.zones) {
          if (z.kind !== 3) continue;
          if ((p.x - z.x) ** 2 + (p.y - z.y) ** 2 < (z.r * 0.6) ** 2) {
            const to = this.zones[z.link];
            this.events.push(['tp', p.id, round(p.x), round(p.y), to.x, to.y]);
            p.x = to.x;
            p.y = to.y;
            p.portalCd = 1.4;
            p.kx = 0;
            p.ky = 0;
            break;
          }
        }
      }

      p.cd = Math.max(p.cd - dt, -dt);
      if (p.input.fire && this.phase === 'play' && p.cd <= 0) {
        p.cd += 1 / (WEAPONS[p.weapon].rate * (p.rapid > 0 ? 1.7 : 1));
        this.fire(p);
      }
    }

    // spelers duwen elkaar zachtjes weg
    const alive = this.aliveList;
    alive.length = 0;
    for (const p of this.players.values()) if (p.alive) alive.push(p);
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d2 = dx * dx + dy * dy;
        const min = PLAYER_R * 1.9;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 0.01;
        const push = (min - d) / 2 / d;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      }
    }
  }

  placePeel(p) {
    if (p.peelCd > 0 || !p.alive) return;
    const mine = this.peels.filter((e) => e.owner === p.id);
    if (mine.length >= MAX_PEELS) this.peels = this.peels.filter((e) => e !== mine[0]);
    const e = { id: this.nextId++, x: p.x - p.lastDx * 30, y: p.y - p.lastDy * 30, owner: p.id, life: 30, arm: 0.6 };
    this.pushOut(e, 12);
    this.peels.push(e);
    p.peelCd = PEEL_CD;
    this.events.push(['pp', round(e.x), round(e.y)]);
  }

  updatePeels(dt) {
    for (const e of this.peels) {
      e.life -= dt;
      e.arm -= dt;
      if (e.arm > 0) continue;
      for (const q of this.players.values()) {
        if (!q.alive || q.id === e.owner || q.inv > 0 || q.star > 0 || q.dashT > 0) continue;
        if ((q.x - e.x) ** 2 + (q.y - e.y) ** 2 < (PLAYER_R + 10) ** 2) {
          e.life = 0;
          q.slipT = 1.1;
          const l = Math.hypot(q.mvx, q.mvy);
          q.slipDx = l > 20 ? q.mvx / l : q.lastDx;
          q.slipDy = l > 20 ? q.mvy / l : q.lastDy;
          this.events.push(['sl', q.id, round(q.x), round(q.y)]);
          this.hurt(q, 6, e.owner, 0);
          break;
        }
      }
    }
    this.peels = this.peels.filter((e) => e.life > 0);
  }

  /* ---------- schieten ---------- */

  fire(p) {
    const w = WEAPONS[p.weapon];
    for (let i = 0; i < w.count; i++) {
      const off = w.count > 1 ? (i / (w.count - 1) - 0.5) * w.spread + rand(-0.03, 0.03) : rand(-0.5, 0.5) * w.spread;
      const a = p.ang + off;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const sx = p.x + cos * (PLAYER_R + 6);
      const sy = p.y + sin * (PLAYER_R + 6);
      this.bullets.push({
        id: this.nextId++, x: sx, y: sy, px: sx, py: sy, vx: cos * w.speed, vy: sin * w.speed, ang: a,
        dmg: w.dmg, r: w.r, life: w.life, pierce: w.pierce || 0, splash: w.splash || 0, bounce: w.bounce || 0,
        slow: w.slow || 0, kb: w.kb || 0, w: p.weapon, owner: p.id, hit: null, dead: false,
      });
    }
    p.shots++;
    this.events.push(['f', p.id, p.weapon, round(p.x), round(p.y)]);
    if (w.ammo > 0 && --p.ammo <= 0) {
      p.weapon = 0;
      this.events.push(['wo', p.id]);
    }
  }

  hurt(p, dmg, by, weapon) {
    if (!p.alive || p.inv > 0 || p.star > 0) return false;
    dmg *= this.rules.dmgMul;
    if (p.shield > 0) {
      const a = Math.min(p.shield, dmg);
      p.shield -= a;
      dmg -= a;
      if (dmg <= 0) {
        this.events.push(['sh', p.id, round(p.x), round(p.y)]);
        return true;
      }
    }
    p.hp -= dmg;
    if (by && by !== p.id) {
      p.lastBy = by;
      p.lastT = this.time;
    }
    this.events.push(['p', p.id, round(p.x), round(p.y), round(dmg), by || 0]);
    if (p.hp <= 0) this.kill(p, by, weapon);
    return true;
  }

  kill(p, by, weapon) {
    let killer = by && by !== p.id ? this.players.get(by) : null;
    if (!killer && p.lastBy && this.time - p.lastT < 5) killer = this.players.get(p.lastBy) || null;
    p.alive = false;
    p.hp = 0;
    p.deaths++;
    p.streak = 0;
    p.respawnT = this.rules.respawn;
    p.star = 0;
    p.rapid = 0;
    p.speedT = 0;
    p.shield = 0;
    p.dashT = 0;
    p.slipT = 0;
    this.events.push(['kl', killer ? killer.id : 0, p.id, weapon || 0, round(p.x), round(p.y)]);
    if (this.crown && this.crown.holder === p.id) this.dropCrown(p.x, p.y);
    if (p.weapon !== 0) this.spawnPickup(P_WEAPON, p.weapon, p.x, p.y, 20);
    if (Math.random() < 0.3) this.spawnPickup(P_HEART, 0, p.x + 24, p.y, 15);
    p.weapon = 0;
    p.ammo = 0;
    if (!killer) return;
    killer.kills++;
    killer.score++;
    killer.streak++;
    killer.bestStreak = Math.max(killer.bestStreak, killer.streak);
    if (killer.alive) killer.hp = Math.min(MAX_HP, killer.hp + 25);
    if ([3, 5, 8].includes(killer.streak)) {
      killer.score++;
      this.events.push(['ks', killer.id, killer.streak]);
    }
  }

  hurtCrate(c, dmg) {
    if (c.dead) return;
    c.hp -= dmg;
    if (c.hp <= 0) {
      c.dead = true;
      this.cratesBroken = true;
      this.events.push(['cr', round(c.x), round(c.y)]);
      this.spawnPickup(undefined, undefined, c.x, c.y, 25);
    }
  }

  explode(x, y, radius, dmg, owner, weapon, kb) {
    this.events.push(['e', round(x), round(y), radius]);
    for (const q of this.players.values()) {
      if (!q.alive) continue;
      const dx = q.x - x;
      const dy = q.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius + PLAYER_R) continue;
      const fall = 1 - 0.5 * clamp(d / radius, 0, 1);
      const self = q.id === owner;
      if (this.hurt(q, dmg * fall * (self ? 0.4 : 1), owner, weapon)) {
        const l = d || 1;
        q.kx += (dx / l) * kb * fall;
        q.ky += (dy / l) * kb * fall;
      }
    }
    for (const c of this.crates) {
      if (!c.dead && Math.hypot(c.x - x, c.y - y) < radius + c.r) this.hurtCrate(c, dmg);
    }
  }

  endBullet(b) {
    b.dead = true;
    if (b.splash > 0) this.explode(b.x, b.y, b.splash, b.dmg, b.owner, b.w, b.kb);
  }

  updateBullets(dt) {
    for (const b of this.bullets) {
      b.px = b.x;
      b.py = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.bounce > 0) {
        let bounced = false;
        if (b.x < 0 || b.x > W) {
          b.vx = -b.vx;
          b.x = clamp(b.x, 0, W);
          bounced = true;
        }
        if (b.y < 0 || b.y > H) {
          b.vy = -b.vy;
          b.y = clamp(b.y, 0, H);
          bounced = true;
        }
        if (bounced) {
          b.bounce--;
          b.ang = Math.atan2(b.vy, b.vx);
        }
      }
      if (b.life <= 0 || b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) {
        this.endBullet(b);
        continue;
      }
      const ob = this.segObstacle(b.px, b.py, b.x, b.y, 3);
      if (ob) {
        if (ob.hp !== undefined) {
          this.hurtCrate(ob, b.dmg);
          this.endBullet(b);
          continue;
        }
        if (b.bounce > 0) {
          const nx = b.px - ob.x;
          const ny = b.py - ob.y;
          const nl = Math.hypot(nx, ny) || 1;
          const dot = (b.vx * nx + b.vy * ny) / nl;
          if (dot < 0) {
            b.vx -= (2 * dot * nx) / nl;
            b.vy -= (2 * dot * ny) / nl;
          }
          b.x = b.px;
          b.y = b.py;
          b.ang = Math.atan2(b.vy, b.vx);
          b.bounce--;
          continue;
        }
        this.events.push(['o', round(b.x), round(b.y)]);
        this.endBullet(b);
        continue;
      }
      for (const q of this.players.values()) {
        if (!q.alive || q.id === b.owner || (b.hit && b.hit.includes(q.id))) continue;
        const rr = PLAYER_R + b.r;
        if (segDist2(q.x, q.y, b.px, b.py, b.x, b.y) >= rr * rr) continue;
        const owner = this.players.get(b.owner);
        if (q.inv > 0 || q.star > 0) {
          this.events.push(['bl', round(b.x), round(b.y)]);
          this.endBullet(b);
          break;
        }
        const l = Math.hypot(b.vx, b.vy) || 1;
        if (b.splash > 0) {
          if (owner) owner.hits++;
          this.endBullet(b);
          break;
        }
        this.hurt(q, b.dmg, b.owner, b.w);
        q.kx += (b.vx / l) * b.kb;
        q.ky += (b.vy / l) * b.kb;
        if (b.slow > 0) q.slow = Math.max(q.slow, b.slow);
        if (owner) owner.hits++;
        if (b.pierce > 0) {
          b.pierce--;
          if (!b.hit) b.hit = [];
          b.hit.push(q.id);
        } else {
          b.dead = true;
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  /* ---------- gevaarzones (rode cirkels) ---------- */

  addHazard(x, y, r, t, dmg, fx = 0) {
    this.hazards.push({ id: this.nextId++, x, y, r, t, max: t, dmg, fx });
  }

  updateHazards(dt) {
    for (const h of this.hazards) {
      h.t -= dt;
      if (h.t > 0) continue;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const rr = h.r + PLAYER_R * 0.5;
        if ((p.x - h.x) ** 2 + (p.y - h.y) ** 2 < rr * rr) {
          this.hurt(p, h.dmg, 0, 0);
          if (h.fx === 1) p.slow = Math.max(p.slow, 2.5);
        }
      }
      this.events.push(['x', round(h.x), round(h.y), round(h.r), h.fx]);
    }
    this.hazards = this.hazards.filter((h) => h.t > 0);
  }

  // Elke wereld heeft zijn eigen gebeurtenis, ongeveer elke 20 seconden.
  updateEnv(dt) {
    this.envT -= dt;
    if (this.envT > 0) return;
    this.envT = 16 + rand(0, 7);
    if (!this.rules.events) return;
    const alive = [...this.players.values()].filter((p) => p.alive);
    const randomSpot = () => ({ x: rand(100, W - 100), y: rand(100, H - 100) });
    switch (this.biome) {
      case 0:
      case 2:
        for (let i = 0; i < 3; i++) this.spawnPickup();
        this.events.push(['ev', 'rain']);
        break;
      case 1:
        for (let i = 0; i < 5; i++) {
          const s = randomSpot();
          this.addHazard(s.x, s.y, 70, 1.6 + i * 0.1, 22);
        }
        this.events.push(['ev', 'mines']);
        break;
      case 3:
        for (const p of alive) this.addHazard(clamp(p.x + rand(-110, 110), 60, W - 60), clamp(p.y + rand(-110, 110), 60, H - 60), 85, 1.3, 30);
        for (let i = 0; i < 3; i++) {
          const s = randomSpot();
          this.addHazard(s.x, s.y, 85, 1.5 + i * 0.15, 30);
        }
        this.events.push(['ev', 'meteors']);
        break;
      case 4:
        for (let i = 0; i < 4; i++) {
          const s = randomSpot();
          this.addHazard(s.x, s.y, 120, 1.5 + i * 0.1, 10, 1);
        }
        this.events.push(['ev', 'blizzard']);
        break;
      default:
        for (let i = 0; i < 3; i++) {
          const s = randomSpot();
          this.addHazard(s.x, s.y, 80, 1.5 + i * 0.12, 24);
        }
        for (let i = 0; i < 2; i++) this.spawnPickup();
        this.events.push(['ev', 'ufo']);
    }
  }

  /* ---------- pickups ---------- */

  freeSpot() {
    const free = this.spots.filter((s) => !this.pickups.some((k) => (k.x - s.x) ** 2 + (k.y - s.y) ** 2 < 2500));
    return free.length ? free[int(free.length)] : null;
  }

  // Welke wapens de admin op de grond toestaat (index in WEAPONS).
  weaponChoices() {
    const out = [];
    for (let i = 1; i < WEAPONS.length; i++) if (this.rules.weapons.includes(WEAPONS[i].id)) out.push(i);
    return out;
  }

  spawnPickup(kind, w, x, y, life = 45) {
    if (x === undefined) {
      const spot = this.freeSpot();
      if (!spot) return null;
      x = spot.x;
      y = spot.y;
    }
    const choices = this.weaponChoices();
    if (kind === undefined) {
      let total = 0;
      for (let i = 0; i < PICKUP_WEIGHTS.length; i++) total += i === P_WEAPON && !choices.length ? 0 : PICKUP_WEIGHTS[i];
      let r = Math.random() * total;
      kind = P_HEART;
      for (let i = 0; i < PICKUP_WEIGHTS.length; i++) {
        r -= i === P_WEAPON && !choices.length ? 0 : PICKUP_WEIGHTS[i];
        if (r <= 0) {
          kind = i;
          break;
        }
      }
    }
    if (kind === P_WEAPON && w === undefined) {
      if (!choices.length) return null;
      w = choices[int(choices.length)];
    }
    const k = { id: this.nextId++, x: clamp(x, 30, W - 30), y: clamp(y, 30, H - 30), kind, w: kind === P_WEAPON ? w : 0, life };
    this.pushOut(k, 14);
    this.pickups.push(k);
    this.events.push(['ps', round(k.x), round(k.y)]);
    return k;
  }

  updateSpawner(dt) {
    this.pickT -= dt;
    if (this.pickT > 0) return;
    this.pickT = (4 + rand(0, 3)) / this.rules.pickups;
    if (this.pickups.length < round(8 * this.rules.pickups)) this.spawnPickup();
  }

  applyPickup(k, p) {
    if (k.kind === P_HEART) p.hp = Math.min(MAX_HP, p.hp + 40);
    else if (k.kind === P_STAR) p.star = 5;
    else if (k.kind === P_RAPID) p.rapid = 8;
    else if (k.kind === P_SHIELD) p.shield = 50;
    else if (k.kind === P_SPEED) p.speedT = 7;
    else {
      p.weapon = k.w;
      p.ammo = WEAPONS[k.w].ammo;
    }
    this.events.push(['u', round(k.x), round(k.y), k.kind, k.w, p.id]);
  }

  updatePickups(dt) {
    for (const k of this.pickups) {
      k.life -= dt;
      for (const p of this.players.values()) {
        if (!p.alive || (k.kind === P_HEART && p.hp >= MAX_HP)) continue;
        if (k.kind === P_WEAPON && p.weapon === k.w && p.ammo >= WEAPONS[k.w].ammo) continue;
        if ((p.x - k.x) ** 2 + (p.y - k.y) ** 2 < (PLAYER_R + 14) ** 2) {
          k.life = 0;
          this.applyPickup(k, p);
          break;
        }
      }
    }
    this.pickups = this.pickups.filter((k) => k.life > 0);
  }

  /* ---------- de Gouden Kroon ---------- */

  dropCrown(x, y) {
    if (!this.crown) return;
    this.crown.holder = 0;
    this.crown.x = x;
    this.crown.y = y;
    this.crown.lock = 0.5;
    this.pushOut(this.crown, 16);
    this.events.push(['cd', round(this.crown.x), round(this.crown.y)]);
  }

  updateCrown(dt) {
    if (!this.rules.crown) {
      this.crown = null;
      return;
    }
    if (!this.crown) {
      this.crownT -= dt;
      if (this.crownT <= 0) {
        this.crown = { x: W / 2, y: H / 2, holder: 0, lock: 0 };
        this.events.push(['cs', W / 2, H / 2]);
      }
      return;
    }
    const c = this.crown;
    if (c.lock > 0) c.lock -= dt;
    if (c.holder) {
      const h = this.players.get(c.holder);
      if (!h || !h.alive) {
        this.dropCrown(c.x, c.y);
        return;
      }
      c.x = h.x;
      c.y = h.y;
      h.crownAcc += dt;
      h.crownTime += dt;
      if (h.crownAcc >= CROWN_TICK) {
        h.crownAcc -= CROWN_TICK;
        h.score++;
        this.events.push(['cp', h.id, round(h.x), round(h.y)]);
      }
      return;
    }
    if (c.lock > 0) return;
    for (const p of this.players.values()) {
      if (p.alive && (p.x - c.x) ** 2 + (p.y - c.y) ** 2 < (PLAYER_R + 22) ** 2) {
        c.holder = p.id;
        p.crownAcc = 0;
        this.events.push(['cg', p.id]);
        break;
      }
    }
  }

  /* ---------- bots ---------- */

  clearLine(ax, ay, bx, by) {
    return !this.segObstacle(ax, ay, bx, by, 2);
  }

  botThink(p, dt) {
    const inp = p.input;
    const sk = BOT_SKILLS[p.skill] || BOT_SKILLS[1];
    p.speedMul = sk.speed;
    const ai = p.ai || (p.ai = { tid: 0, retarget: 0, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0, react: 0, noise: 0, noiseT: 0, lx: p.x, ly: p.y, stuckT: 0, burst: 0, bx: 0, by: 0 });
    inp.fire = false;
    inp.dx = 0;
    inp.dy = 0;
    if (!p.alive) return;

    const enemies = [];
    for (const q of this.players.values()) if (q !== p && q.alive) enemies.push(q);
    const crown = this.crown;

    ai.retarget -= dt;
    let target = this.players.get(ai.tid);
    if (!target || !target.alive || ai.retarget <= 0) {
      ai.retarget = 0.7;
      let bestV = Infinity;
      for (const q of enemies) {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        const v = d - (q.hp < 40 ? 150 : 0) - (crown && crown.holder === q.id ? 220 : 0) - (this.clearLine(p.x, p.y, q.x, q.y) ? 80 : 0);
        if (v < bestV) {
          bestV = v;
          target = q;
        }
      }
      if (target && target.id !== ai.tid) ai.react = sk.react;
      ai.tid = target ? target.id : 0;
    }

    ai.strafeT -= dt;
    if (ai.strafeT <= 0) {
      ai.strafeT = rand(0.6, 1.6);
      ai.strafe = -ai.strafe;
    }
    ai.noiseT -= dt;
    if (ai.noiseT <= 0) {
      ai.noiseT = 0.25;
      ai.noise = (Math.random() - 0.5) * 2 * sk.err;
    }

    let vx = 0;
    let vy = 0;
    const seek = (x, y, w) => {
      const d = Math.hypot(x - p.x, y - p.y) || 1;
      vx += ((x - p.x) / d) * w;
      vy += ((y - p.y) / d) * w;
    };

    let hazardFlee = false;
    for (const h of this.hazards) {
      const d = Math.hypot(p.x - h.x, p.y - h.y);
      if (d < h.r + 55) {
        seek(h.x, h.y, -3);
        hazardFlee = true;
        if (d < h.r && p.dashCd <= 0 && Math.random() < 0.05 + sk.dodge) inp.dash = true;
      }
    }

    // wat wil de bot? genezen, een beter wapen of de kroon pakken, anders vechten
    let goal = null;
    if (p.hp < 45) {
      let bd = 700;
      for (const k of this.pickups) {
        if (k.kind !== P_HEART && k.kind !== P_SHIELD) continue;
        const d = Math.hypot(k.x - p.x, k.y - p.y);
        if (d < bd) {
          bd = d;
          goal = k;
        }
      }
      if (!goal) {
        const z = this.zones.find((zz) => zz.kind === 1);
        if (z) goal = z;
      }
    }
    if (!goal && p.weapon === 0) {
      let bd = 520;
      for (const k of this.pickups) {
        if (k.kind !== P_WEAPON) continue;
        const d = Math.hypot(k.x - p.x, k.y - p.y);
        if (d < bd) {
          bd = d;
          goal = k;
        }
      }
    }
    if (!goal && crown && !crown.holder) goal = crown;
    if (!goal && crown && crown.holder !== p.id && crown.holder) goal = null;

    const w = WEAPONS[p.weapon];
    const range = w.speed * w.life * 0.9;
    let dist = Infinity;
    if (target) dist = Math.hypot(target.x - p.x, target.y - p.y);

    if (goal && !hazardFlee) {
      seek(goal.x, goal.y, 1.2);
    } else if (target && !hazardFlee) {
      const ideal = p.weapon === 1 ? 170 : p.weapon === 2 ? 320 : 230;
      if (dist > ideal + 60) seek(target.x, target.y, 1);
      else if (dist < ideal - 60) seek(target.x, target.y, -1);
      const d = dist || 1;
      vx += (-(target.y - p.y) / d) * ai.strafe * 0.8;
      vy += ((target.x - p.x) / d) * ai.strafe * 0.8;
    } else if (!hazardFlee) {
      seek(W / 2, H / 2, 0.6);
    }

    // kogels ontwijken
    for (const b of this.bullets) {
      if (b.owner === p.id) continue;
      const rx = p.x - b.x;
      const ry = p.y - b.y;
      const bl = Math.hypot(b.vx, b.vy) || 1;
      const along = (rx * b.vx + ry * b.vy) / bl;
      if (along < 0 || along > 280) continue;
      const across = (rx * -b.vy + ry * b.vx) / bl;
      if (Math.abs(across) < 38) {
        if (sk.dodge > 0) {
          vx += (-b.vy / bl) * (across >= 0 ? 1 : -1) * sk.dodge * 6;
          vy += (b.vx / bl) * (across >= 0 ? 1 : -1) * sk.dodge * 6;
        }
        if (along < 170 && p.dashCd <= 0 && Math.random() < sk.dodge * 0.35) inp.dash = true;
      }
    }

    // obstakels en randen ontwijken
    for (const o of this.obstacles) {
      const d = Math.hypot(p.x - o.x, p.y - o.y);
      if (d < o.r + 62) {
        vx += ((p.x - o.x) / d) * 1.3;
        vy += ((p.y - o.y) / d) * 1.3;
      }
    }
    if (p.x < 70) vx += 1;
    if (p.x > W - 70) vx -= 1;
    if (p.y < 70) vy += 1;
    if (p.y > H - 70) vy -= 1;

    // vast gelopen? even een willekeurige kant op
    ai.stuckT += dt;
    if (ai.stuckT > 0.5) {
      if (Math.hypot(p.x - ai.lx, p.y - ai.ly) < 6 && (vx || vy)) {
        ai.burst = 0.45;
        const a = Math.random() * Math.PI * 2;
        ai.bx = Math.cos(a);
        ai.by = Math.sin(a);
        ai.strafe = -ai.strafe;
      }
      ai.lx = p.x;
      ai.ly = p.y;
      ai.stuckT = 0;
    }
    if (ai.burst > 0) {
      ai.burst -= dt;
      vx = ai.bx;
      vy = ai.by;
    }

    const vl = Math.hypot(vx, vy);
    if (vl > 0.01) {
      inp.dx = vx / Math.max(vl, 1);
      inp.dy = vy / Math.max(vl, 1);
    }

    // richten en schieten
    if (target) {
      const t = dist / w.speed;
      const tx = target.x + target.mvx * t * sk.lead;
      const ty = target.y + target.mvy * t * sk.lead;
      inp.ang = Math.atan2(ty - p.y, tx - p.x) + ai.noise;
      ai.react -= dt;
      const los = this.clearLine(p.x, p.y, target.x, target.y);
      const inRange = dist < range && (p.weapon !== 1 || dist < 400) && (p.weapon !== 2 || dist > 150);
      if (ai.react <= 0 && los && inRange && this.phase === 'play') inp.fire = true;
      if (dist < 300 && p.peelCd <= 0 && Math.random() < sk.peel * dt * 4) inp.peel = true;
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

module.exports = {
  Game, W, H, MAX_PLAYERS, PLAYER_R, WEAPONS, AVATARS, BOT_SKILLS, RULES, PRESETS, BASE_SPEED,
  DASH_TIME, DASH_SPEED, DASH_CD, PEEL_CD, MUD_SLOW, BOOST_MUL,
};
