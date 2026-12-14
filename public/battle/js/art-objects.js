'use strict';

/**
 * Tekenfuncties voor alles wat op het veld staat: obstakels (bomen, rotsen), kratten, zones
 * (modder, genezing, boost, portaal), hazards, kogels per wapen en de zweefdeeltjes (ambient).
 */

function shadow(g, rx, ry, y = 0) {
  g.fillStyle = 'rgba(0,0,0,.18)';
  g.beginPath();
  g.ellipse(0, y, rx, ry, 0, 0, TAU);
  g.fill();
}

function drawRock(g, r, b, v, seedX) {
  const B = BIOMES[b];
  shadow(g, r * 1.05, r * 0.4, r * 0.7);
  const n = 9;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const jit = 0.86 + 0.2 * Math.abs(Math.sin(seedX * 0.37 + i * 2.1 + v));
    pts.push([Math.cos(a) * r * jit, Math.sin(a) * r * jit * 0.88]);
  }
  const grad = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.15);
  grad.addColorStop(0, B.rock[0]);
  grad.addColorStop(1, B.rock[1]);
  g.fillStyle = grad;
  g.strokeStyle = 'rgba(0,0,0,.28)';
  g.lineWidth = 3;
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.beginPath();
  g.ellipse(-r * 0.3, -r * 0.35, r * 0.3, r * 0.14, -0.5, 0, TAU);
  g.fill();
  if (b === 2) {
    const cols = ['#fff', '#7be0c3', '#ffcf52'];
    for (let i = 0; i < 6; i++) {
      g.fillStyle = cols[i % 3];
      g.fillRect(-r * 0.5 + ((i * 37 + seedX) % 100) * r * 0.01, -r * 0.4 + ((i * 53 + v * 17) % 100) * r * 0.007, 5, 2.5);
    }
  } else if (b === 3) {
    g.strokeStyle = '#ff8a2a';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-r * 0.4, -r * 0.1);
    g.lineTo(-r * 0.05, r * 0.15);
    g.lineTo(r * 0.3, -r * 0.05);
    g.stroke();
  } else if (b === 4) {
    g.strokeStyle = 'rgba(255,255,255,.9)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-r * 0.5, r * 0.1);
    g.lineTo(0, -r * 0.35);
    g.lineTo(r * 0.45, r * 0.15);
    g.stroke();
  } else if (b === 5) {
    g.fillStyle = 'rgba(40,20,120,.35)';
    g.beginPath();
    g.arc(r * 0.25, r * 0.1, r * 0.2, 0, TAU);
    g.arc(-r * 0.3, r * 0.25, r * 0.12, 0, TAU);
    g.fill();
  }
}

// Een rots verandert nooit: één keer op een eigen plaatje tekenen (dubbele resolutie, blijft scherp) en daarna alleen nog plakken.
function rockSprite(o, b) {
  const [, x, , r, v] = o;
  const half = Math.ceil(r * 1.5);
  const scale = 2;
  const c = document.createElement('canvas');
  c.width = c.height = half * 2 * scale;
  const g = c.getContext('2d');
  g.scale(scale, scale);
  g.translate(half, half);
  drawRock(g, r, b, v, x);
  c.half = half;
  return c;
}

// o = [soort (0 boom, 1 rots), x, y, straal, variant]; 'rock' is het kant-en-klare plaatje van een rots
function drawObstacle(g, o, b, t, scale, rock) {
  const [kind, x, y, r, v] = o;
  g.save();
  g.translate(x, y);
  if (scale !== 1) g.scale(scale, scale);
  if (kind === 0) {
    shadow(g, r * 1.1, r * 0.42, r * 0.75);
    const size = r * 3.1;
    g.translate(0, r * 0.8);
    g.rotate(Math.sin(t * 0.0018 + x * 0.05) * 0.035);
    g.drawImage(sprite(BIOMES[b].trees[v % BIOMES[b].trees.length]), -size / 2, -size, size, size);
  } else if (rock) {
    g.drawImage(rock, -rock.half, -rock.half, rock.half * 2, rock.half * 2);
  } else {
    drawRock(g, r, b, v, x);
  }
  g.restore();
}

