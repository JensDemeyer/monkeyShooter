'use strict';

const { W, H, PLAYER_R, generateMap, biomeOf } = require('./world');
const { BOSSES, runBoss } = require('./bosses');

const MAX_PLAYERS = 4;
const MAX_ALIVE = 140;
const DASH_TIME = 0.2;
const DASH_SPEED = 760;
const MUD_SLOW = 0.55;
const REVIVE_R = 70;
const REVIVE_TIME = 2;
const HEAL_ZONE_HPS = 6;
const START_TIME = 5;
const BREAK_TIME = 7;
const OVER_TIME = 12;
const COLORS = ['#ff5a5a', '#4da6ff', '#5ee07f', '#ffd43b'];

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

function computeStats(ups) {
  const g = (k) => ups[k] || 0;
  return {
    damage: 10 * (1 + 0.2 * g('damage')),
    fireRate: 3 * (1 + 0.15 * g('firerate')),
    bullets: 1 + g('multishot'),
    pierce: g('pierce'),
    splash: 45 * g('splash'),
    crit: 0.08 * g('crit'),
    bulletSpeed: 650 * (1 + 0.12 * g('range')),
    speed: 220 * (1 + 0.08 * g('speed')),
    maxHp: 100 + 25 * g('hp'),
    regen: g('regen'),
    bounce: g('bounce'),
    burn: 5 * g('burn'),
    frost: g('frost'),
    vamp: 2 * g('vamp'),
    dashCd: 2.6 * Math.pow(0.85, g('dash')),
    luck: 0.02 * g('luck'),
  };
}

class Game {
  constructor() {
    this.players = new Map();
    this.nextId = 1;
    this.best = 0;
    this.time = 0;
    this.events = [];
    this.mapVersion = 0;
    this.mapDirty = false;
    this.freeze = 0;
    this.resetState();
    this.phase = 'idle';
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
    this.wave = 0;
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
    for (const p of this.players.values()) this.resetPlayer(p);
    this.buildMap(1);
  }

  resetPlayer(p) {
    p.level = 1;
    p.xp = 0;
    p.pending = 0;
    p.ups = {};
    p.kills = 0;
    p.damage = 0;
    p.choices = null;
    p.st = computeStats(p.ups);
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
    p.x = W / 2 + (p.slot - 1.5) * 80;
    p.y = H / 2;
    p.dirty = true;
  }

  addPlayer(name) {
    if (this.players.size >= MAX_PLAYERS) return null;
    const used = new Set([...this.players.values()].map((p) => p.slot));
    let slot = 0;
    while (used.has(slot)) slot++;
    const p = {
      id: this.nextId++,
      name,
      slot,
      color: COLORS[slot],
      input: { dx: 0, dy: 0, fire: false, ang: 0, dash: false },
      ang: 0,
    };
    const others = [...this.players.values()];
    this.players.set(p.id, p);
    if (this.phase === 'idle') {
      this.resetState();
    } else {
      this.resetPlayer(p);
      if (this.wave > 0 && others.length) {
        const avg = Math.round(others.reduce((s, o) => s + o.level, 0) / others.length);
        p.level = Math.max(1, avg);
        p.pending = p.level - 1;
        this.rollChoices(p);
      }
    }
    return p;
  }

  removePlayer(id) {
    this.players.delete(id);
    if (this.players.size === 0) {
      this.phase = 'idle';
      this.monkeys = [];
      this.bullets = [];
      this.ebullets = [];
      this.pickups = [];
      this.hazards = [];
      this.events = [];
    }
  }

  roster() {
    return [...this.players.values()].map((p) => ({ id: p.id, name: p.name, color: p.color }));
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
    p.st = computeStats(p.ups);
    if (id === 'hp' && p.alive) p.hp = Math.min(p.st.maxHp, p.hp + 25);
    p.pending--;
    p.choices = null;
    if (p.pending > 0) this.rollChoices(p);
    p.dirty = true;
  }

