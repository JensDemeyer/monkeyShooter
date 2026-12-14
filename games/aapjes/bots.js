'use strict';

/**
 * De AI-maatjes (bots): upgrade en klas kiezen (botPick, botPickClass), een doelwit zoeken (botTarget), een gevallen
 * maatje redden (botRescue) en botThink, dat elke tik p.input invult: ontwijken, kiten, richten met voorspellen en schieten.
 * Het niveau van een bot (BOT_SKILLS) staat in rules.js; het aantal bots en het toevoegen/weghalen in game.js.
 * Mixin: wordt in game.js op Game.prototype gezet, dus `this` is de Game.
 */

const { W, H, PLAYER_R } = require('./world');
const { REVIVE_R, T_TANK, T_THROWER, T_BOSS, T_BOMBER, T_GOLD, P_HEART } = require('./config');
const { BOT_SKILLS, BOT_LIKES } = require('./rules');
const { lineage } = require('./classes');
const { clamp } = require('./util');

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

module.exports = {
  clearLine(ax, ay, bx, by) {
    return !this.segObstacle(ax, ay, bx, by, 6);
  },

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
  },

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
  },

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
  },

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
  },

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
  },
};
