'use strict';

const { W, H, PLAYER_R, generateMap, biomeOf } = require('./world');
const { BOSSES, runBoss } = require('./bosses');
const { defaults, applyRules } = require('../../lib/rules');
const { TIERS, BY_ID, classMods, optionsFor, lineage, NEUTRAL } = require('./classes');

const MAX_PLAYERS = 4;
const MAX_ALIVE = 140;
const DASH_TIME = 0.2;
const DASH_SPEED = 760;
const MUD_SLOW = 0.55;
const REVIVE_R = 70;
const HEAL_ZONE_HPS = 6;
const START_TIME = 5;
const OVER_TIME = 12;
const COLORS = ['#ff5a5a', '#4da6ff', '#5ee07f', '#ffd43b'];
const BOT_NAMES = ['Bobbie', 'Kiki', 'Mo', 'Zazu', 'Pip', 'Nala'];

// err = richtfout (rad), react = reactietijd op een nieuw doelwit (s), lead = hoeveel de bot vooruit richt,
// dodge = hoe fel hij kogels en rode cirkels ontwijkt, dash = kans per seconde op een rol in nood,
// speed = looptempo, hurt = onder dit deel van zijn HP zoekt hij hartjes, brave = hoeveel aapjes rond een maatje hij durft te trotseren.
const BOT_SKILLS = [
  { name: 'makkelijk', err: 0.2, react: 0.55, lead: 0.5, dodge: 0.35, dash: 0, speed: 0.85, hurt: 0.35, brave: 2 },
  { name: 'normaal', err: 0.09, react: 0.3, lead: 0.9, dodge: 0.75, dash: 2, speed: 0.95, hurt: 0.45, brave: 4 },
  { name: 'pittig', err: 0.035, react: 0.12, lead: 1, dodge: 1, dash: 7, speed: 1, hurt: 0.55, brave: 7 },
];
// Welke upgrades een bot het liefst kiest.
const BOT_LIKES = {
  damage: 5, firerate: 5, hp: 4.5, multishot: 3.5, pierce: 2.5, regen: 2.5, crit: 2.2, speed: 2, dash: 2, splash: 2,
  range: 1.8, burn: 1.8, frost: 1.5, vamp: 1.5, bounce: 1, luck: 1,
};

const DIFFICULTY = [
  { v: 0.7, label: '😊 Makkelijk' },
  { v: 1, label: '😎 Normaal' },
  { v: 1.4, label: '🔥 Moeilijk' },
  { v: 2, label: '💀 Waanzinnig' },
];

// Wat de admin kan aanpassen (de UI en de validatie komen allebei uit dit schema).
const RULES = [
  { key: 'difficulty', group: 'Aapjes', label: 'Moeilijkheid', icon: '🔥', type: 'select', options: DIFFICULTY, default: 1, hint: 'Taaiere aapjes die harder slaan (nieuwe aapjes)' },
  { key: 'swarm', group: 'Aapjes', label: 'Aantal aapjes', icon: '🐒', type: 'range', min: 0.5, max: 2, step: 0.25, default: 1, unit: '×', hint: 'Per golf' },
  { key: 'drops', group: 'Aapjes', label: 'Cadeautjes van aapjes', icon: '🎁', type: 'select', options: [{ v: 0.5, label: 'Weinig' }, { v: 1, label: 'Normaal' }, { v: 2, label: 'Veel' }], default: 1 },
  { key: 'startWave', group: 'Run', label: 'Beginnen bij golf', icon: '🌊', type: 'range', min: 1, max: 20, step: 1, default: 1, hint: 'Geldt vanaf de volgende run' },
  { key: 'startLevel', group: 'Run', label: 'Begin-level', icon: '⭐', type: 'range', min: 1, max: 10, step: 1, default: 1, hint: 'Geldt vanaf de volgende run' },
  { key: 'xpMul', group: 'Run', label: 'Ervaring (XP)', icon: '📈', type: 'select', options: [{ v: 0.5, label: '½×' }, { v: 1, label: '1×' }, { v: 2, label: '2×' }, { v: 3, label: '3×' }], default: 1 },
  { key: 'classes', group: 'Run', label: 'Klassen', icon: '🎖️', type: 'toggle', default: true, hint: `Kies op level ${TIERS.join(', ')} een rol: sniper, healer, machinegeweer…` },
  { key: 'reviveTime', group: 'Run', label: 'Redden duurt', icon: '💖', type: 'range', min: 1, max: 6, step: 0.5, default: 2, unit: 's' },
  { key: 'breakTime', group: 'Run', label: 'Pauze tussen golven', icon: '⏳', type: 'range', min: 3, max: 20, step: 1, default: 7, unit: 's', hint: 'Geldt vanaf de volgende pauze' },
  { key: 'maxPlayers', group: 'Spelers & bots', label: 'Maximaal aantal spelers', icon: '👥', type: 'range', min: 1, max: MAX_PLAYERS, step: 1, default: MAX_PLAYERS },
  { key: 'bots', group: 'Spelers & bots', label: 'AI-maatjes', icon: '🤖', type: 'range', min: 0, max: MAX_PLAYERS - 1, step: 1, default: 0, hint: 'Mensen gaan voor: past er een mens niet meer bij, dan stapt een bot uit' },
  { key: 'botSkill', group: 'Spelers & bots', label: 'Niveau van alle bots', icon: '🎯', type: 'select', options: BOT_SKILLS.map((s, i) => ({ v: i, label: ['😊 ', '😎 ', '🔥 '][i] + s.name })), default: 1 },
];

// Vaste instellingen om met één klik te kiezen (aantal spelers en bots blijven zoals ze zijn).
const BASE_PRESET = { difficulty: 1, swarm: 1, drops: 1, startWave: 1, startLevel: 1, xpMul: 1, classes: true, reviveTime: 2, breakTime: 7 };
const PRESETS = [
  { id: 'relaxed', name: 'Relaxed', icon: '🌴', desc: 'Mildere aapjes, veel cadeautjes en lange pauzes', rules: { ...BASE_PRESET, difficulty: 0.7, swarm: 0.75, drops: 2, reviveTime: 1.5, breakTime: 12 } },
  { id: 'normaal', name: 'Normaal', icon: '🐵', desc: 'Het gewone spel', rules: { ...BASE_PRESET } },
  { id: 'hardcore', name: 'Hardcore', icon: '💀', desc: 'Veel taaie aapjes, weinig cadeautjes, lang redden', rules: { ...BASE_PRESET, difficulty: 1.4, swarm: 1.5, drops: 0.5, reviveTime: 3.5, breakTime: 5 } },
  { id: 'levelen', name: 'Snel levelen', icon: '🚀', desc: 'Drie keer zoveel XP en meteen level 3', rules: { ...BASE_PRESET, xpMul: 3, startLevel: 3, drops: 2, breakTime: 5 } },
];

const CELL = 64;
const OFF = 40;
const PUSH_MAX = 40; // grootste straal waarmee iets uit een obstakel wordt geduwd (aapjes tot ~39)
const NONE = [];
const COLS = Math.ceil((W + 2 * OFF) / CELL);
const ROWS = Math.ceil((H + 2 * OFF) / CELL);
const CELLS = COLS * ROWS;

