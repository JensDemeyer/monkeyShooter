'use strict';

/**
 * Hoe spelers zich door de arena bewegen: lopen, rollen, uitglijden, portalen, botsen tegen
 * obstakels en elkaar, zones (modder/genezing/boost) en opstaan op een spawnplek.
 * `updatePlayers` draait elke stap voor alle spelers (en laat bots eerst nadenken).
 * Deze methodes worden in game.js aan `Game` gehangen.
 */

const { W, H, PLAYER_R, SPAWNS } = require('./maps');
const {
  SPAWN_PROTECTION, MAX_HP, BASE_SPEED, DASH_TIME, DASH_SPEED, DASH_CD, MUD_SLOW, BOOST_MUL, WEAPONS,
} = require('./config');
const { clamp, round, segDist2 } = require('./util');

module.exports = {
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
  },

  pushOut(o, r) {
    let hit = false;
    for (const ob of this.obstacles) if (this.pushFrom(o, r, ob)) hit = true;
    for (const c of this.crates) if (!c.dead && this.pushFrom(o, r, c)) hit = true;
    return hit;
  },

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
  },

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
  },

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
  },

  spawnPlayer(p) {
    const s = this.pickSpawn(p);
    this.resetCombat(p);
    p.x = s[0];
    p.y = s[1];
    p.inv = SPAWN_PROTECTION;
    p.ang = Math.atan2(H / 2 - s[1], W / 2 - s[0]);
    this.events.push(['rs', p.id, round(p.x), round(p.y)]);
  },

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
  },
};
