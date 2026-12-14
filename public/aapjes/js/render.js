'use strict';

/**
 * Het beeld opbouwen: kogels tekenen (drawShot), de hele wereld per beeld tussen twee snapshots
 * (drawWorld: zones, pickups, op diepte gesorteerde objecten, vijandkogels, effecten) en de beeldlus (frame).
 */

const easeOutBack = (x) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

// Kogelsoorten (r[6]): 0 banaan, 1 helend, 2 sniper, 3 bom, 4 machinegeweer, 5 vlam. r = [id, x, y, hoek, crit, eigenaar, soort]
function drawShot(r, x, y, t) {
  const owner = roster.get(r[5]);
  const crit = r[4];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(r[3]);
  switch (r[6] || 0) {
    case 1: {
      ctx.fillStyle = 'rgba(110,230,154,.3)';
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#6ee69a';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillRect(-4, -1.2, 8, 2.4);
      ctx.fillRect(-1.2, -4, 2.4, 8);
      break;
    }
    case 2: {
      const grad = ctx.createLinearGradient(-46, 0, 6, 0);
      grad.addColorStop(0, 'rgba(137,180,255,0)');
      grad.addColorStop(1, crit ? 'rgba(255,230,120,.95)' : 'rgba(200,225,255,.95)');
      ctx.strokeStyle = grad;
      ctx.lineWidth = crit ? 5 : 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      ctx.lineTo(8, 0);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(8, 0, 2.6, 0, TAU);
      ctx.fill();
      break;
    }
    case 3: {
      ctx.fillStyle = owner ? owner.color : '#fff';
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.ellipse(-12, 0, 13, 4, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#2d2d38';
      ctx.strokeStyle = crit ? '#ffb300' : '#000a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = Math.floor(t / 70 + r[0]) % 2 ? '#ffd43b' : '#ff7a2a';
      ctx.beginPath();
      ctx.arc(-7, -5, 2.6, 0, TAU);
      ctx.fill();
      break;
    }
    case 4: {
      ctx.fillStyle = owner ? owner.color : '#fff';
      ctx.globalAlpha = 0.35;
      ctx.fillRect(-12, -1.2, 12, 2.4);
      ctx.globalAlpha = 1;
      ctx.fillStyle = crit ? '#fff' : '#ffd24a';
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 3, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case 5: {
      const f = 1 + 0.25 * Math.sin(t * 0.05 + r[0]);
      ctx.fillStyle = 'rgba(255,110,30,.5)';
      ctx.beginPath();
      ctx.ellipse(-4, 0, 14 * f, 8 * f, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,200,60,.85)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 8 * f, 5 * f, 0, 0, TAU);
      ctx.fill();
      break;
    }
    default: {
      ctx.fillStyle = owner ? owner.color : '#fff';
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.ellipse(-13, 0, 15, 3.2, 0, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = crit ? '#ffb300' : '#ffe135';
      ctx.strokeStyle = '#7a5b00';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, 10, 4.5, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}
const PICKUP_SPRITES = ['❤️', '⭐', '💣', '❄️', '⚡'];
const PICKUP_GLOW = ['255,107,129', '255,212,59', '255,160,60', '140,210,255', '255,200,60'];
const JUMP2 = 220 * 220; // verder dan dit tussen twee snapshots = teleport (opstaan na een golf): niet laten glijden
const ebTmp = [0, 0, 0, 0, 0];
const shotBuf = [];

/*
 * Alles wat beweegt loopt tussen twee snapshots (a en b). Iets dat net is verschenen wachten we af tot zijn eerste snapshot
 * aan de beurt is (anders staat het een paar beelden stil), iets dat net is verdwenen blijft tot b op zijn laatste plek staan.
 */
function drawWorld(a, b, alpha, t, dt, rt) {
  const { w, h } = cfg.world;
  ctx.drawImage(ground, 0, 0);

  const src = b || a;
  for (const z of mapData.zones) drawZone(ctx, z, biome, t);
  for (const hz of src.hz || []) drawHazard(ctx, hz, t);

  for (const k of src.k) {
    const kind = k[3] || 0;
    const bob = Math.sin(t * 0.006 + k[0]) * 3;
    const pulse = 1 + 0.08 * Math.sin(t * 0.01 + k[0]);
    const glow = ctx.createRadialGradient(k[1], k[2], 2, k[1], k[2], 28);
    glow.addColorStop(0, `rgba(${PICKUP_GLOW[kind]},.65)`);
    glow.addColorStop(1, `rgba(${PICKUP_GLOW[kind]},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(k[1], k[2], 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(sprite(PICKUP_SPRITES[kind]), k[1] - 17 * pulse, k[2] - 17 * pulse + bob, 34 * pulse, 34 * pulse);
  }

  // Alles wat op de grond staat wordt op diepte gesorteerd: wie lager staat, staat voor.
  const pop = clamp((t - mapAt) / 450, 0, 1);
  const popScale = pop < 1 ? easeOutBack(pop) : 1;
  const items = [];
  for (const o of mapData.obs) items.push({ y: o[2] + o[3] * 0.6, o });
  for (const c of src.c || []) items.push({ y: c[2] + c[3], c });
  const paired = a !== src;
  for (const r of src.m) {
    const o = paired ? a.mm.get(r[0]) : null;
    let x = r[2];
    let y = r[3];
    if (o) {
      x = lerp(o[2], r[2], alpha);
      y = lerp(o[3], r[3], alpha);
    } else if (paired && rt < src.ts) {
      continue;
    }
    items.push({ y: y + cfg.mtypes[r[1]].r * 0.5, m: r, x, y });
  }
  if (paired && rt < b.ts) {
    for (const o of a.m) if (!b.mm.has(o[0])) items.push({ y: o[3] + cfg.mtypes[o[1]].r * 0.5, m: o, x: o[2], y: o[3] });
  }
  for (const r of src.p) {
    if (r[0] === myId) {
      items.push({ y: me.y + 10, p: r, x: me.x, y0: me.y, ang: me.ang });
      continue;
    }
    let x = r[1];
    let y = r[2];
    let ang = r[3];
    const o = paired && a.pm.get(r[0]);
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
    else if (it.m) drawMonkey(it.m, it.x, it.y, t);
    else drawPlayer(it.p, it.x, it.y0, it.ang, t);
  }

  for (const e of src.e) {
    const o = paired ? a.em.get(e[0]) : null;
    if (o) {
      ebTmp[0] = e[0];
      ebTmp[1] = lerp(o[1], e[1], alpha);
      ebTmp[2] = lerp(o[2], e[2], alpha);
      ebTmp[3] = e[3];
      ebTmp[4] = e[4];
      drawEBullet(ctx, ebTmp, t);
    } else if (!paired || rt >= src.ts) {
      drawEBullet(ctx, e, t);
    }
  }
  if (paired && rt < b.ts) for (const o of a.e) if (!b.em.has(o[0])) drawEBullet(ctx, o, t);

  const shots = shotBuf;
  shots.length = 0;
  for (const r of src.b) {
    const o = paired ? a.bm.get(r[0]) : null;
    if (o) shots.push(r, lerp(o[1], r[1], alpha), lerp(o[2], r[2], alpha));
    else if (!paired || rt >= src.ts) shots.push(r, r[1], r[2]);
  }
  if (paired && rt < b.ts) for (const o of a.b) if (!b.bm.has(o[0])) shots.push(o, o[1], o[2]);
  for (let i = 0; i < shots.length; i += 3) drawShot(shots[i], shots[i + 1], shots[i + 2], t);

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
    ctx.font = `800 ${f.size}px "Segoe UI", sans-serif`;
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
  } else if (flash < 0) {
    ctx.fillStyle = `rgba(140,210,255,${-flash * 0.28})`;
    ctx.fillRect(0, 0, w, h);
    flash = Math.min(0, flash + dt * 2);
  }
  if (bombFlash > 0) {
    ctx.fillStyle = `rgba(255,240,170,${bombFlash * 0.55})`;
    ctx.fillRect(0, 0, w, h);
    bombFlash = Math.max(0, bombFlash - dt * 2.5);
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
  if (!joined || !cfg || !snaps.length || offset === null || !bg) return;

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
  comboT -= dt;
  if (comboT <= 0) combo = 0;
  const comboEl = $('combo');
  if (combo >= 4) {
    const text = `🔥 ${combo}× combo!`;
    if (comboEl.textContent !== text) {
      comboEl.textContent = text;
      comboEl.classList.remove('show');
      void comboEl.offsetWidth;
      comboEl.classList.add('show');
    }
  } else if (comboEl.textContent) {
    comboEl.textContent = '';
    comboEl.classList.remove('show');
  }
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
