'use strict';

const { W, H, PLAYER_R } = require('./world');

const T_BASIC = 0;
const T_RUNNER = 1;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const rand = (a, b) => a + Math.random() * (b - a);

// Eén baas per wereld. 'bullet' bepaalt het uiterlijk van zijn kogels (0 kokosnoot, 1 snoep, 2 vuurbal, 3 ijs, 4 ster).
const BOSSES = [
  { name: 'Koning Kong', emoji: '🦍', hat: '👑', hue: 0, color: '255,80,80', hpMul: 1, bullet: 0, patterns: ['charge', 'slam', 'radial'] },
  { name: 'Piratenaap Pico', emoji: '🦧', hat: '☠️', hue: 0, color: '255,170,40', hpMul: 1.05, bullet: 0, patterns: ['spread', 'radial', 'summon', 'charge'] },
  { name: 'Snoepkoning Suiker', emoji: '🐵', hat: '🍭', hue: 300, color: '255,90,200', hpMul: 1.1, bullet: 1, patterns: ['spiral', 'spread', 'summon', 'meteors'] },
  { name: 'Magma-aap Brul', emoji: '🦧', hat: '🔥', hue: 345, color: '255,110,30', hpMul: 1.15, bullet: 2, patterns: ['meteors', 'slam', 'spiral', 'charge'] },
  { name: 'IJskoning Brrr', emoji: '🦧', hat: '❄️', hue: 185, color: '110,200,255', hpMul: 1.15, bullet: 3, patterns: ['frost', 'spread', 'teleport', 'summon'] },
  { name: 'Ruimte-aap Zorg', emoji: '🙈', hat: '🛸', hue: 235, color: '170,110,255', hpMul: 1.2, bullet: 4, patterns: ['teleport', 'spiral', 'meteors', 'radial', 'summon'] },
];

const dmgOf = (g, base, m) => base * (1 + 0.07 * (g.wave - 1)) * (1 + 0.1 * (m.phase - 1)) * g.dmgF;

function rest(g, m, extra = 0) {
  m.state = 0;
  m.timer = Math.max(1.1, 2.9 - 0.45 * m.phase) + Math.random() * 0.8 + extra;
}

