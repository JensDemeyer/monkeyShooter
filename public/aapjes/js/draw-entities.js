'use strict';

/**
 * Spelers en aapjes tekenen: de gezondheidsbalk (hpBar), aapjes en bazen (drawMonkey), en voor spelers de
 * aura (drawAura), doornen (drawSpikes), het wapen in de hand (drawHeld) en de speler zelf (drawPlayer).
 */

function hpBar(x, y, w, pct, color) {
  ctx.fillStyle = '#0008';
  ctx.fillRect(x - w / 2, y, w, 5);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, y, w * clamp(pct, 0, 1), 5);
}

function drawMonkey(r, x, y, t) {
  const kind = r[1];
  const type = cfg.mtypes[kind];
  const flags = r[6] || 0;
  const isBoss = kind === 4;
  const def = isBoss && cfg.bosses ? cfg.bosses[r[7] % cfg.bosses.length] : null;
  const hue = def ? def.hue : kind === 8 ? 0 : BIOMES[biome].hue;
  const emoji = def ? def.emoji : type.emoji;
  const size = type.r * (isBoss ? 2.7 : 2.5);
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath();
  ctx.ellipse(0, type.r * 0.8, type.r * 0.9, type.r * 0.35, 0, 0, Math.PI * 2);
  ctx.fill();
  if (def) {
    const glow = r[5] === 1 ? 0.5 + 0.3 * Math.sin(t * 0.04) : r[5] === 2 ? 0.55 : r[5] === 3 ? 0.4 + 0.2 * Math.sin(t * 0.02) : 0.2;
    const grad = ctx.createRadialGradient(0, 0, type.r * 0.5, 0, 0, type.r + 28);
    grad.addColorStop(0, `rgba(${def.color},${glow})`);
    grad.addColorStop(1, `rgba(${def.color},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, type.r + 28, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 8) {
    const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
    grad.addColorStop(0, 'rgba(255,225,53,.75)');
    grad.addColorStop(1, 'rgba(255,225,53,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 38, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 7 && flags & 4) {
    ctx.fillStyle = Math.floor(t / 90) % 2 ? 'rgba(255,60,60,.5)' : 'rgba(255,200,60,.4)';
    ctx.beginPath();
    ctx.arc(0, 0, type.r + 10, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(0, -Math.abs(Math.sin(t * 0.008 + r[0])) * (isBoss ? 2 : 3));
  ctx.rotate(Math.sin(t * 0.012 + r[0]) * 0.12);
  ctx.drawImage(sprite(emoji, hue), -size / 2, -size / 2, size, size);
  if (def) ctx.drawImage(sprite(def.hat), -size * 0.3, -size * 0.92, size * 0.6, size * 0.6);
  else if (kind === 7) ctx.drawImage(sprite('💣'), -size * 0.15, -size * 0.85, size * 0.45, size * 0.45);
  else if (kind === 8) {
    ctx.drawImage(sprite('✨'), -size * 0.55 + Math.sin(t * 0.01) * 4, -size * 0.7, size * 0.5, size * 0.5);
    ctx.drawImage(sprite('👑'), -size * 0.28, -size * 0.8, size * 0.56, size * 0.56);
  }
  ctx.restore();
  if (flags & 2) {
    ctx.fillStyle = 'rgba(150,220,255,.4)';
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, type.r + 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  if (flags & 1) ctx.drawImage(sprite('🔥'), x - 9, y - type.r - 24 + Math.sin(t * 0.02) * 2, 18, 18);
  if (def && r[5] === 1) ctx.drawImage(sprite('❗'), x - 15, y - type.r - 62, 30, 30);
  if (r[4] < 100 && !isBoss) hpBar(x, y - type.r - 10, Math.max(24, type.r * 1.6), r[4] / 100, '#7be36b');
}

// Zachte cirkel om een speler met een aura (genezen, beschermen of aanmoedigen) en een paar zwevende symbolen.
function drawAura(x, y, cls, t) {
  const a = cls.aura;
  const pulse = 0.5 + 0.5 * Math.sin(t * 0.003);
  ctx.save();
  ctx.fillStyle = `rgba(${cls.color},${0.07 + 0.03 * pulse})`;
  ctx.beginPath();
  ctx.arc(x, y, a.r, 0, TAU);
  ctx.fill();
  ctx.strokeStyle = `rgba(${cls.color},.4)`;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([12, 10]);
  ctx.lineDashOffset = -t * 0.015;
  ctx.beginPath();
  ctx.arc(x, y, a.r, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  const icons = [];
  if (a.heal) icons.push('💚');
  if (a.armor) icons.push('🧿');
  if (a.buff) icons.push('🥁');
  const n = 3;
  for (let i = 0; i < n; i++) {
    const ang = t * 0.0004 + (i / n) * TAU;
    ctx.globalAlpha = 0.55;
    ctx.drawImage(sprite(icons[i % icons.length]), x + Math.cos(ang) * a.r * 0.8 - 10, y + Math.sin(ang) * a.r * 0.8 - 10, 20, 20);
  }
  ctx.restore();
}

// Doornen rond de tank-klassen: hoe meer thorns, hoe grimmiger de stekels.
function drawSpikes(pr, thorns, t) {
  const big = thorns >= 3;
  const n = big ? 14 : 10;
  const len = big ? 11 : 7;
  ctx.fillStyle = big ? '#c9d1db' : '#aeb7c2';
  ctx.strokeStyle = '#000a';
  ctx.lineWidth = 1.5;
  const rot = t * 0.0004;
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a - 0.14) * (pr - 1), Math.sin(a - 0.14) * (pr - 1));
    ctx.lineTo(Math.cos(a) * (pr + len), Math.sin(a) * (pr + len));
    ctx.lineTo(Math.cos(a + 0.14) * (pr - 1), Math.sin(a + 0.14) * (pr - 1));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

// Het wapen in de hand (naar rechts gericht); elke basisklas heeft zijn eigen.
function drawHeld(root, t) {
  switch (root) {
    case 'sniper':
      ctx.fillStyle = '#4b5563';
      ctx.fillRect(8, -3, 38, 6);
      ctx.fillStyle = '#89b4ff';
      ctx.fillRect(18, -8, 10, 5);
      ctx.fillStyle = '#ffe135';
      ctx.fillRect(45, -4, 5, 8);
      break;
    case 'machine':
      ctx.fillStyle = '#4b5563';
      ctx.fillRect(10, -9, 26, 5);
      ctx.fillRect(10, 4, 26, 5);
      ctx.fillStyle = '#ffe135';
      ctx.fillRect(34, -9, 5, 5);
      ctx.fillRect(34, 4, 5, 5);
      ctx.fillStyle = '#d99526';
      ctx.beginPath();
      ctx.arc(14, 0, 8, 0, TAU);
      ctx.fill();
      ctx.stroke();
      break;
    case 'healer':
      ctx.strokeStyle = '#8a5a2b';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(36, 0);
      ctx.stroke();
      ctx.fillStyle = '#6ee69a';
      ctx.beginPath();
      ctx.arc(40, 0, 9, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillRect(34, -2, 12, 4);
      ctx.fillRect(38, -6, 4, 12);
      break;
    case 'tank':
      ctx.strokeStyle = '#aab4c4';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(2, 0, 26, -0.95, 0.95);
      ctx.stroke();
      ctx.lineCap = 'butt';
      ctx.fillStyle = '#69984a';
      ctx.beginPath();
      ctx.ellipse(16, 0, 10, 6, 0, 0, TAU);
      ctx.fill();
      break;
    case 'bomber':
      ctx.fillStyle = '#2d2d38';
      ctx.beginPath();
      ctx.arc(24, 0, 11, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      ctx.beginPath();
      ctx.arc(21, -4, 3.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = Math.floor(t / 90) % 2 ? '#ffd43b' : '#ff7a2a';
      ctx.beginPath();
      ctx.arc(31, -8, 3.5, 0, TAU);
      ctx.fill();
      break;
    default:
      ctx.fillStyle = '#69984a';
      ctx.beginPath();
      ctx.ellipse(20, 0, 15, 8, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#ffe135';
      ctx.beginPath();
      ctx.ellipse(32, 0, 8, 4, -0.25, 0, TAU);
      ctx.fill();
  }
}

function drawPlayer(row, x, y, ang, t) {
  const info = roster.get(row[0]) || { name: '?', color: '#fff' };
  const pr = cfg.world.pr;
  const flags = row[14] || 0;
  const star = flags & 2;
  const cls = classByN[row[19] || 0];
  if (!row[6]) {
    const bob = Math.sin(t * 0.004 + row[0]) * 4;
    if (row[16] > 0 || Math.floor(t / 600) % 2) {
      ctx.strokeStyle = 'rgba(255,107,129,.6)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(x, y, 70, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.drawImage(sprite('👻'), x - 24, y - 28 + bob, 48, 48);
    ctx.restore();
    if (row[16] > 0) {
      ctx.strokeStyle = '#ff6b81';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(x, y + bob - 4, 32, -Math.PI / 2, -Math.PI / 2 + (row[16] / 100) * Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#000b';
    ctx.lineWidth = 3;
    ctx.font = '700 14px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeText(info.name, x, y - 38);
    ctx.fillText(info.name, x, y - 38);
    return;
  }
  if (cls && cls.aura) drawAura(x, y, cls, t);
  ctx.save();
  if (row[7] && !star && Math.floor(t / 70) % 2) ctx.globalAlpha = 0.45;
  ctx.fillStyle = '#0004';
  ctx.beginPath();
  ctx.ellipse(x, y + pr - 2, pr, pr * 0.45, 0, 0, Math.PI * 2);
  ctx.fill();
  if (star) {
    ctx.lineWidth = 5;
    for (let i = 0; i < 8; i++) {
      ctx.strokeStyle = `hsl(${(i * 45 + t * 0.3) % 360},95%,60%)`;
      ctx.beginPath();
      ctx.arc(x, y, pr + 9, (i * Math.PI) / 4 + t * 0.004, (i * Math.PI) / 4 + t * 0.004 + 0.7);
      ctx.stroke();
    }
  }
  if (flags & 4) {
    ctx.fillStyle = `rgba(255,170,40,${0.25 + 0.12 * Math.sin(t * 0.03)})`;
    ctx.beginPath();
    ctx.arc(x, y, pr + 8, 0, Math.PI * 2);
    ctx.fill();
  }
  if (flags & 1 && parts.length < 880) parts.push({ x, y, vx: 0, vy: 0, life: 0.25, max: 0.25, c: info.color, s: pr * 1.7, gr: 0, round: true });
  ctx.translate(x, y);
  // oortjes
  ctx.fillStyle = info.color;
  ctx.strokeStyle = '#000a';
  ctx.lineWidth = 2.5;
  for (const s of [-1, 1]) {
    const a = ang + Math.PI + s * 0.95;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * pr * 0.95, Math.sin(a) * pr * 0.95, pr * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd9d0';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * pr * 0.95, Math.sin(a) * pr * 0.95, pr * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = info.color;
  }
  ctx.rotate(ang);
  drawHeld(cls ? cls.root : '', t);
  ctx.rotate(-ang);
  if (cls && cls.thorns >= 1.5) drawSpikes(pr, cls.thorns, t);
  const body = ctx.createRadialGradient(-pr * 0.35, -pr * 0.4, 2, 0, 0, pr * 1.1);
  body.addColorStop(0, '#fff');
  body.addColorStop(0.35, info.color);
  body.addColorStop(1, info.color);
  ctx.fillStyle = body;
  ctx.strokeStyle = row[0] === myId ? '#fff' : '#000a';
  ctx.lineWidth = row[0] === myId ? 4 : 3;
  ctx.beginPath();
  ctx.arc(0, 0, pr, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const ex = Math.cos(ang) * 5;
  const ey = Math.sin(ang) * 5;
  ctx.fillStyle = '#fff';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(ex - Math.sin(ang) * 6 * s, ey + Math.cos(ang) * 6 * s, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#111';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(ex * 1.5 - Math.sin(ang) * 6 * s, ey * 1.5 + Math.cos(ang) * 6 * s, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,120,140,.55)';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(ex * 1.2 - Math.sin(ang) * 11 * s, ey * 1.2 + Math.cos(ang) * 11 * s + Math.sin(ang) * 3, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.font = '700 14px "Trebuchet MS", "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.strokeStyle = '#000b';
  ctx.lineWidth = 3;
  const label = `${info.bot ? '🤖 ' : ''}${cls ? `${cls.icon} ` : ''}${info.name}`;
  ctx.strokeText(label, x, y - pr - 14);
  ctx.fillText(label, x, y - pr - 14);
  hpBar(x, y - pr - 9, 38, row[4] / row[5], '#ff7770');
  if (row[0] === myId && performance.now() - joinedAt < 9000) {
    const bob = Math.sin(t * 0.008) * 4;
    ctx.fillStyle = '#fff4ad';
    ctx.strokeStyle = '#497c43';
    ctx.lineWidth = 3;
    ctx.font = '900 16px "Trebuchet MS", "Segoe UI", sans-serif';
    ctx.strokeText('▼ JIJ', x, y - pr - 32 + bob);
    ctx.fillText('▼ JIJ', x, y - pr - 32 + bob);
  }
}