const UPGRADES = [
  { id: 'damage', icon: '💥', name: 'Zware bananen', desc: '+20% schade', max: 15 },
  { id: 'firerate', icon: '⚡', name: 'Snelvuur', desc: '+15% vuursnelheid', max: 12 },
  { id: 'multishot', icon: '🍌', name: 'Bananenbos', desc: '+1 banaan per schot', max: 4 },
  { id: 'pierce', icon: '🏹', name: 'Doorboorder', desc: 'Banaan raakt +1 extra aapje', max: 5 },
  { id: 'splash', icon: '💣', name: 'Bananenbom', desc: 'Inslag ontploft, groter bereik per level', max: 5 },
  { id: 'crit', icon: '🎯', name: 'Scherpschutter', desc: '+8% kans op dubbele schade', max: 8 },
  { id: 'range', icon: '🚀', name: 'Turbo-banaan', desc: '+12% kogelsnelheid en bereik', max: 6 },
  { id: 'speed', icon: '👟', name: 'Sneakers', desc: '+8% looptempo', max: 8 },
  { id: 'hp', icon: '❤️', name: 'Taaie huid', desc: '+25 max HP en +25 genezing', max: 12 },
  { id: 'regen', icon: '💚', name: 'Regeneratie', desc: '+1 HP per seconde', max: 8 },
  { id: 'bounce', icon: '🏀', name: 'Stuiterbanaan', desc: 'Banaan stuitert +1 keer tegen rotsen en randen', max: 3 },
  { id: 'burn', icon: '🔥', name: 'Vuurbanaan', desc: 'Aapjes gaan branden (extra schade)', max: 5 },
  { id: 'frost', icon: '❄️', name: 'IJsbanaan', desc: 'Geraakte aapjes lopen trager', max: 4 },
  { id: 'vamp', icon: '🍬', name: 'Snoephapje', desc: '+2 HP per verslagen aapje', max: 5 },
  { id: 'dash', icon: '💨', name: 'Wervelrol', desc: 'Rol sneller opnieuw (−15% wachttijd)', max: 4 },
  { id: 'luck', icon: '🍀', name: 'Geluksklaver', desc: 'Meer kans op cadeautjes van aapjes', max: 5 },
];
const UPGRADE_IDS = new Set(UPGRADES.map((u) => u.id));

const T_BASIC = 0;
const T_RUNNER = 1;
const T_TANK = 2;
const T_THROWER = 3;
const T_BOSS = 4;
const T_SPLITTER = 5;
const T_MINI = 6;
const T_BOMBER = 7;
const T_GOLD = 8;

