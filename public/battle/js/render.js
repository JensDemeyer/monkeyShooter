'use strict';

/**
 * Tekenen van het speelveld: spelers, pickups, kroon, schillen, kogels en de hele wereld
 * (hpBar, drawPlayer, drawPickup, drawBullets, drawWorld) en de beeldlus (frame).
 */

function hpBar(x, y, w, pct, color) {
  ctx.fillStyle = '#0008';
  ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 7);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * clamp(pct, 0, 1), 5);
}

function drawPlayer(row, x, y, ang, t) {
  const info = roster.get(row[0]) || { name: '?', color: '#fff', slot: 0, bot: false };
  const pr = cfg.world.pr;
  const flags = row[12];
  const star = flags & 2;
  const isMe = row[0] === myId;
  if (!row[5]) return;

  ctx.save();
  if (row[6] && !star && Math.floor(t / 80) % 2) ctx.globalAlpha = 0.5;
  ctx.fillStyle = 'rgba(0,0,0,.2)';
  ctx.beginPath();
  ctx.ellipse(x, y + pr - 1, pr * 1.05, pr * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `${info.color}55`;
  ctx.strokeStyle = isMe ? '#fff' : info.color;
  ctx.lineWidth = isMe ? 5 : 4;
  ctx.beginPath();
  ctx.arc(x, y, pr + 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  if (isMe) {
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, pr + 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (star) {
    ctx.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      ctx.strokeStyle = `hsl(${(i * 45 + t * 0.3) % 360},95%,60%)`;
      ctx.beginPath();
      ctx.arc(x, y, pr + 11, (i * Math.PI) / 4 + t * 0.004, (i * Math.PI) / 4 + t * 0.004 + 0.7);
      ctx.stroke();
    }
  }
  if (flags & 4) {
    ctx.fillStyle = `rgba(255,170,40,${0.28 + 0.12 * Math.sin(t * 0.03)})`;
    ctx.beginPath();
    ctx.arc(x, y, pr + 9, 0, Math.PI * 2);
    ctx.fill();
  }
  if (row[16] > 0) {
    ctx.fillStyle = 'rgba(108,196,255,.22)';
    ctx.strokeStyle = 'rgba(108,196,255,.95)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, pr + 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (flags & 8) {
    ctx.strokeStyle = 'rgba(160,225,255,.95)';
    ctx.lineWidth = 3;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(x, y, pr + 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (flags & 1 && parts.length < 880) parts.push({ x, y, vx: 0, vy: 0, life: 0.25, max: 0.25, c: info.color, s: pr * 1.7, gr: 0, round: true });
  if (flags & 32 && parts.length < 880 && Math.random() < 0.5) parts.push({ x, y: y + 8, vx: 0, vy: 0, life: 0.3, max: 0.3, c: '#fff', s: 6, gr: 0, round: true });
  ctx.restore();

  // het figuurtje zelf (kijkt de kant op waar je richt)
  ctx.save();
  if (row[6] && !star && Math.floor(t / 80) % 2) ctx.globalAlpha = 0.5;
  ctx.translate(x, y - 2);
  if (flags & 16) ctx.rotate(t * 0.02);
  ctx.scale(Math.cos(ang) < 0 ? -1 : 1, 1);
  ctx.drawImage(sprite(cfg.avatars[info.slot]), -26, -27, 52, 52);
  ctx.restore();

  // wapen in de hand
  const wd = weaponOf(row[10]);
  const wx = x + Math.cos(ang) * (pr + 8);
  const wy = y + Math.sin(ang) * (pr + 8) + 2;
  ctx.drawImage(sprite(wd.icon), wx - 14, wy - 14, 28, 28);

  if (flags & 64) {
    const bob = Math.sin(t * 0.008) * 3;
    const grad = ctx.createRadialGradient(x, y - pr - 20, 2, x, y - pr - 20, 30);
    grad.addColorStop(0, 'rgba(255,225,80,.8)');
    grad.addColorStop(1, 'rgba(255,225,80,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y - pr - 20, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(sprite('👑'), x - 17, y - pr - 40 + bob, 34, 34);
  }

  ctx.fillStyle = '#fff';
  ctx.font = '700 14px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#000b';
  ctx.lineWidth = 3;
  const label = `${info.bot ? '🤖 ' : ''}${info.name}`;
  const ny = y - pr - (flags & 64 ? 52 : 17);
  ctx.strokeText(label, x, ny);
  ctx.fillText(label, x, ny);
  hpBar(x, y - pr - (flags & 64 ? 46 : 11), 44, row[4] / 100, row[4] < 30 ? '#ff4d4d' : '#6bdb7a');
  if (isMe && performance.now() - me.bornAt < 8000) {
    const bob = Math.sin(t * 0.008) * 4;
    ctx.fillStyle = '#fff4ad';
    ctx.strokeStyle = '#497c43';
    ctx.lineWidth = 3;
    ctx.font = '900 16px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.strokeText('▼ JIJ', x, ny - 22 + bob);
    ctx.fillText('▼ JIJ', x, ny - 22 + bob);
  }
}

function drawPickup(k, t) {
  const [id, x, y, kind, w] = k;
  const bob = Math.sin(t * 0.006 + id) * 3;
  const pulse = 1 + 0.08 * Math.sin(t * 0.01 + id);
  const col = PICK_GLOW[kind === 5 ? 5 : kind];
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 32);
  glow.addColorStop(0, `rgba(${col},.7)`);
  glow.addColorStop(1, `rgba(${col},0)`);
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.strokeStyle = `rgba(${col},.95)`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, 19 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const icon = kind === 5 ? weaponOf(w).icon : PICK_ICONS[kind];
  ctx.drawImage(sprite(icon), x - 15 * pulse, y - 15 * pulse + bob, 30 * pulse, 30 * pulse);
}

function drawCrownGround(c, t) {
  const [x, y] = c;
  const bob = Math.sin(t * 0.005) * 4;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t * 0.0006);
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    const grad = ctx.createLinearGradient(0, 0, 0, -60);
    grad.addColorStop(0, 'rgba(255,225,80,.5)');
    grad.addColorStop(1, 'rgba(255,225,80,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(0, -62);
    ctx.lineTo(7, 0);
    ctx.fill();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,215,60,.9)';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -t * 0.02;
  ctx.beginPath();
  ctx.arc(x, y, 38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.drawImage(sprite('👑'), x - 24, y - 28 + bob, 48, 48);
}

function drawPeel(e, t) {
  const [id, x, y, owner] = e;
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(x, y + 8, 14, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = colorOf(owner);
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 3;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(x, y, 17 + Math.sin(t * 0.006 + id) * 1.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6 + id);
  ctx.drawImage(sprite('🍌'), -15, -15, 30, 30);
  ctx.restore();
}

const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);
const bulletTmp = [0, 0, 0, 0, 0, 0];
const JUMP2 = 220 * 220; // verder dan dit tussen twee snapshots = teleport (portaal, opstaan): niet laten glijden

/*
 * Kogels vliegen kaarsrecht. Zit een kogel in beide snapshots, dan lopen we er netjes tussen. Is hij pas in de volgende
 * snapshot verschenen, dan wachten we met tekenen tot zijn eerste snapshot aan de beurt is (anders staat hij een paar
 * beelden stil). Is hij net verdwenen, dan vliegt hij door tot waar de server hem weghaalde.
 */
function drawBullets(a, b, alpha, t, rt) {
  const src = b || a;
  for (const r of src.b) {
    const o = a !== src ? a.bm.get(r[0]) : null;
    let x;
    let y;
    if (o) {
      x = lerp(o[1], r[1], alpha);
      y = lerp(o[2], r[2], alpha);
    } else if (rt >= src.ts) {
      const dtSec = Math.min(rt - src.ts, EXTRAP_MAX * 1000) / 1000;
      const sp = cfg.weapons[r[4]].speed;
      x = r[1] + Math.cos(r[3]) * sp * dtSec;
      y = r[2] + Math.sin(r[3]) * sp * dtSec;
    } else {
      continue;
    }
    bulletTmp[0] = r[0];
    bulletTmp[1] = x;
    bulletTmp[2] = y;
    bulletTmp[3] = r[3];
    bulletTmp[4] = r[4];
    bulletTmp[5] = r[5];
    drawBullet(ctx, bulletTmp, colorOf(r[5]), t);
  }
  if (!b || rt >= b.ts) return;
  for (const o of a.b) {
    if (b.bm.has(o[0])) continue;
    const dtSec = clamp(rt - a.ts, 0, b.ts - a.ts) / 1000;
    const sp = cfg.weapons[o[4]].speed;
    bulletTmp[0] = o[0];
    bulletTmp[1] = o[1] + Math.cos(o[3]) * sp * dtSec;
    bulletTmp[2] = o[2] + Math.sin(o[3]) * sp * dtSec;
    bulletTmp[3] = o[3];
    bulletTmp[4] = o[4];
    bulletTmp[5] = o[5];
    drawBullet(ctx, bulletTmp, colorOf(o[5]), t);
  }
}

function drawWorld(a, b, alpha, t, dt, rt) {
  const { w, h } = cfg.world;
  ctx.drawImage(ground, 0, 0);

  const src = b || a;
  for (const z of mapData.zones) drawZone(ctx, z, biome, t);
  for (const hz of src.hz) drawHazard(ctx, hz, t);
  for (const e of src.pl) drawPeel(e, t);
  for (const k of src.k) drawPickup(k, t);
  if (src.cr && !src.cr[2]) drawCrownGround(src.cr, t);

  // Alles wat op de grond staat wordt op diepte gesorteerd: wie lager staat, staat voor.
  const pop = clamp((t - mapAt) / 450, 0, 1);
  const popScale = pop < 1 ? easeOutBack(pop) : 1;
  const items = [];
  for (const o of mapData.obs) items.push({ y: o[2] + o[3] * 0.6, o });
  for (const c of src.c) items.push({ y: c[2] + c[3], c });
  for (const r of src.p) {
    if (r[0] === myId) {
      items.push({ y: me.y + 10, p: r, x: me.x, y0: me.y, ang: me.ang });
      continue;
    }
    let x = r[1];
    let y = r[2];
    let ang = r[3];
    const o = b && a.pm.get(r[0]);
    if (o) {
      if ((o[1] - r[1]) ** 2 + (o[2] - r[2]) ** 2 > JUMP2) {
        if (alpha < 0.5) { x = o[1]; y = o[2]; }
      } else {
        x = lerp(o[1], r[1], alpha);
        y = lerp(o[2], r[2], alpha);
      }
      ang = lerpAngle(o[3], r[3], Math.min(alpha, 1));
    }
    items.push({ y: y + 10, p: r, x, y0: y, ang });
  }
  items.sort((p, q) => p.y - q.y);
  for (const it of items) {
    if (it.o) drawObstacle(ctx, it.o, biome, t, popScale, rockCache.get(it.o));
    else if (it.c) drawCrate(ctx, it.c, biome, t);
    else drawPlayer(it.p, it.x, it.y0, it.ang, t);
  }

  drawBullets(a, b, alpha, t, rt);
  drawAmbient(ctx, ambient, biome, dt, t, w, h);

  for (const g of rings) {
    const f = g.life / g.max;
    ctx.strokeStyle = `rgba(${g.c},${f})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(g.x, g.y, g.r * (1 - f * 0.6), 0, Math.PI * 2);
    ctx.stroke();
    g.life -= dt;
  }
  // Deeltjes: bijwerken, tekenen en weghalen in één ronde (geen splice per deeltje).
  let n = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.gr || 0) * dt;
    const damp = p.gr ? 0.985 : 0.92;
    p.vx *= damp;
    p.vy *= damp;
    p.life -= dt;
    if (p.life <= 0) continue;
    parts[n++] = p;
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
    ctx.fillStyle = p.c;
    if (p.round) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.s / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
  }
  parts.length = n;
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center';
  n = 0;
  for (let i = 0; i < floaters.length; i++) {
    const f = floaters[i];
    f.y -= 45 * dt;
    f.life -= dt;
    if (f.life <= 0) continue;
    floaters[n++] = f;
    ctx.globalAlpha = clamp(f.life / 0.4, 0, 1);
    ctx.font = `800 ${f.size}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.strokeText(f.text, f.x, f.y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  floaters.length = n;
  ctx.globalAlpha = 1;
  n = 0;
  for (let i = 0; i < rings.length; i++) if (rings[i].life > 0) rings[n++] = rings[i];
  rings.length = n;

  if (flash > 0) {
    ctx.fillStyle = `rgba(255,120,80,${flash * 0.2})`;
    ctx.fillRect(0, 0, w, h);
    flash = Math.max(0, flash - dt * 3);
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  resize();

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BIOMES[biome].page;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!joined || !cfg || !snaps.length || offset === null || !ground) return;

  const rt = now - offset - interp;
  const n = snaps.length;
  let i = n - 1;
  while (i > 0 && snaps[i].ts > rt) i--;
  let a;
  let b = null;
  let alpha = 0;
  if (i < n - 1) {
    a = snaps[i];
    b = snaps[i + 1];
    alpha = clamp((rt - a.ts) / (b.ts - a.ts || 1), 0, 1);
  } else if (n >= 2) {
    // De volgende snapshot is er nog niet: we rekenen even door op snelheid in plaats van stil te staan.
    a = snaps[n - 2];
    b = snaps[n - 1];
    const span = b.ts - a.ts || 1;
    alpha = b.pz ? 1 : clamp((rt - a.ts) / span, 1, 1 + (EXTRAP_MAX * 1000) / span);
  } else {
    a = snaps[0];
  }

  for (const s of snaps) {
    if (s.evDone || s.ts > rt) continue;
    s.evDone = true;
    if (rt - s.ts < 1000) for (const ev of s.ev) handleEvent(ev);
  }
  while (snaps.length > 2 && snaps[1].ts < rt - 300) snaps.shift();

  const latest = snaps[snaps.length - 1];
  updateLocal(dt, latest);
  if (now - lastHud > 100) {
    lastHud = now;
    updateHud(latest);
  }

  shake = Math.max(0, shake - dt * 30);
  const sx = (Math.random() - 0.5) * shake;
  const sy = (Math.random() - 0.5) * shake;
  const k = view.dpr * view.s;
  ctx.setTransform(k, 0, 0, k, view.dpr * (view.ox + sx), view.dpr * (view.oy + sy));
  drawWorld(a, b, alpha, now, dt, rt);
}