  giveXp(killer, amount) {
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      p.xp += p === killer ? amount : amount * 0.5;
      while (p.xp >= xpNeed(p.level)) {
        p.xp -= xpNeed(p.level);
        p.level++;
        p.pending++;
        p.dirty = true;
        this.events.push(['l', p.id, Math.round(p.x), Math.round(p.y)]);
      }
      if (p.pending > 0 && !p.choices) this.rollChoices(p);
    }
  }

  alivePlayers() {
    const out = [];
    for (const p of this.players.values()) if (p.alive) out.push(p);
    return out;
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
      this.monkeys = this.monkeys.filter((m) => !m.dead);
      this.crates = this.crates.filter((c) => !c.dead);
      if (this.alivePlayers().length === 0) {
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
    const scale = 0.65 + 0.35 * pc;
    const count = Math.round((6 + 3.6 * (w - 1)) * scale);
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
    this.timer = BREAK_TIME;
    this.ebullets = [];
    this.bullets = [];
    this.hazards = [];
    this.freeze = 0;
    for (const p of this.players.values()) {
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
      dmg: t.dmg * dmgScale,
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
      ttl: type === T_GOLD ? 14 : undefined,
      dead: false,
    });
  }

  updatePlayers(dt) {
    for (const p of this.players.values()) {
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
      const len = Math.hypot(dx, dy);
      if (len > 1) {
        dx /= len;
        dy /= len;
      }

      if (p.input.dash) {
        p.input.dash = false;
        if (p.dashCd <= 0 && p.dashT <= 0) {
          const l = Math.hypot(dx, dy);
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
        p.cd += 1 / (st.fireRate * (p.rapid > 0 ? 1.8 : 1));
        this.fire(p);
      }
    }
  }

  // Een gevallen speler wordt weer opgetild als een maatje er even naast staat.
  updateGhost(p, dt) {
    if (this.phase !== 'wave') return;
    let helped = false;
    for (const q of this.players.values()) {
      if (q.alive && (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < REVIVE_R * REVIVE_R) {
        helped = true;
        break;
      }
    }
    p.rev = helped ? p.rev + dt / REVIVE_TIME : Math.max(0, p.rev - dt / 1.5);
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
    let hit = false;
    for (const ob of this.obstacles) if (this.pushFrom(o, r, ob, slide)) hit = true;
    for (const c of this.crates) if (!c.dead && this.pushFrom(o, r, c, slide)) hit = true;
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

  fire(p) {
    const st = p.st;
    const n = st.bullets;
    for (let i = 0; i < n; i++) {
      const a = p.ang + (i - (n - 1) / 2) * 0.16;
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
        life: 0.9,
        pierce: st.pierce,
        splash: st.splash,
        bounce: st.bounce,
        burn: st.burn,
        frost: st.frost,
        owner: p.id,
        hit: null,
        dead: false,
      });
    }
  }

  hurtPlayer(p, dmg) {
    if (!p.alive || p.inv > 0 || p.star > 0) return;
    p.hp -= dmg;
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
    const alive = this.alivePlayers();
    const ms = this.monkeys;
    const wave = this.wave;

    for (const m of ms) {
      if (m.dead) continue;
      m.atk -= dt;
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
      const d = Math.hypot(dx, dy) || 1;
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
          this.shoot(m.x, m.y, Math.atan2(uy, ux), 250, 9 * (1 + 0.07 * (wave - 1)), 0);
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
        const l = Math.hypot(fx, fy) || 1;
        m.x += (fx / l) * mv;
        m.y += (fy / l) * mv;
      } else if (d > m.r + PLAYER_R) {
        m.x += ux * mv;
        m.y += uy * mv;
      }
      if (m.dead) continue;
      this.pushOut(m, m.r * 0.85, m.speed * mdt * 0.6);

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

    // Aapjes zachtjes uit elkaar duwen zodat ze niet op één hoop liggen.
    for (let i = 0; i < ms.length; i++) {
      const a = ms[i];
      for (let j = i + 1; j < ms.length; j++) {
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
    } else if (Math.random() < 0.06 + (owner ? owner.st.luck : 0)) {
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
    for (const h of this.hazards) {
      if (h.src && this.freeze > 0) continue;
      h.t -= dt;
      if (h.t > 0) continue;
      for (const p of this.players.values()) {
        if (!p.alive) continue;
        const rr = h.r + PLAYER_R * 0.5;
        if ((p.x - h.x) ** 2 + (p.y - h.y) ** 2 < rr * rr) {
          this.hurtPlayer(p, h.dmg);
          if (h.fx === 1) p.slow = 2.5;
        }
      }
      this.events.push(['x', Math.round(h.x), Math.round(h.y), Math.round(h.r), h.fx]);
    }
    this.hazards = this.hazards.filter((h) => h.t > 0);
  }

  updateBullets(dt) {
    const byId = this.players;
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
      if (b.life <= 0 || b.x < -60 || b.x > W + 60 || b.y < -60 || b.y > H + 60) {
        b.dead = true;
        continue;
      }
      const owner = byId.get(b.owner) || null;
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
        b.dead = true;
        this.events.push(['o', Math.round(b.x), Math.round(b.y)]);
        continue;
      }
      for (const m of this.monkeys) {
        if (m.dead || (b.hit && b.hit.includes(m.id))) continue;
        const rr = m.r + 6;
        if (segDist2(m.x, m.y, b.px, b.py, b.x, b.y) >= rr * rr) continue;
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
        if (b.splash > 0) {
          const r2 = b.splash * b.splash;
          for (const o of this.monkeys) {
            if (o === m || o.dead) continue;
            if ((o.x - m.x) ** 2 + (o.y - m.y) ** 2 < r2) this.damageMonkey(o, b.dmg * 0.5, false, owner, true);
          }
          this.events.push(['e', Math.round(m.x), Math.round(m.y), Math.round(b.splash)]);
        }
        if (b.pierce > 0) {
          b.pierce--;
          if (!b.hit) b.hit = [];
          b.hit.push(m.id);
        } else {
          b.dead = true;
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  updateEnemyBullets(dt) {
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
      for (const p of this.players.values()) {
        if (!p.alive || p.inv > 0 || p.star > 0) continue;
        const rr = PLAYER_R + b.r;
        if ((p.x - b.x) ** 2 + (p.y - b.y) ** 2 < rr * rr) {
          this.hurtPlayer(p, b.dmg);
          b.dead = true;
          break;
        }
      }
    }
    this.ebullets = this.ebullets.filter((b) => !b.dead);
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
    for (const k of this.pickups) {
      k.life -= dt;
      for (const p of this.players.values()) {
        if (!p.alive || (k.kind === P_HEART && p.hp >= p.st.maxHp)) continue;
        const rr = PLAYER_R + 14;
        if ((p.x - k.x) ** 2 + (p.y - k.y) ** 2 < rr * rr) {
          k.life = 0;
          this.applyPickup(k, p);
          break;
        }
      }
    }
    this.pickups = this.pickups.filter((k) => k.life > 0);
  }

  meInfo(p) {
    const st = p.st;
    return {
      t: 'me',
      ups: p.ups,
      pending: p.pending,
      choices: p.choices || [],
      speed: st.speed,
      dashCd: st.dashCd,
      stats: {
        damage: Math.round(st.damage * 10) / 10,
        fireRate: Math.round(st.fireRate * 10) / 10,
        bullets: st.bullets,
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
      p: [...this.players.values()].map((p) => [
        p.id, r(p.x), r(p.y), Math.round(p.ang * 100) / 100, r(p.hp), p.st.maxHp,
        p.alive ? 1 : 0, p.inv > 0 ? 1 : 0, p.level, r(p.xp), xpNeed(p.level), p.pending, p.kills, r(p.damage),
        // 14: vlaggen (1 rol, 2 ster, 4 turbo, 8 vertraagd), 15: rol klaar in %, 16: redden in %, 17/18: resterende ster/turbo in 0,1s
        (p.dashT > 0 ? 1 : 0) | (p.star > 0 ? 2 : 0) | (p.rapid > 0 ? 4 : 0) | (p.slow > 0 ? 8 : 0),
        r(100 * (1 - clamp(p.dashCd / p.st.dashCd, 0, 1))),
        r(p.rev * 100),
        r(Math.max(0, p.star) * 10),
        r(Math.max(0, p.rapid) * 10),
      ]),
      // 6: vlaggen (1 brandend, 2 bevroren/vertraagd, 4 lont brandt), 7: soort baas
      m: this.monkeys.map((m) => [
        m.id, m.type, r(m.x), r(m.y), Math.max(1, Math.ceil((m.hp / m.maxHp) * 100)), m.state,
        (m.burnT > 0 ? 1 : 0) | (m.slowT > 0 || this.freeze > 0 ? 2 : 0) | (m.fuse > 0 ? 4 : 0),
        m.boss,
      ]),
      b: this.bullets.map((b) => [b.id, r(b.x), r(b.y), Math.round(b.ang * 100) / 100, b.crit ? 1 : 0, b.owner]),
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
  Game, W, H, MAX_PLAYERS, PLAYER_R, UPGRADES, MONKEY_TYPES, BOSSES, DASH_TIME, DASH_SPEED, MUD_SLOW, xpNeed,
};