// c = [id, x, y, straal, hp%] — een cadeaudoos die je kapot kunt schieten
function drawCrate(g, c, b, t) {
  const [id, x, y, r, hp] = c;
  const B = BIOMES[b];
  g.save();
  g.translate(x, y);
  if (hp < 100) g.rotate(Math.sin(t * 0.03 + id) * 0.04);
  const bob = Math.sin(t * 0.004 + id) * 1.5;
  shadow(g, r * 1.1, r * 0.4, r * 0.95);
  g.translate(0, bob);
  g.fillStyle = B.crate[0];
  g.strokeStyle = 'rgba(0,0,0,.3)';
  g.lineWidth = 3;
  g.beginPath();
  const cr = 6;
  g.moveTo(-r + cr, -r);
  g.arcTo(r, -r, r, r, cr);
  g.arcTo(r, r, -r, r, cr);
  g.arcTo(-r, r, -r, -r, cr);
  g.arcTo(-r, -r, r, -r, cr);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = B.crate[1];
  g.fillRect(-r * 0.22, -r, r * 0.44, r * 2);
  g.fillRect(-r, -r * 0.22, r * 2, r * 0.44);
  g.beginPath();
  g.ellipse(-r * 0.32, -r * 1.08, r * 0.34, r * 0.22, -0.5, 0, TAU);
  g.ellipse(r * 0.32, -r * 1.08, r * 0.34, r * 0.22, 0.5, 0, TAU);
  g.fill();
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(0, -r * 1.02, r * 0.14, 0, TAU);
  g.fill();
  if (hp < 70) {
    g.strokeStyle = 'rgba(0,0,0,.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-r * 0.7, r * 0.5);
    g.lineTo(-r * 0.2, r * 0.1);
    g.lineTo(r * 0.1, r * 0.6);
    g.stroke();
  }
  g.restore();
}

// De modderplas zelf staat stil en wordt één keer in het veld geschilderd; alleen de belletjes bewegen (zie drawZone).
function paintMud(g, z, b) {
  const [, x, y, r] = z;
  const B = BIOMES[b];
  g.save();
  g.translate(x, y);
  const blob = (scale, color) => {
    g.fillStyle = color;
    g.beginPath();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * TAU;
      const rad = r * scale * (0.92 + 0.08 * Math.sin(i * 2.3 + x));
      if (i) g.lineTo(Math.cos(a) * rad, Math.sin(a) * rad * 0.82);
      else g.moveTo(rad, 0);
    }
    g.closePath();
    g.fill();
  };
  blob(1, B.mud[0]);
  blob(0.78, B.mud[1]);
  g.restore();
}

// z = [soort (0 modder, 1 genezend bloemenveld), x, y, straal]
function drawZone(g, z, b, t) {
  const [kind, x, y, r] = z;
  g.save();
  g.translate(x, y);
  if (kind === 0) {
    g.fillStyle = 'rgba(255,255,255,.35)';
    for (let i = 0; i < 4; i++) {
      const ph = (t * 0.0006 + i * 0.27 + x * 0.001) % 1;
      const bx = Math.sin(i * 2.7 + x) * r * 0.5;
      const by = r * 0.25 - ph * r * 0.5;
      g.beginPath();
      g.arc(bx, by, 2 + ph * 4, 0, TAU);
      g.fill();
    }
  } else if (kind === 1) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.003);
    const grad = g.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    grad.addColorStop(0, `rgba(255,255,255,${0.55 + 0.15 * pulse})`);
    grad.addColorStop(0.6, 'rgba(160,255,190,.4)');
    grad.addColorStop(1, 'rgba(160,255,190,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.9)';
    g.lineWidth = 3;
    g.setLineDash([10, 9]);
    g.lineDashOffset = -t * 0.01;
    g.beginPath();
    g.arc(0, 0, r * 0.95, 0, TAU);
    g.stroke();
    g.setLineDash([]);
    const flowers = ['🌼', '🌸', '🌷'];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t * 0.0002;
      g.drawImage(sprite(flowers[i % 3]), Math.cos(a) * r * 0.62 - 12, Math.sin(a) * r * 0.62 - 12, 24, 24);
    }
    const hp = (t * 0.0008) % 1;
    g.globalAlpha = 1 - hp;
    g.drawImage(sprite('💚'), -11, -16 - hp * 26, 22, 22);
    g.globalAlpha = 1;
  } else if (kind === 2) {
    // boostpad: sneller lopen, pijlen schuiven naar buiten
    const grad = g.createRadialGradient(0, 0, 2, 0, 0, r);
    grad.addColorStop(0, 'rgba(255,225,80,.75)');
    grad.addColorStop(1, 'rgba(255,150,40,.15)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.95)';
    g.lineWidth = 3;
    g.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      const f = ((t * 0.0016 + k * 0.25) % 1) * 0.55 + 0.25;
      g.save();
      g.rotate(a);
      g.globalAlpha = 1 - f * 0.8;
      g.beginPath();
      g.moveTo(r * f - 6, -7);
      g.lineTo(r * f + 4, 0);
      g.lineTo(r * f - 6, 7);
      g.stroke();
      g.restore();
    }
    g.globalAlpha = 1;
    g.lineCap = 'butt';
  } else {
    // portaal: draaiende kleurenspiraal; de ene van het paar is blauw, de andere paars
    const a = z[4] % 2 === 0;
    const c1 = a ? '90,200,255' : '210,120,255';
    const c2 = a ? '180,240,255' : '255,190,255';
    const grad = g.createRadialGradient(0, 0, 2, 0, 0, r * 1.5);
    grad.addColorStop(0, `rgba(${c2},.95)`);
    grad.addColorStop(0.55, `rgba(${c1},.55)`);
    grad.addColorStop(1, `rgba(${c1},0)`);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, r * 1.5, 0, TAU);
    g.fill();
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = `rgba(${k % 2 ? c2 : '255,255,255'},.9)`;
      g.beginPath();
      g.arc(0, 0, r * (0.35 + k * 0.28), t * 0.004 * (k % 2 ? -1 : 1) + k, t * 0.004 * (k % 2 ? -1 : 1) + k + 3.2);
      g.stroke();
    }
    g.lineCap = 'butt';
  }
  g.restore();
}

