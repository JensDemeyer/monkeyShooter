'use strict';

/**
 * De computerspelers (bots). `botThink` draait elke stap voor elke bot en vult zijn `input`
 * in (lopen, richten, schieten, rollen, schil leggen) alsof er een mens aan de knoppen zit.
 * De niveaus (makkelijk/normaal/pittig) staan in rules.js (BOT_SKILLS).
 * Deze methodes worden in game.js aan `Game` gehangen.
 */

const { W, H } = require('./maps');
const { WEAPONS, P_HEART, P_SHIELD, P_WEAPON } = require('./config');
const { BOT_SKILLS } = require('./rules');
const { rand } = require('./util');

module.exports = {
  clearLine(ax, ay, bx, by) {
    return !this.segObstacle(ax, ay, bx, by, 2);
  },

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
  },
};