// 'wind' = hoe lang de baas zich opmaakt (zichtbaar als waarschuwing). begin/fire/tick = wat er gebeurt.
const PATTERNS = {
  charge: {
    wind: 0.7,
    fire(g, m, tgt) {
      const d = Math.sqrt((tgt.x - m.x) ** 2 + (tgt.y - m.y) ** 2) || 1;
      m.cx = (tgt.x - m.x) / d;
      m.cy = (tgt.y - m.y) / d;
      m.state = 2;
      m.timer = 0.8;
    },
  },
  slam: {
    wind: 0.9,
    begin(g, m) {
      g.addHazard(m.x, m.y, 190 + 15 * m.phase, 0.9, dmgOf(g, 16, m));
    },
    fire(g, m) {
      if (m.phase >= 2) g.ring(m.x, m.y, 8 + 2 * m.phase, 240, dmgOf(g, 6, m), g.bossBullet(m));
      rest(g, m);
    },
  },
  radial: {
    wind: 0.7,
    fire(g, m) {
      g.ring(m.x, m.y, 12 + 3 * m.phase, 230, dmgOf(g, 6, m), g.bossBullet(m));
      rest(g, m);
    },
  },
  spread: {
    wind: 0.6,
    fire(g, m) {
      m.state = 3;
      m.chan = 0.45 * (1 + m.phase);
      m.shot = 0;
    },
    tick(g, m, dt, tgt) {
      m.shot -= dt;
      while (m.shot <= 0) {
        m.shot += 0.45;
        const a = Math.atan2(tgt.y - m.y, tgt.x - m.x);
        const n = 3 + 2 * m.phase;
        for (let i = 0; i < n; i++) g.shoot(m.x, m.y, a + (i - (n - 1) / 2) * 0.2, 280, dmgOf(g, 6, m), g.bossBullet(m));
      }
    },
  },
  spiral: {
    wind: 0.6,
    fire(g, m) {
      m.state = 3;
      m.chan = 2.4;
      m.shot = 0;
      m.a0 = Math.random() * Math.PI * 2;
    },
    tick(g, m, dt) {
      m.shot -= dt;
      const arms = 1 + m.phase;
      while (m.shot <= 0) {
        m.shot += 0.1;
        m.a0 += 0.33;
        for (let k = 0; k < arms; k++) g.shoot(m.x, m.y, m.a0 + (k * Math.PI * 2) / arms, 210, dmgOf(g, 5, m), g.bossBullet(m));
      }
    },
  },
  meteors: {
    wind: 0.8,
    fire(g, m, tgt) {
      const alive = g.alivePlayers();
      const n = 3 + 2 * m.phase;
      for (let i = 0; i < n; i++) {
        const t = alive.length ? alive[i % alive.length] : tgt;
        const jitter = i < alive.length ? 0 : 150;
        g.addHazard(clamp(t.x + rand(-jitter, jitter), 60, W - 60), clamp(t.y + rand(-jitter, jitter), 60, H - 60), 80, 1.1 + i * 0.12, dmgOf(g, 14, m));
      }
      g.events.push(['sm', Math.round(m.x), Math.round(m.y)]);
      rest(g, m, 0.6);
    },
  },
  summon: {
    wind: 0.8,
    fire(g, m) {
      const n = 2 + m.phase;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        g.spawnMonkey(i % 2 ? T_RUNNER : T_BASIC, m.x + Math.cos(a) * 80, m.y + Math.sin(a) * 80);
      }
      g.events.push(['sm', Math.round(m.x), Math.round(m.y)]);
      rest(g, m);
    },
  },
  teleport: {
    wind: 0.7,
    begin(g, m, tgt) {
      const a = Math.random() * Math.PI * 2;
      m.tx = clamp(tgt.x + Math.cos(a) * 240, 90, W - 90);
      m.ty = clamp(tgt.y + Math.sin(a) * 240, 90, H - 90);
      g.addHazard(m.tx, m.ty, 130, 1.1, dmgOf(g, 15, m));
    },
    fire(g, m) {
      g.events.push(['tp', Math.round(m.x), Math.round(m.y), Math.round(m.tx), Math.round(m.ty)]);
      m.x = m.tx;
      m.y = m.ty;
      rest(g, m, 0.4);
    },
  },
  frost: {
    wind: 1,
    begin(g, m) {
      g.addHazard(m.x, m.y, 250, 1, dmgOf(g, 11, m), 1);
    },
    fire(g, m) {
      g.ring(m.x, m.y, 16, 200, dmgOf(g, 6, m), g.bossBullet(m));
      rest(g, m);
    },
  },
};

function beginPattern(g, m, tgt, def) {
  if (!m.bag.length) m.bag = def.patterns.slice().sort(() => Math.random() - 0.5);
  m.pat = m.bag.pop();
  const p = PATTERNS[m.pat];
  m.state = 1;
  m.timer = p.wind;
  if (p.begin) p.begin(g, m, tgt);
}

/**
 * Eén tick van de baas-AI. Toestanden: 0 = lopen, 1 = opmaken (waarschuwing), 2 = stormloop, 3 = salvo/spiraal.
 * Geeft de schadevermenigvuldiger voor aanraking terug.
 */
function runBoss(g, m, dt, tgt, ux, uy, d) {
  const def = BOSSES[m.boss % BOSSES.length];
  const frac = m.hp / m.maxHp;
  const phase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
  if (phase > m.phase) {
    m.phase = phase;
    g.events.push(['bp', phase, m.boss]);
    g.ring(m.x, m.y, 14, 220, dmgOf(g, 6, m), def.bullet);
    m.state = 0;
    m.timer = 1.2;
  }
  const sp = m.speed * (1 + 0.12 * (phase - 1));
  m.timer -= dt;
  let dmgMul = 1;

  if (m.state === 0) {
    if (d > m.r + PLAYER_R) {
      m.x += ux * sp * dt;
      m.y += uy * sp * dt;
    }
    if (m.timer <= 0) beginPattern(g, m, tgt, def);
  } else if (m.state === 1) {
    if (m.timer <= 0) PATTERNS[m.pat].fire(g, m, tgt);
  } else if (m.state === 2) {
    m.x += m.cx * sp * 4.2 * dt;
    m.y += m.cy * sp * 4.2 * dt;
    dmgMul = 1.5;
    if (m.timer <= 0) rest(g, m);
  } else {
    m.chan -= dt;
    PATTERNS[m.pat].tick(g, m, dt, tgt);
    if (m.chan <= 0) rest(g, m);
  }
  return dmgMul;
}

module.exports = { BOSSES, runBoss };
