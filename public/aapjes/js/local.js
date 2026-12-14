'use strict';

/**
 * De eigen speler lokaal voorspellen en het scherm indelen: vertraging in modder (zoneSlow), botsing met
 * bomen en rotsen (pushOutLocal), rollen (queueDash), de venster-indeling (resize, toWorld), de beweging
 * uit toetsen of stick (getMove), automatisch richten (aimAtNearest) en de voorspelling zelf (updateLocal).
 */

function zoneSlow(x, y) {
  for (const z of mapData.zones) {
    if (z[0] === 0 && (x - z[1]) ** 2 + (y - z[2]) ** 2 < z[3] * z[3]) return cfg.world.mud;
  }
  return 1;
}

// Dezelfde botsing als op de server, zodat je niet door bomen en rotsen heen kunt lopen.
function pushOutLocal(o, r, latest) {
  const push = (ox, oy, or) => {
    const dx = o.x - ox;
    const dy = o.y - oy;
    const min = r + or;
    const d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2) || 0.01;
    o.x = ox + (dx / d) * min;
    o.y = oy + (dy / d) * min;
  };
  for (const ob of mapData.obs) push(ob[1], ob[2], ob[3]);
  for (const c of latest.c || []) push(c[1], c[2], c[3]);
  o.x = clamp(o.x, r, cfg.world.w - r);
  o.y = clamp(o.y, r, cfg.world.h - r);
}

function queueDash() {
  if (!joined || !me.alive) return;
  dashQueued = true;
  dashSend = true;
}

let layoutW = 0;
let layoutH = 0;
let layoutDpr = 0;
let layoutWorld = null;

// De indeling hoeft alleen opnieuw te worden berekend als het venster verandert (niet elk beeld).
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2); // een hogere dichtheid kost veel vulsnelheid en ziet niemand
  if (layoutW === innerWidth && layoutH === innerHeight && layoutDpr === dpr && layoutWorld === cfg) return;
  layoutW = innerWidth;
  layoutH = innerHeight;
  layoutDpr = dpr;
  layoutWorld = cfg;
  const cw = Math.floor(innerWidth * dpr);
  const ch = Math.floor(innerHeight * dpr);
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  const W = cfg ? cfg.world.w : 1600;
  const H = cfg ? cfg.world.h : 900;
  view.dpr = dpr;
  view.s = Math.min(innerWidth / W, innerHeight / H);
  view.ox = (innerWidth - W * view.s) / 2;
  view.oy = (innerHeight - H * view.s) / 2;
}

function toWorld(cx, cy) {
  return { x: (cx - view.ox) / view.s, y: (cy - view.oy) / view.s };
}

function getMove() {
  const dx = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0) + touchMove.dx;
  const dy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0) + touchMove.dy;
  return { dx, dy };
}

function aimAtNearest(latest) {
  const monkeys = latest && latest.m;
  if (!monkeys || !monkeys.length) return null;
  let target = monkeys[0];
  let best = Infinity;
  for (const monkey of monkeys) {
    const distance = (monkey[2] - me.x) ** 2 + (monkey[3] - me.y) ** 2;
    if (distance < best) {
      best = distance;
      target = monkey;
    }
  }
  return Math.atan2(target[3] - me.y, target[2] - me.x);
}

function updateLocal(dt, latest) {
  const row = latest.pm.get(myId);
  if (!row) return;
  const sx = row[1];
  const sy = row[2];
  if (!row[6]) {
    me.x = sx;
    me.y = sy;
    me.alive = false;
    return;
  }
  if (!me.alive || !me.init) {
    me.x = sx;
    me.y = sy;
    me.alive = true;
    me.init = true;
  }
  const pr = cfg.world.pr;
  const nowMs = performance.now();
  me.flags = row[14] || 0;
  if (nowMs > me.dashLock) me.dashPct = row[15];
  // Rollen voorspellen we zelf met dezelfde regels als de server, zodat het meteen reageert.
  if (dashQueued) {
    dashQueued = false;
    if (me.dashT <= 0 && me.dashPct >= 100) {
      const m = getMove();
      const l = Math.hypot(m.dx, m.dy);
      me.ddx = l > 0.1 ? m.dx / l : Math.cos(me.ang);
      me.ddy = l > 0.1 ? m.dy / l : Math.sin(me.ang);
      me.dashT = cfg.world.dashTime;
      me.dashLock = nowMs + 450;
      me.dashPct = 0;
    }
  }
  let vx;
  let vy;
  if (me.dashT > 0) {
    me.dashT -= dt;
    vx = me.ddx * cfg.world.dashSpeed;
    vy = me.ddy * cfg.world.dashSpeed;
  } else {
    let { dx, dy } = getMove();
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    const sp = me.speed * zoneSlow(me.x, me.y) * (me.flags & 8 ? 0.6 : 1);
    vx = dx * sp;
    vy = dy * sp;
  }
  me.x = clamp(me.x + vx * dt, pr, cfg.world.w - pr);
  me.y = clamp(me.y + vy * dt, pr, cfg.world.h - pr);
  pushOutLocal(me, pr, latest);
  const ex = sx - me.x;
  const ey = sy - me.y;
  const e = Math.hypot(ex, ey);
  if (e > 150) { me.x = sx; me.y = sy; }
  else if (e > 30 && me.dashT <= 0) {
    const k = Math.min(1, dt * 5);
    me.x += ex * k;
    me.y += ey * k;
  }
  if (touchFiring) {
    const angle = aimAtNearest(latest);
    if (angle !== null) me.ang = angle;
  } else if (!touchMove.active) {
    const w = toWorld(pointer.cx, pointer.cy);
    me.ang = Math.atan2(w.y - me.y, w.x - me.x);
  }
}