const P_HEART = 0;
const P_STAR = 1;
const P_BOMB = 2;
const P_FREEZE = 3;
const P_RAPID = 4;
const PICKUP_WEIGHTS = [45, 14, 14, 13, 14];
const MONKEY_TYPES = [
  { key: 'basic', emoji: '🐵', hp: 20, speed: 85, r: 16, dmg: 8, xp: 5 },
  { key: 'runner', emoji: '🐒', hp: 12, speed: 165, r: 12, dmg: 6, xp: 6 },
  { key: 'tank', emoji: '🦍', hp: 110, speed: 55, r: 27, dmg: 18, xp: 22 },
  { key: 'thrower', emoji: '🦧', hp: 28, speed: 75, r: 16, dmg: 5, xp: 10 },
  { key: 'boss', emoji: '🦍', hp: 900, speed: 65, r: 46, dmg: 26, xp: 150 },
  { key: 'splitter', emoji: '🙉', hp: 70, speed: 70, r: 22, dmg: 10, xp: 14 },
  { key: 'mini', emoji: '🐵', hp: 8, speed: 135, r: 10, dmg: 4, xp: 1 },
  { key: 'bomber', emoji: '🐵', hp: 26, speed: 125, r: 14, dmg: 14, xp: 9 },
  { key: 'gold', emoji: '🐵', hp: 55, speed: 190, r: 15, dmg: 0, xp: 70 },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

const validSkill = (v) => Number.isInteger(v) && v >= 0 && v < BOT_SKILLS.length;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function xpNeed(level) {
  const n = level - 1;
  return Math.round(12 + 10 * n + 1.6 * n * n);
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

// Haalt dode dingen uit een lijst zonder een nieuwe array te maken.
function dropDead(a) {
  let j = 0;
  for (let i = 0; i < a.length; i++) if (!a[i].dead) a[j++] = a[i];
  a.length = j;
}

// Sorteert de eerste n getallen van een (getypeerde) lijst; n is klein, dus invoegsortering volstaat.
function sortPrefix(a, n) {
  for (let i = 1; i < n; i++) {
    const v = a[i];
    let j = i - 1;
    while (j >= 0 && a[j] > v) {
      a[j + 1] = a[j];
      j--;
    }
    a[j + 1] = v;
  }
}

// Eenvoudig uniform raster voor de aapjes: tellen, optellen, vullen. Geen allocaties per tik.
function cellCol(v, max) {
  const c = (v / CELL) | 0;
  return c < 0 ? 0 : c >= max ? max - 1 : c;
}

function cellAt(x, y) {
  return cellCol(y + OFF, ROWS) * COLS + cellCol(x + OFF, COLS);
}

class MonkeyGrid {
  constructor() {
    this.start = new Int32Array(CELLS + 1);
    this.cursor = new Int32Array(CELLS);
    this.cellOf = new Int32Array(512);
    this.items = new Int32Array(512);
    this.bufA = new Int32Array(512);
    this.bufB = new Int32Array(512);
    this.n = 0;
    this.maxR = 0;
  }

  build(ms) {
    const n = ms.length;
    if (n > this.items.length) {
      const size = n * 2;
      this.cellOf = new Int32Array(size);
      this.items = new Int32Array(size);
      this.bufA = new Int32Array(size);
      this.bufB = new Int32Array(size);
    }
    const { start, cursor, cellOf, items } = this;
    start.fill(0);
    let maxR = 0;
    for (let i = 0; i < n; i++) {
      const m = ms[i];
      const c = cellAt(m.x, m.y);
      cellOf[i] = c;
      start[c + 1]++;
      if (m.r > maxR) maxR = m.r;
    }
    for (let c = 0; c < CELLS; c++) {
      start[c + 1] += start[c];
      cursor[c] = start[c];
    }
    for (let i = 0; i < n; i++) items[cursor[cellOf[i]]++] = i;
    this.n = n;
    this.maxR = maxR;
  }

  // Zet de indexen van de aapjes in dit vak in 'out' en geeft het aantal terug (niet gesorteerd).
  query(x0, y0, x1, y1, out) {
    const { start, items } = this;
    const cx0 = cellCol(x0 + OFF, COLS);
    const cx1 = cellCol(x1 + OFF, COLS);
    const cy0 = cellCol(y0 + OFF, ROWS);
    const cy1 = cellCol(y1 + OFF, ROWS);
    let n = 0;
    for (let cy = cy0; cy <= cy1; cy++) {
      const row = cy * COLS;
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = row + cx;
        for (let k = start[c], e = start[c + 1]; k < e; k++) out[n++] = items[k];
      }
    }
    return n;
  }
}

// Per vak de bomen, rotsen en kratten die dichtbij genoeg zitten om iets uit de weg te duwen.
// Wordt opnieuw opgebouwd zodra de lijsten van de kaart veranderen (nieuwe kaart, kratje stuk).
class SolidGrid {
  constructor() {
    this.cells = new Array(CELLS).fill(NONE);
    this.obs = null;
    this.crates = null;
    this.n = -1;
  }

  stale(game) {
    return this.obs !== game.obstacles || this.crates !== game.crates || this.n !== game.obstacles.length + game.crates.length;
  }

  build(game) {
    this.obs = game.obstacles;
    this.crates = game.crates;
    this.n = game.obstacles.length + game.crates.length;
    this.cells.fill(NONE);
    for (const s of game.obstacles) this.add(s);
    for (const s of game.crates) if (!s.dead) this.add(s);
  }

  add(s) {
    const reach = s.r + PUSH_MAX;
    const cx1 = cellCol(s.x + reach + OFF, COLS);
    const cy1 = cellCol(s.y + reach + OFF, ROWS);
    for (let cy = cellCol(s.y - reach + OFF, ROWS); cy <= cy1; cy++) {
      for (let cx = cellCol(s.x - reach + OFF, COLS); cx <= cx1; cx++) {
        const c = cy * COLS + cx;
        if (this.cells[c] === NONE) this.cells[c] = [];
        this.cells[c].push(s);
      }
    }
  }
}

// Telt een stuurrichting (naar of van een punt) bij de bot op.
function steer(ai, fx, fy, tx, ty, w) {
  const dx = tx - fx;
  const dy = ty - fy;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  ai.vx += (dx / d) * w;
  ai.vy += (dy / d) * w;
}

// Duwt de bot weg van een obstakel (en een stukje opzij, zodat hij er omheen glijdt in plaats van ertegenaan te blijven staan).
function steerAround(ai, px, py, o) {
  const dx = px - o.x;
  const dy = py - o.y;
  const d = Math.sqrt(dx * dx + dy * dy) || 1;
  const gap = d - o.r - PLAYER_R;
  if (gap >= 34) return;
  const w = 1.6 * (1 - Math.max(gap, 0) / 34);
  ai.vx += ((dx - dy * ai.strafe * 0.5) / d) * w;
  ai.vy += ((dy + dx * ai.strafe * 0.5) / d) * w;
}

// De klas (cm) komt bovenop de gekozen upgrades; zonder klas (NEUTRAL) verandert er niets.
function computeStats(ups, cm = NEUTRAL) {
  const g = (k) => ups[k] || 0;
  const bulletSpeed = 650 * (1 + 0.12 * g('range')) * cm.bspd;
  const life = 0.9 * cm.life;
  return {
    damage: 10 * (1 + 0.2 * g('damage')) * cm.dmg,
    fireRate: 3 * (1 + 0.15 * g('firerate')) * cm.rate,
    bullets: Math.max(1, 1 + g('multishot') + cm.bullets),
    ring: cm.ring,
    fan: cm.fan,
    spread: cm.spread,
    pierce: g('pierce') + cm.pierce,
    splash: Math.max(0, 45 * g('splash') + cm.splash),
    crit: Math.min(0.9, 0.08 * g('crit') + cm.crit),
    bulletSpeed,
    life,
    range: bulletSpeed * life,
    bullet: cm.bullet,
    speed: 220 * (1 + 0.08 * g('speed')) * cm.spd,
    maxHp: Math.round((100 + 25 * g('hp')) * cm.hp),
    regen: g('regen') + cm.regen,
    bounce: g('bounce') + cm.bounce,
    burn: 5 * g('burn') + cm.burn,
    frost: g('frost') + cm.frost,
    vamp: 2 * g('vamp') + cm.vamp,
    dashCd: 2.6 * Math.pow(0.85, g('dash')) * cm.dash,
    luck: 0.02 * g('luck'),
    armor: cm.armor,
    thorns: cm.thorns,
    heal: cm.heal,
    aura: cm.aura,
    revive: cm.revive,
  };
}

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

  buildMap(wave) {
    const avoid = [...this.players.values()].filter((p) => p.alive).map((p) => ({ x: p.x, y: p.y }));
    const map = generateMap({ wave, avoid });
    this.obstacles = map.obstacles;
    this.zones = map.zones;
    const hp = 40 * (1 + 0.04 * wave);
    this.crates = map.crates.map((c) => ({ id: this.nextId++, x: c.x, y: c.y, r: c.r, hp, maxHp: hp, dead: false }));
    this.biome = biomeOf(wave);
    this.mapVersion++;
    this.mapDirty = true;
  }

  mapMsg() {
    return {
      t: 'map',
      v: this.mapVersion,
      biome: this.biome,
      obs: this.obstacles.map((o) => [o.kind, o.x, o.y, o.r, o.v]),
      zones: this.zones.map((z) => [z.kind, z.x, z.y, z.r]),
    };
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

  pickType(w) {
    const types = [T_BASIC, T_RUNNER, T_TANK, T_THROWER, T_SPLITTER, T_BOMBER];
    const weights = [
      Math.max(5, 10 - 0.3 * w),
      w >= 3 ? Math.min(6, 2 + (w - 3)) : 0,
      w >= 5 ? Math.min(4, 1 + 0.4 * (w - 5)) : 0,
      w >= 4 ? Math.min(5, 1.5 + 0.5 * (w - 4)) : 0,
      w >= 6 ? Math.min(3.5, 1 + 0.4 * (w - 6)) : 0,
      w >= 7 ? Math.min(4, 1 + 0.4 * (w - 7)) : 0,
    ];
    let r = Math.random() * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) return types[i];
    }
    return T_BASIC;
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

  spawnMonkey(type, px, py) {
    if (this.monkeys.length >= MAX_ALIVE + 30) return;
    const t = MONKEY_TYPES[type];
    const w = this.wave;
    const pc = this.players.size;
    const speedScale = Math.min(1.5, 1 + 0.015 * (w - 1));
    const dmgScale = 1 + 0.07 * (w - 1);
    const xpScale = 1 + 0.06 * (w - 1);
    const bossKind = biomeOf(Math.max(1, w));
    let hp = t.hp * Math.pow(1.1, w - 1);
    if (type === T_BOSS) hp = t.hp * BOSSES[bossKind].hpMul * Math.pow(1.12, Math.max(0, w - 5)) * (0.55 + 0.45 * pc);
    if (type === T_MINI) hp = t.hp * Math.pow(1.06, w - 1);
    hp *= this.hpF;

    let x = px;
    let y = py;
    if (px === undefined) {
      const side = Math.floor(Math.random() * 4);
      const pad = 30;
      if (side === 0) { x = Math.random() * W; y = -pad; }
      else if (side === 1) { x = W + pad; y = Math.random() * H; }
      else if (side === 2) { x = Math.random() * W; y = H + pad; }
      else { x = -pad; y = Math.random() * H; }
    } else {
      x = clamp(x, 20, W - 20);
      y = clamp(y, 20, H - 20);
    }

    this.monkeys.push({
      id: this.nextId++,
      type,
      x,
      y,
      hp,
      maxHp: hp,
      speed: t.speed * speedScale * (0.9 + Math.random() * 0.2),
      r: t.r,
      dmg: t.dmg * dmgScale * this.dmgF,
      xp: t.xp * xpScale,
      atk: Math.random(),
      state: 0,
      timer: 2 + Math.random() * 2,
      strafe: Math.random() < 0.5 ? 1 : -1,
      cx: 0,
      cy: 0,
      boss: type === T_BOSS ? bossKind : 0,
      phase: 1,
      bag: [],
      pat: null,
      slowT: 0,
      slowF: 1,
      burn: 0,
      burnT: 0,
      burner: 0,
      fuse: 0,
      thorn: 0,
      ttl: type === T_GOLD ? 14 : undefined,
      dead: false,
    });
  }

  updatePlayers(dt) {
    this.updateAuras(dt);
    for (const p of this.list) {
      if (p.bot) this.botThink(p, dt);
      if (p.inv > 0) p.inv -= dt;
      if (p.star > 0) p.star -= dt;
      if (p.rapid > 0) p.rapid -= dt;
      if (p.slow > 0) p.slow -= dt;
      if (p.dashCd > 0) p.dashCd -= dt;
      if (!p.alive) {
        p.input.dash = false;
        this.updateGhost(p, dt);
        continue;
      }
      const st = p.st;
      let { dx, dy } = p.input;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }

      if (p.input.dash) {
        p.input.dash = false;
        if (p.dashCd <= 0 && p.dashT <= 0) {
          const l = Math.sqrt(dx * dx + dy * dy);
          p.ddx = l > 0.1 ? dx / l : Math.cos(p.input.ang);
          p.ddy = l > 0.1 ? dy / l : Math.sin(p.input.ang);
          p.dashT = DASH_TIME;
          p.dashCd = st.dashCd;
          p.inv = Math.max(p.inv, DASH_TIME + 0.12);
          this.events.push(['ds', p.id, Math.round(p.x), Math.round(p.y)]);
        }
      }

      let mx;
      let my;
      if (p.dashT > 0) {
        p.dashT -= dt;
        mx = p.ddx * DASH_SPEED;
        my = p.ddy * DASH_SPEED;
      } else {
        const sp = st.speed * this.slowAt(p.x, p.y) * (p.slow > 0 ? 0.6 : 1);
        mx = dx * sp;
        my = dy * sp;
      }
      p.x = clamp(p.x + mx * dt, PLAYER_R, W - PLAYER_R);
      p.y = clamp(p.y + my * dt, PLAYER_R, H - PLAYER_R);
      if (this.pushOut(p, PLAYER_R)) {
        p.x = clamp(p.x, PLAYER_R, W - PLAYER_R);
        p.y = clamp(p.y, PLAYER_R, H - PLAYER_R);
      }
      p.ang = p.input.ang;
      if (st.regen > 0 && p.hp < st.maxHp) p.hp = Math.min(st.maxHp, p.hp + st.regen * dt);
      if (p.hp < st.maxHp && this.inHealZone(p.x, p.y)) p.hp = Math.min(st.maxHp, p.hp + HEAL_ZONE_HPS * dt);

      p.cd = Math.max(p.cd - dt, -dt);
      if (p.input.fire && p.cd <= 0) {
        p.cd += 1 / (st.fireRate * (p.rapid > 0 ? 1.8 : 1) * (1 + p.auraBuff));
        this.fire(p);
      }
    }
  }

  // Auras van healers, beschermers en tanks: wie dichtbij staat wordt genezen, krijgt minder schade of schiet sneller.
  updateAuras(dt) {
    const list = this.list;
    for (const p of list) {
      p.auraArmor = 1;
      p.auraBuff = 0;
    }
    for (const src of list) {
      const a = src.alive ? src.st.aura : null;
      if (!a) continue;
      const r2 = a.r * a.r;
      for (const p of list) {
        if (!p.alive || (p.x - src.x) ** 2 + (p.y - src.y) ** 2 > r2) continue;
        if (a.armor && a.armor < p.auraArmor) p.auraArmor = a.armor;
        if (a.buff && a.buff > p.auraBuff) p.auraBuff = a.buff;
        if (a.heal && p !== src && p.hp < p.st.maxHp) p.hp = Math.min(p.st.maxHp, p.hp + a.heal * dt);
      }
    }
  }

  // Een gevallen speler wordt weer opgetild als een maatje er even naast staat (een healer doet dat veel sneller).
  updateGhost(p, dt) {
    if (this.phase !== 'wave') return;
    let rate = 0;
    for (const q of this.list) {
      if (q.alive && q.st.revive > rate && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < REVIVE_R * REVIVE_R) rate = q.st.revive;
    }
    p.rev = rate > 0 ? p.rev + (dt * rate) / this.rules.reviveTime : Math.max(0, p.rev - dt / 1.5);
    if (p.rev >= 1) {
      p.rev = 0;
      p.alive = true;
      p.hp = Math.round(p.st.maxHp * 0.5);
      p.inv = 2;
      this.events.push(['r', p.id, Math.round(p.x), Math.round(p.y)]);
    }
  }

  slowAt(x, y) {
    for (const z of this.zones) {
      if (z.kind === 0 && (x - z.x) ** 2 + (y - z.y) ** 2 < z.r * z.r) return MUD_SLOW;
    }
    return 1;
  }

  inHealZone(x, y) {
    for (const z of this.zones) {
      if (z.kind === 1 && (x - z.x) ** 2 + (y - z.y) ** 2 < z.r * z.r) return true;
    }
    return false;
  }

  pushFrom(o, r, ob, slide) {
    const dx = o.x - ob.x;
    const dy = o.y - ob.y;
    const min = r + ob.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return false;
    const d = Math.sqrt(d2) || 0.01;
    const nx = dx / d;
    const ny = dy / d;
    o.x = ob.x + nx * min;
    o.y = ob.y + ny * min;
    if (slide) {
      o.x += -ny * o.strafe * slide;
      o.y += nx * o.strafe * slide;
    }
    return true;
  }

  // Bomen, rotsen en kratten zijn vast: lopende dingen worden eruit geduwd (aapjes glijden er omheen).
  pushOut(o, r, slide = 0) {
    if (r > PUSH_MAX) return this.pushOutAll(o, r, slide);
    const sg = this.solids;
    if (sg.stale(this)) sg.build(this);
    const list = sg.cells[cellAt(o.x, o.y)];
    let hit = false;
    for (let i = 0; i < list.length; i++) {
      const ob = list[i];
      if (!ob.dead && this.pushFrom(o, r, ob, slide)) hit = true;
    }
    return hit;
  }

  pushOutAll(o, r, slide) {
    let hit = false;
    for (const ob of this.obstacles) if (this.pushFrom(o, r, ob, slide)) hit = true;
    for (const c of this.crates) if (!c.dead && this.pushFrom(o, r, c, slide)) hit = true;
    return hit;
  }

  segObstacle(ax, ay, bx, by, pad) {
    const minX = ax < bx ? ax : bx;
    const maxX = ax < bx ? bx : ax;
    const minY = ay < by ? ay : by;
    const maxY = ay < by ? by : ay;
    for (const ob of this.obstacles) {
      const rr = ob.r + pad;
      if (ob.x + rr < minX || ob.x - rr > maxX || ob.y + rr < minY || ob.y - rr > maxY) continue;
      if (segDist2(ob.x, ob.y, ax, ay, bx, by) < rr * rr) return ob;
    }
    for (const c of this.crates) {
      const rr = c.r + pad;
      if (c.dead || c.x + rr < minX || c.x - rr > maxX || c.y + rr < minY || c.y - rr > maxY) continue;
      if (segDist2(c.x, c.y, ax, ay, bx, by) < rr * rr) return c;
    }
    return null;
  }

  fire(p) {
    const st = p.st;
    const n = st.bullets;
    const dirs = st.ring;
    const step = (Math.PI * 2) / dirs;
    for (let d = 0; d < dirs; d++) {
      const base = p.ang + d * step;
      for (let i = 0; i < n; i++) {
        let a = base + (i - (n - 1) / 2) * st.fan;
        if (st.spread > 0) a += (Math.random() - 0.5) * 2 * st.spread;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const crit = Math.random() < st.crit;
        this.bullets.push({
          id: this.nextId++,
          x: p.x + cos * 24,
          y: p.y + sin * 24,
          px: p.x + cos * 24,
          py: p.y + sin * 24,
          vx: cos * st.bulletSpeed,
          vy: sin * st.bulletSpeed,
          ang: a,
          dmg: st.damage * (crit ? 2 : 1),
          crit,
          life: st.life,
          pierce: st.pierce,
          splash: st.splash,
          bounce: st.bounce,
          burn: st.burn,
          frost: st.frost,
          heal: st.heal,
          healed: null,
          sty: st.bullet,
          owner: p.id,
          hit: null,
          dead: false,
        });
      }
    }
  }

  hurtPlayer(p, dmg) {
    if (!p.alive || p.inv > 0 || p.star > 0) return;
    p.hp -= dmg * p.st.armor * p.auraArmor;
    p.inv = 0.35;
    if (p.hp <= 0) {
      p.hp = 0;
      p.alive = false;
      this.events.push(['d', p.id, Math.round(p.x), Math.round(p.y)]);
    } else {
      this.events.push(['p', p.id, Math.round(p.x), Math.round(p.y)]);
    }
  }

  updateMonkeys(dt) {
    const alive = this.fillAlive(this.aliveBuf);
    const ms = this.monkeys;
    const wave = this.wave;

    for (const m of ms) {
      if (m.dead) continue;
      m.atk -= dt;
      if (m.thorn > 0) m.thorn -= dt;
      if (m.burnT > 0) {
        m.burnT -= dt;
        this.damageMonkey(m, m.burn * dt, false, this.players.get(m.burner) || null, true);
        if (m.dead) continue;
      }
      if (m.slowT > 0) m.slowT -= dt;
      if (m.ttl !== undefined) {
        m.ttl -= dt;
        if (m.ttl <= 0) {
          m.dead = true;
          this.events.push(['gx', Math.round(m.x), Math.round(m.y)]);
          continue;
        }
      }
      let tgt = null;
      let bestD = Infinity;
      for (const p of alive) {
        const d2 = (p.x - m.x) ** 2 + (p.y - m.y) ** 2;
        if (d2 < bestD) {
          bestD = d2;
          tgt = p;
        }
      }
      if (!tgt) continue;
      // Bevroren aapjes staan stil (een baas loopt dan alleen in slow-motion).
      const mdt = this.freeze > 0 ? (m.type === T_BOSS ? dt * 0.3 : 0) : dt;
      if (mdt === 0) continue;
      const dx = tgt.x - m.x;
      const dy = tgt.y - m.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const ux = dx / d;
      const uy = dy / d;
      const mv = m.speed * (m.slowT > 0 ? m.slowF : 1) * this.slowAt(m.x, m.y) * mdt;
      let dmgMul = 1;

      if (m.type === T_THROWER) {
        let toward = 0;
        if (d > 330) toward = 1;
        else if (d < 230) toward = -0.8;
        m.x += (ux * toward - uy * 0.4 * m.strafe) * mv;
        m.y += (uy * toward + ux * 0.4 * m.strafe) * mv;
        if (m.atk <= 0 && d < 560) {
          m.atk = Math.max(1, 2.4 - 0.05 * wave) + Math.random() * 0.5;
          this.shoot(m.x, m.y, Math.atan2(uy, ux), 250, 9 * (1 + 0.07 * (wave - 1)) * this.dmgF, 0);
        }
      } else if (m.type === T_BOSS) {
        dmgMul = runBoss(this, m, mdt * (m.slowT > 0 ? m.slowF : 1), tgt, ux, uy, d);
      } else if (m.type === T_BOMBER) {
        if (m.fuse > 0) {
          m.fuse -= mdt;
          if (m.fuse <= 0) m.dead = true;
        } else if (d < 75) {
          m.fuse = 0.9;
          this.addHazard(m.x, m.y, 95, 0.9, m.dmg * 1.1, 0, m.id);
        } else {
          m.x += ux * mv;
          m.y += uy * mv;
        }
      } else if (m.type === T_GOLD) {
        let fx = -ux;
        let fy = -uy;
        if (m.x < 140) fx += 1;
        else if (m.x > W - 140) fx -= 1;
        if (m.y < 140) fy += 1;
        else if (m.y > H - 140) fy -= 1;
        const l = Math.sqrt(fx * fx + fy * fy) || 1;
        m.x += (fx / l) * mv;
        m.y += (fy / l) * mv;
      } else if (d > m.r + PLAYER_R) {
        m.x += ux * mv;
        m.y += uy * mv;
      }
      if (m.dead) continue;
      this.pushOut(m, m.r * 0.85, m.speed * mdt * 0.6);

      // Doornen (tank-klassen): aapjes die je aanraken krijgen schade terug.
      if (m.thorn <= 0) {
        for (const p of alive) {
          if (p.st.thorns <= 0) continue;
          const tr = m.r + PLAYER_R + 8;
          if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 >= tr * tr) continue;
          m.thorn = 0.45;
          this.damageMonkey(m, p.st.thorns * 0.4 * p.st.damage, false, p, false);
          break;
        }
        if (m.dead) continue;
      }
      if (m.atk <= 0 && m.dmg > 0 && m.type !== T_BOMBER) {
        for (const p of alive) {
          if (p.inv > 0) continue;
          const rr = m.r + PLAYER_R - 4;
          if ((p.x - m.x) ** 2 + (p.y - m.y) ** 2 < rr * rr) {
            this.hurtPlayer(p, m.dmg * dmgMul);
            m.atk = 0.7;
            break;
          }
        }
      }
    }

    // Aapjes zachtjes uit elkaar duwen zodat ze niet op één hoop liggen (via het raster alleen de buren).
    const n = ms.length;
    if (n > 1) {
      const grid = this.grid;
      const buf = grid.bufA;
      grid.build(ms);
      for (let i = 0; i < n; i++) {
        const a = ms[i];
        const reach = a.r + grid.maxR + 12;
        const cnt = grid.query(a.x - reach, a.y - reach, a.x + reach, a.y + reach, buf);
        for (let k = 0; k < cnt; k++) {
          const j = buf[k];
          if (j <= i) continue;
          const b = ms[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const min = a.r + b.r;
          if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 0.01;
          const push = ((min - d) * 0.5) / d;
          const wa = b.r / (a.r + b.r);
          const wb = a.r / (a.r + b.r);
          a.x -= dx * push * wa * 2;
          a.y -= dy * push * wa * 2;
          b.x += dx * push * wb * 2;
          b.y += dy * push * wb * 2;
        }
      }
    }
    for (const m of ms) {
      m.x = clamp(m.x, -30, W + 30);
      m.y = clamp(m.y, -30, H + 30);
      if (!m.dead) this.pushOut(m, m.r * 0.85);
    }
  }

  damageMonkey(m, dmg, crit, owner, quiet) {
    if (m.dead) return;
    m.hp -= dmg;
    if (owner) owner.damage += dmg;
    if (!quiet) this.events.push(['h', Math.round(m.x), Math.round(m.y - m.r), Math.round(dmg), crit ? 1 : 0]);
    if (m.hp <= 0) this.killMonkey(m, owner);
  }

  killMonkey(m, owner) {
    m.dead = true;
    if (owner) {
      owner.kills++;
      if (owner.alive && owner.st.vamp > 0) owner.hp = Math.min(owner.st.maxHp, owner.hp + owner.st.vamp);
    }
    this.events.push(['k', Math.round(m.x), Math.round(m.y), m.type]);
    this.giveXp(owner, m.xp);
    if (m.type === T_BOMBER && m.fuse > 0) this.hazards = this.hazards.filter((h) => h.src !== m.id);
    if (m.type === T_SPLITTER) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.random();
        this.spawnMonkey(T_MINI, m.x + Math.cos(a) * 22, m.y + Math.sin(a) * 22);
      }
    }
    if (m.type === T_BOSS) {
      this.events.push(['bk', Math.round(m.x), Math.round(m.y), m.boss]);
      for (let i = 0; i < 3; i++) this.dropPickup(m.x + (i - 1) * 50, m.y, i === 0 ? P_HEART : i === 1 ? P_STAR : undefined);
    } else if (m.type === T_GOLD) {
      for (let i = 0; i < 3; i++) this.dropPickup(m.x + (i - 1) * 40, m.y);
    } else if (Math.random() < (0.06 + (owner ? owner.st.luck : 0)) * this.rules.drops) {
      this.dropPickup(m.x, m.y);
    }
  }

  dropPickup(x, y, kind) {
    if (this.pickups.length >= 10) return;
    if (kind === undefined) {
      let r = Math.random() * PICKUP_WEIGHTS.reduce((a, b) => a + b, 0);
      kind = P_HEART;
      for (let i = 0; i < PICKUP_WEIGHTS.length; i++) {
        r -= PICKUP_WEIGHTS[i];
        if (r <= 0) {
          kind = i;
          break;
        }
      }
    }
    const k = { id: this.nextId++, x: clamp(x, 30, W - 30), y: clamp(y, 30, H - 30), kind, life: 18 };
    this.pushOut(k, 14);
    this.pickups.push(k);
  }

  hurtCrate(c, dmg) {
    if (c.dead) return;
    c.hp -= dmg;
    if (c.hp <= 0) {
      c.dead = true;
      this.events.push(['cr', Math.round(c.x), Math.round(c.y)]);
      this.dropPickup(c.x, c.y);
    }
  }

  // Kogel van een aap of baas. kind: 0 kokosnoot, 1 snoep, 2 vuurbal, 3 ijs, 4 ster.
  shoot(x, y, ang, speed, dmg, kind = 0, r = 8) {
    this.ebullets.push({
      id: this.nextId++,
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      dmg,
      kind,
      r,
      sp: speed,
      life: 3.5,
      dead: false,
    });
  }

  ring(x, y, n, speed, dmg, kind, r = 9) {
    const off = Math.random() * Math.PI * 2;
    for (let i = 0; i < n; i++) this.shoot(x, y, off + (i / n) * Math.PI * 2, speed, dmg, kind, r);
  }

  bossBullet(m) {
    return BOSSES[m.boss % BOSSES.length].bullet;
  }

  // Een rode waarschuwingscirkel: na 't' seconden ontploft hij en raakt wie er nog in staat.
  addHazard(x, y, r, t, dmg, fx = 0, src = 0) {
    this.hazards.push({ id: this.nextId++, x, y, r, t, max: t, dmg, fx, src });
  }

  updateHazards(dt) {
    const hz = this.hazards;
    for (const h of hz) {
      if (h.src && this.freeze > 0) continue;
      h.t -= dt;
      if (h.t > 0) continue;
      for (const p of this.list) {
        if (!p.alive) continue;
        const rr = h.r + PLAYER_R * 0.5;
        if ((p.x - h.x) ** 2 + (p.y - h.y) ** 2 < rr * rr) {
          this.hurtPlayer(p, h.dmg);
          if (h.fx === 1) p.slow = 2.5;
        }
      }
      this.events.push(['x', Math.round(h.x), Math.round(h.y), Math.round(h.r), h.fx]);
    }
    let j = 0;
    for (let i = 0; i < hz.length; i++) if (hz[i].t > 0) hz[j++] = hz[i];
    hz.length = j;
  }

  // Raakt de kogel dit aapje? Geeft true terug als de kogel op is.
  bulletHit(b, m, owner) {
    if (m.dead || (b.hit && b.hit.includes(m.id))) return false;
    const rr = m.r + 6;
    if (segDist2(m.x, m.y, b.px, b.py, b.x, b.y) >= rr * rr) return false;
    this.damageMonkey(m, b.dmg, b.crit, owner, false);
    if (m.dead === false) {
      if (b.burn > 0) {
        m.burn = Math.max(m.burn, b.burn);
        m.burnT = 3;
        m.burner = b.owner;
      }
      if (b.frost > 0) {
        m.slowT = 1.5;
        m.slowF = Math.max(0.35, 1 - 0.15 * b.frost);
      }
    }
    if (b.splash > 0) this.splash(b, m, owner);
    if (b.pierce > 0) {
      b.pierce--;
      if (!b.hit) b.hit = [];
      b.hit.push(m.id);
      return false;
    }
    b.dead = true;
    return true;
  }

  // Bananenbom: de aapjes rond de inslag krijgen de helft van de schade.
  splash(b, m, owner) {
    const grid = this.grid;
    const ms = this.monkeys;
    const buf = grid.bufB;
    const cnt = grid.query(m.x - b.splash, m.y - b.splash, m.x + b.splash, m.y + b.splash, buf);
    sortPrefix(buf, cnt);
    for (let k = 0; k < cnt; k++) this.splashOne(b, m, ms[buf[k]], owner);
    for (let j = grid.n; j < ms.length; j++) this.splashOne(b, m, ms[j], owner);
    this.events.push(['e', Math.round(m.x), Math.round(m.y), Math.round(b.splash)]);
  }

  splashOne(b, m, o, owner) {
    if (o === m || o.dead) return;
    if ((o.x - m.x) ** 2 + (o.y - m.y) ** 2 < b.splash * b.splash) this.damageMonkey(o, b.dmg * 0.5, false, owner, true);
  }

  // Helende kogels (healer-klassen) vliegen dwars door maatjes heen en genezen ze onderweg één keer.
  healByBullet(b) {
    for (const q of this.list) {
      if (!q.alive || q.id === b.owner || q.hp >= q.st.maxHp || (b.healed && b.healed.includes(q.id))) continue;
      const rr = PLAYER_R + 8;
      if (segDist2(q.x, q.y, b.px, b.py, b.x, b.y) >= rr * rr) continue;
      q.hp = Math.min(q.st.maxHp, q.hp + b.heal);
      if (!b.healed) b.healed = [];
      b.healed.push(q.id);
      this.events.push(['hl', q.id, Math.round(q.x), Math.round(q.y), Math.round(b.heal)]);
    }
  }

  updateBullets(dt) {
    const bl = this.bullets;
    const grid = this.grid;
    const ms = this.monkeys;
    if (bl.length) grid.build(ms);
    const reach = grid.maxR + 6;
    const buf = grid.bufA;
    for (const b of bl) {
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
      if (b.life <= 0 || b.x < -60 || b.x > W + 60 || b.y < -60 || b.y > H + 60) {
        b.dead = true;
        continue;
      }
      const owner = this.players.get(b.owner) || null;
      const ob = this.segObstacle(b.px, b.py, b.x, b.y, 4);
      if (ob) {
        if (ob.hp !== undefined) {
          this.hurtCrate(ob, b.dmg);
          b.dead = true;
          continue;
        }
        if (b.bounce > 0) {
          const nx = b.px - ob.x;
          const ny = b.py - ob.y;
          const nl = Math.sqrt(nx * nx + ny * ny) || 1;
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
        b.dead = true;
        this.events.push(['o', Math.round(b.x), Math.round(b.y)]);
        continue;
      }
      if (b.heal > 0) this.healByBullet(b);
      // Alleen aapjes in de buurt van het kogelspoor (in lijstvolgorde), plus aapjes die na het bouwen van het raster zijn bijgekomen.
      const cnt = grid.query(
        Math.min(b.px, b.x) - reach, Math.min(b.py, b.y) - reach, Math.max(b.px, b.x) + reach, Math.max(b.py, b.y) + reach, buf,
      );
      sortPrefix(buf, cnt);
      let spent = false;
      for (let k = 0; k < cnt && !spent; k++) spent = this.bulletHit(b, ms[buf[k]], owner);
      for (let j = grid.n; j < ms.length && !spent; j++) spent = this.bulletHit(b, ms[j], owner);
    }
    dropDead(bl);
  }

  updateEnemyBullets(dt) {
    const alive = this.fillAlive(this.aliveBuf);
    for (const b of this.ebullets) {
      const px = b.x;
      const py = b.y;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40) {
        b.dead = true;
        continue;
      }
      if (this.segObstacle(px, py, b.x, b.y, 2)) {
        b.dead = true;
        continue;
      }
      for (const p of alive) {
        if (!p.alive || p.inv > 0 || p.star > 0) continue;
        const rr = PLAYER_R + b.r;
        if ((p.x - b.x) ** 2 + (p.y - b.y) ** 2 < rr * rr) {
          this.hurtPlayer(p, b.dmg);
          b.dead = true;
          break;
        }
      }
    }
    dropDead(this.ebullets);
  }

  applyPickup(k, p) {
    const x = Math.round(k.x);
    const y = Math.round(k.y);
    if (k.kind === P_HEART) {
      p.hp = Math.min(p.st.maxHp, p.hp + p.st.maxHp * 0.2);
    } else if (k.kind === P_STAR) {
      p.star = 6;
    } else if (k.kind === P_RAPID) {
      p.rapid = 8;
    } else if (k.kind === P_FREEZE) {
      this.freeze = 4;
    } else if (k.kind === P_BOMB) {
      for (const m of this.monkeys) {
        if (!m.dead) this.damageMonkey(m, m.type === T_BOSS ? m.maxHp * 0.06 : Math.max(60, m.maxHp * 0.7), false, p, true);
      }
      this.events.push(['bo', x, y]);
    }
    this.events.push(['u', x, y, k.kind]);
  }

  updatePickups(dt) {
    const ks = this.pickups;
    for (const k of ks) {
      k.life -= dt;
      for (const p of this.list) {
        if (!p.alive || (k.kind === P_HEART && p.hp >= p.st.maxHp)) continue;
        const rr = PLAYER_R + 14;
        if ((p.x - k.x) ** 2 + (p.y - k.y) ** 2 < rr * rr) {
          k.life = 0;
          this.applyPickup(k, p);
          break;
        }
      }
    }
    let j = 0;
    for (let i = 0; i < ks.length; i++) if (ks[i].life > 0) ks[j++] = ks[i];
    ks.length = j;
  }

  /* ---------- AI-maatjes ---------- */

  clearLine(ax, ay, bx, by) {
    return !this.segObstacle(ax, ay, bx, by, 6);
  }

  botPick(p) {
    let best = p.choices[0];
    let bs = -1;
    const hurt = p.hp < p.st.maxHp * 0.5;
    for (const id of p.choices) {
      let s = (BOT_LIKES[id] || 1) + Math.random() * 0.8;
      if (hurt && (id === 'hp' || id === 'regen')) s += 1.5;
      if (s > bs) {
        bs = s;
        best = id;
      }
    }
    return best;
  }

  // Een basisklas kiest een bot het liefst die het team nog mist; daarna kiest hij willekeurig in zijn tak.
  botPickClass(p) {
    const opts = p.classOpts;
    if (p.clsTier > 0) return opts[Math.floor(Math.random() * opts.length)];
    const have = {};
    for (const q of this.list) if (q !== p && q.cls) have[lineage(q.cls)[0].id] = (have[lineage(q.cls)[0].id] || 0) + 1;
    let best = opts[0];
    let bs = -Infinity;
    for (const id of opts) {
      const s = -(have[id] || 0) * 2 + Math.random() * 1.5 + (id === 'healer' && !have.healer ? 0.8 : 0);
      if (s > bs) {
        bs = s;
        best = id;
      }
    }
    return best;
  }

  // Dichtbij, gevaarlijke aapjes eerder en liefst met vrij schootsveld.
  botTarget(p) {
    let best = null;
    let bv = Infinity;
    for (const m of this.monkeys) {
      if (m.dead) continue;
      const dx = m.x - p.x;
      const dy = m.y - p.y;
      let v = Math.sqrt(dx * dx + dy * dy) - m.r;
      if (m.type === T_BOSS) v -= 120;
      else if (m.type === T_BOMBER) v -= 140;
      else if (m.type === T_THROWER) v -= 90;
      else if (m.type === T_GOLD) v -= 50;
      if (m.x < 0 || m.x > W || m.y < 0 || m.y > H) v += 400;
      if (v >= bv) continue;
      if (!this.clearLine(p.x, p.y, m.x, m.y)) v += 160;
      if (v < bv) {
        bv = v;
        best = m;
      }
    }
    return best;
  }

  // Een gevallen maatje om te redden: alleen de dichtstbijzijnde bot gaat, en niet als het er te druk is.
  botRescue(p, sk) {
    let body = null;
    let bd = 900 * 900;
    for (const q of this.list) {
      if (q.alive) continue;
      const d2 = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
      if (d2 < bd) {
        bd = d2;
        body = q;
      }
    }
    if (!body) return null;
    for (const o of this.list) {
      if (!o.bot || !o.alive || o === p) continue;
      if ((o.x - body.x) ** 2 + (o.y - body.y) ** 2 < bd) return null;
    }
    let crowd = 0;
    for (const m of this.monkeys) if (!m.dead && (m.x - body.x) ** 2 + (m.y - body.y) ** 2 < 130 * 130) crowd++;
    return crowd <= sk.brave ? body : null;
  }

  // Zet p.input voor deze tik: upgrade kiezen, doelwit zoeken, ontwijken, positie kiezen, richten en schieten.
  botThink(p, dt) {
    const inp = p.input;
    const sk = BOT_SKILLS[p.skill] || BOT_SKILLS[1];
    const ai =
      p.ai ||
      (p.ai = {
        pickT: 0.8, target: null, retarget: 0, rescue: null, react: sk.react, noise: 0, noiseT: 0,
        strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0, tx: 0, ty: 0, tvx: 0, tvy: 0,
        lx: p.x, ly: p.y, stuckT: 0, burst: 0, bx: 0, by: 0, vx: 0, vy: 0,
      });

    if (p.classOpts) {
      ai.pickT -= dt;
      if (ai.pickT <= 0) {
        this.chooseClass(p, this.botPickClass(p));
        ai.pickT = 0.8;
      }
    } else if (p.pending > 0 && p.choices) {
      ai.pickT -= dt;
      if (ai.pickT <= 0) {
        this.chooseUpgrade(p, this.botPick(p));
        ai.pickT = p.pending > 0 ? 0.35 : 0.8;
      }
    } else {
      ai.pickT = 0.8;
    }

    inp.fire = false;
    inp.dx = 0;
    inp.dy = 0;
    if (!p.alive) return;

    const px = p.x;
    const py = p.y;
    ai.retarget -= dt;
    let tgt = ai.target;
    if (this.phase !== 'wave') {
      tgt = ai.target = null;
      ai.rescue = null;
    } else if (!tgt || tgt.dead || ai.retarget <= 0) {
      if (ai.retarget <= 0) {
        ai.retarget = 0.35;
        ai.rescue = this.botRescue(p, sk);
      }
      const next = this.botTarget(p);
      if (next !== tgt) {
        ai.react = tgt && tgt.dead ? sk.react * 0.5 : sk.react;
        ai.tvx = 0;
        ai.tvy = 0;
        if (next) {
          ai.tx = next.x;
          ai.ty = next.y;
        }
      }
      tgt = ai.target = next;
    }

    ai.strafeT -= dt;
    if (ai.strafeT <= 0) {
      ai.strafeT = 0.6 + Math.random();
      ai.strafe = -ai.strafe;
    }
    ai.noiseT -= dt;
    if (ai.noiseT <= 0) {
      ai.noiseT = 0.25;
      ai.noise = (Math.random() - 0.5) * 2 * sk.err;
    }

    ai.vx = 0;
    ai.vy = 0;
    let danger = false;

    // Rode waarschuwingscirkels: er snel uit.
    for (const h of this.hazards) {
      const dx = px - h.x;
      const dy = py - h.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d >= h.r + PLAYER_R + 35) continue;
      if (d > 0.01) {
        ai.vx += (dx / d) * 3 * sk.dodge;
        ai.vy += (dy / d) * 3 * sk.dodge;
      } else {
        ai.vx += ai.strafe * 3 * sk.dodge;
      }
      if (sk.dodge >= 0.7) danger = true;
      if (d < h.r + PLAYER_R * 0.5 && h.t < 0.5 && p.dashCd <= 0 && Math.random() < sk.dash * dt) inp.dash = true;
    }

    // Vijandelijke kogels: opzij stappen als er een op je afkomt, en bij nood rollen.
    for (const b of this.ebullets) {
      const rx = px - b.x;
      const ry = py - b.y;
      if (rx * rx + ry * ry > 260 * 260) continue;
      const sp = b.sp || Math.sqrt(b.vx * b.vx + b.vy * b.vy) || 1;
      const along = (rx * b.vx + ry * b.vy) / sp;
      if (along < 0 || along > sp * 0.6) continue;
      const across = (rx * -b.vy + ry * b.vx) / sp;
      if (Math.abs(across) >= PLAYER_R + b.r + 14) continue;
      const side = Math.abs(across) < 2 ? ai.strafe : across > 0 ? 1 : -1;
      ai.vx += (-b.vy / sp) * side * 4 * sk.dodge;
      ai.vy += (b.vx / sp) * side * 4 * sk.dodge;
      if (along < sp * 0.25 && p.dashCd <= 0 && Math.random() < sk.dash * dt) inp.dash = true;
    }

    // Aapjes die te dichtbij komen: wegduwen (kiten). Bazen en bommenwerpers houden we verder weg.
    // Tanks met veel doornen willen juist dichtbij blijven (alleen voor bazen en bommenwerpers wijken ze).
    const melee = p.st.thorns >= 3;
    let near = 0;
    for (const m of this.monkeys) {
      if (m.dead || m.type === T_GOLD) continue;
      if (melee && m.type !== T_BOSS && m.type !== T_BOMBER) continue;
      const dx = px - m.x;
      const dy = py - m.y;
      const reach = m.type === T_BOSS ? 280 : m.type === T_BOMBER ? 200 : m.type === T_TANK ? 170 : 130;
      const d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach) continue;
      const d = Math.sqrt(d2) || 1;
      const w = (1 - d / reach) * 2.2;
      ai.vx += (dx / d) * w;
      ai.vy += (dy / d) * w;
      if (d < m.r + PLAYER_R + 20) near++;
    }
    if (near >= 3 && p.dashCd <= 0 && Math.random() < sk.dash * dt * 2) inp.dash = true;

    // Waar wil de bot heen: hartjes bij lage HP, een gevallen maatje redden, een cadeautje pakken, anders de juiste afstand houden.
    const lowHp = p.hp < p.st.maxHp * sk.hurt;
    let goal = null;
    let gs = Infinity;
    for (const k of this.pickups) {
      const heart = k.kind === P_HEART;
      if (heart && p.hp >= p.st.maxHp * 0.9) continue;
      const d = Math.sqrt((k.x - px) ** 2 + (k.y - py) ** 2);
      if (d > (heart ? (lowHp ? 900 : 300) : 260)) continue;
      const s = d - (heart && lowHp ? 500 : 0);
      if (s < gs) {
        gs = s;
        goal = k;
      }
    }
    let stop = 0;
    if (!goal && lowHp) {
      for (const z of this.zones) {
        if (z.kind === 1 && (z.x - px) ** 2 + (z.y - py) ** 2 < 700 * 700) {
          goal = z;
          stop = z.r * 0.5;
          break;
        }
      }
    }
    let gw = 1.4;
    // Healers, beschermers en trommelaars blijven bij hun maatjes en gaan naar wie gewond is.
    const aura = p.st.aura;
    if (!goal && aura) {
      let worst = null;
      let wf = 2;
      let nearest = null;
      let nd = Infinity;
      for (const q of this.list) {
        if (q === p || !q.alive) continue;
        const f = q.hp / q.st.maxHp;
        if (f < wf) {
          wf = f;
          worst = q;
        }
        const d2 = (q.x - px) ** 2 + (q.y - py) ** 2;
        if (d2 < nd) {
          nd = d2;
          nearest = q;
        }
      }
      const hurtAlly = aura.heal > 0 && worst && wf < 0.8;
      const mate = hurtAlly ? worst : nearest;
      if (mate) {
        const keep = aura.r * (hurtAlly ? 0.45 : 0.7);
        if ((mate.x - px) ** 2 + (mate.y - py) ** 2 > keep * keep) {
          goal = mate;
          stop = keep;
          gw = 1.1;
        }
      }
    }
    const body = ai.rescue && !ai.rescue.alive ? ai.rescue : null;
    if (body && !(lowHp && goal)) {
      goal = body;
      gw = 2;
      stop = REVIVE_R * 0.5;
    }

    if (!danger) {
      if (goal) {
        if ((goal.x - px) ** 2 + (goal.y - py) ** 2 > stop * stop) steer(ai, px, py, goal.x, goal.y, gw);
      } else if (tgt) {
        const dx = tgt.x - px;
        const dy = tgt.y - py;
        const d = Math.sqrt(dx * dx + dy * dy) || 1;
        const ideal = melee ? 40 : clamp(p.st.range * 0.33, 80, 340) + 30 * p.skill;
        const gap = d - tgt.r;
        const slack = melee ? 8 : 70;
        if (gap > ideal + slack) steer(ai, px, py, tgt.x, tgt.y, 1);
        else if (gap < ideal - 50) steer(ai, px, py, tgt.x, tgt.y, -1.2);
        ai.vx += (-dy / d) * ai.strafe * 0.7;
        ai.vy += (dx / d) * ai.strafe * 0.7;
      } else {
        const hx = W / 2 + (p.slot - 1.5) * 80;
        if ((hx - px) ** 2 + (H / 2 - py) ** 2 > 40 * 40) steer(ai, px, py, hx, H / 2, 0.8);
      }
    }

    // Bomen, rotsen, kratten en de rand van het veld.
    for (const o of this.obstacles) steerAround(ai, px, py, o);
    for (const c of this.crates) if (!c.dead) steerAround(ai, px, py, c);
    if (px < 80) ai.vx += (80 - px) / 80 * 1.5;
    else if (px > W - 80) ai.vx -= (px - (W - 80)) / 80 * 1.5;
    if (py < 80) ai.vy += (80 - py) / 80 * 1.5;
    else if (py > H - 80) ai.vy -= (py - (H - 80)) / 80 * 1.5;

    // Vast gelopen? Even een willekeurige kant op.
    ai.stuckT += dt;
    if (ai.stuckT > 0.6) {
      if (ai.vx * ai.vx + ai.vy * ai.vy > 0.25 && (px - ai.lx) ** 2 + (py - ai.ly) ** 2 < 36) {
        const a = Math.random() * Math.PI * 2;
        ai.burst = 0.4;
        ai.bx = Math.cos(a);
        ai.by = Math.sin(a);
        ai.strafe = -ai.strafe;
      }
      ai.lx = px;
      ai.ly = py;
      ai.stuckT = 0;
    }
    if (ai.burst > 0) {
      ai.burst -= dt;
      ai.vx = ai.bx;
      ai.vy = ai.by;
    }

    const vl = Math.sqrt(ai.vx * ai.vx + ai.vy * ai.vy);
    if (vl > 0.05) {
      const s = sk.speed / Math.max(vl, 1);
      inp.dx = ai.vx * s;
      inp.dy = ai.vy * s;
    }

    // Richten (met voorspellen) en schieten.
    if (tgt) {
      if (dt > 0) {
        ai.tvx += (clamp((tgt.x - ai.tx) / dt, -400, 400) - ai.tvx) * 0.25;
        ai.tvy += (clamp((tgt.y - ai.ty) / dt, -400, 400) - ai.tvy) * 0.25;
      }
      ai.tx = tgt.x;
      ai.ty = tgt.y;
      const bs = p.st.bulletSpeed;
      let ax = tgt.x;
      let ay = tgt.y;
      for (let i = 0; i < 2; i++) {
        const t = Math.sqrt((ax - px) ** 2 + (ay - py) ** 2) / bs;
        ax = tgt.x + ai.tvx * t * sk.lead;
        ay = tgt.y + ai.tvy * t * sk.lead;
      }
      inp.ang = Math.atan2(ay - py, ax - px) + ai.noise;
      ai.react -= dt;
      const dist = Math.sqrt((tgt.x - px) ** 2 + (tgt.y - py) ** 2);
      const onScreen = tgt.x > 0 && tgt.x < W && tgt.y > 0 && tgt.y < H;
      if (ai.react <= 0 && onScreen && dist < p.st.range * 0.89 && this.clearLine(px, py, tgt.x, tgt.y)) inp.fire = true;
    }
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

module.exports = {
  Game, W, H, MAX_PLAYERS, PLAYER_R, UPGRADES, MONKEY_TYPES, BOSSES, DASH_TIME, DASH_SPEED, MUD_SLOW, REVIVE_R, xpNeed,
  RULES, PRESETS, BOT_SKILLS, BOT_NAMES,
};