// h = [id, x, y, straal, voortgang %, soort (0 rood, 1 ijs)]
function drawHazard(g, h, t) {
  const [, x, y, r, pct, fx] = h;
  const f = pct / 100;
  const col = fx === 1 ? '110,200,255' : '255,70,70';
  g.save();
  g.translate(x, y);
  g.fillStyle = `rgba(${col},${0.1 + 0.12 * f})`;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fill();
  g.fillStyle = `rgba(${col},${0.2 + 0.25 * f})`;
  g.beginPath();
  g.arc(0, 0, r * f, 0, TAU);
  g.fill();
  g.strokeStyle = `rgba(${col},.95)`;
  g.lineWidth = 4;
  g.setLineDash([14, 10]);
  g.lineDashOffset = -t * 0.03;
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.stroke();
  g.setLineDash([]);
  if (Math.floor(t / 130) % 2) {
    g.font = `900 ${Math.min(46, 18 + r * 0.25)}px ${EMOJI_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.strokeStyle = `rgba(${col},1)`;
    g.lineWidth = 4;
    g.strokeText('!', 0, 0);
    g.fillText('!', 0, 0);
  }
  g.restore();
}

// b = [id, x, y, hoek, wapen, eigenaar] — kogels per wapen; 'color' is de kleur van de schutter
function drawBullet(g, b, color, t) {
  const [id, x, y, ang, w] = b;
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  const trail = (len, width) => {
    g.fillStyle = color;
    g.globalAlpha = 0.4;
    g.beginPath();
    g.ellipse(-len / 2, 0, len / 2, width, 0, 0, TAU);
    g.fill();
    g.globalAlpha = 1;
  };
  if (w === 3) {
    const grad = g.createLinearGradient(-100, 0, 14, 0);
    grad.addColorStop(0, 'rgba(120,230,255,0)');
    grad.addColorStop(1, 'rgba(230,255,255,.95)');
    g.strokeStyle = grad;
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-100, 0);
    g.lineTo(12, 0);
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-50, 0);
    g.lineTo(12, 0);
    g.stroke();
    g.lineCap = 'butt';
  } else if (w === 2) {
    const flick = 1 + 0.3 * Math.sin(t * 0.05 + id);
    const grad = g.createLinearGradient(-30 * flick, 0, -4, 0);
    grad.addColorStop(0, 'rgba(255,90,20,0)');
    grad.addColorStop(1, 'rgba(255,200,60,.95)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(-4, -5);
    g.lineTo(-30 * flick, 0);
    g.lineTo(-4, 5);
    g.closePath();
    g.fill();
    g.fillStyle = '#f2f2f6';
    g.strokeStyle = '#5a5a66';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(2, 0, 13, 6, 0, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = '#ff4d4d';
    g.beginPath();
    g.ellipse(11, 0, 5, 5, 0, 0, TAU);
    g.fill();
    g.fillStyle = color;
    g.fillRect(-7, -9, 6, 4);
    g.fillRect(-7, 5, 6, 4);
  } else if (w === 1) {
    trail(14, 2.5);
    g.fillStyle = '#6b4423';
    g.strokeStyle = '#2d1c0a';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, 0, 5, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.4)';
    g.beginPath();
    g.arc(-1.5, -1.5, 1.8, 0, TAU);
    g.fill();
  } else if (w === 4) {
    trail(26, 4);
    g.rotate(t * 0.02);
    g.fillStyle = '#ff9a3c';
    g.strokeStyle = '#8a3d00';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, 8, 0, TAU);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(-8, 0);
    g.lineTo(8, 0);
    g.stroke();
  } else if (w === 5) {
    trail(24, 5);
    g.fillStyle = '#6bdb5a';
    g.strokeStyle = '#2a8a2a';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(0, 0, 10 + Math.sin(t * 0.03 + id), 8, 0, 0, TAU);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.beginPath();
    g.arc(-3, -3, 2.5, 0, TAU);
    g.fill();
  } else {
    trail(30, 3);
    g.fillStyle = '#ffe135';
    g.strokeStyle = '#7a5b00';
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(0, 0, 10, 4.5, 0, 0, TAU);
    g.fill();
    g.stroke();
  }
  g.restore();
}

function makeAmbient(w, h) {
  const list = [];
  for (let i = 0; i < 42; i++) {
    list.push({ x: Math.random() * w, y: Math.random() * h, s: 0.6 + Math.random() * 0.8, ph: Math.random() * TAU, c: Math.floor(Math.random() * 4) });
  }
  return list;
}

// Zweefdeeltjes per wereld: bladeren, glinsters, snoepjes, vonken, sneeuw of sterren.
function drawAmbient(g, list, b, dt, t, w, h) {
  const kind = BIOMES[b].amb;
  const cols = ['#ff6fa8', '#7be0c3', '#ffcf52', '#8ab4ff'];
  for (const p of list) {
    if (kind === 'leaf') {
      p.x += (14 + Math.sin(t * 0.001 + p.ph) * 12) * p.s * dt;
      p.y += 22 * p.s * dt;
    } else if (kind === 'ember') {
      p.y -= 38 * p.s * dt;
      p.x += Math.sin(t * 0.002 + p.ph) * 14 * dt;
    } else if (kind === 'snow') {
      p.y += 34 * p.s * dt;
      p.x += Math.sin(t * 0.0015 + p.ph) * 18 * dt;
    } else if (kind === 'sprinkle') {
      p.y += 18 * p.s * dt;
      p.x += Math.sin(t * 0.001 + p.ph) * 10 * dt;
    } else {
      p.x += 6 * p.s * dt;
    }
    if (p.x > w + 10) p.x = -10;
    if (p.x < -10) p.x = w + 10;
    if (p.y > h + 10) p.y = -10;
    if (p.y < -10) p.y = h + 10;
    if (kind === 'leaf') {
      g.fillStyle = p.c % 2 ? 'rgba(90,170,80,.7)' : 'rgba(150,200,90,.7)';
      g.save();
      g.translate(p.x, p.y);
      g.rotate(t * 0.002 + p.ph);
      g.beginPath();
      g.ellipse(0, 0, 7, 3.2, 0, 0, TAU);
      g.fill();
      g.restore();
    } else if (kind === 'ember') {
      g.fillStyle = `rgba(255,${130 + p.c * 30},60,.75)`;
      g.beginPath();
      g.arc(p.x, p.y, 2.2 * p.s, 0, TAU);
      g.fill();
    } else if (kind === 'snow') {
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.beginPath();
      g.arc(p.x, p.y, 2.4 * p.s, 0, TAU);
      g.fill();
    } else if (kind === 'sprinkle') {
      g.fillStyle = cols[p.c];
      g.save();
      g.translate(p.x, p.y);
      g.rotate(t * 0.002 + p.ph);
      g.fillRect(-5, -1.6, 10, 3.2);
      g.restore();
    } else {
      const tw = 0.45 + 0.55 * Math.abs(Math.sin(t * 0.002 + p.ph));
      g.fillStyle = kind === 'star' ? `rgba(255,255,255,${tw})` : `rgba(255,252,200,${tw * 0.8})`;
      g.beginPath();
      g.arc(p.x, p.y, 1.8 * p.s + tw, 0, TAU);
      g.fill();
    }
  }
}
