'use strict';

/**
 * Basis van de graphics: emoji-plaatjes (sprite), de zes werelden (BIOMES) en de
 * schilders die per wereld de achtergrond tekenen (PAINTERS, paintBackground).
 * Obstakels, kratten, zones en vijandkogels staan in art-objects.js.
 */

/* Alle kleurrijke wereld-graphics: zes werelden met eigen achtergrond, obstakels en sfeer. */

const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const spriteCache = {};

// Een emoji als plaatje; 'hue' kleurt hem om (zo krijgt elke wereld eigen gekleurde aapjes).
function sprite(ch, hue = 0) {
  const key = `${ch}|${hue}`;
  if (spriteCache[key]) return spriteCache[key];
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (hue) g.filter = `hue-rotate(${hue}deg)`;
  g.font = `96px ${EMOJI_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(ch, 64, 70);
  spriteCache[key] = c;
  return c;
}

const BIOMES = [
  { name: 'Jungle', icon: '🌴', page: '#b6e9a9', edge: '#75ae61', hue: 0, amb: 'leaf',
    trees: ['🌴', '🌳', '🌲'], rock: ['#b4bbc0', '#6f777c'], crate: ['#ffcf52', '#e8574c'], mud: ['#8d6a44', '#a98055'] },
  { name: 'Strand', icon: '🏖️', page: '#f6e3a1', edge: '#52c4d4', hue: 0, amb: 'sparkle',
    trees: ['🌴', '🌴', '🌵'], rock: ['#f4dab3', '#c49a6b'], crate: ['#4fc3f7', '#ff8a65'], mud: ['#cfa95a', '#dfbf79'] },
  { name: 'Snoepland', icon: '🍭', page: '#ffd6ec', edge: '#ff6fa8', hue: 300, amb: 'sprinkle',
    trees: ['🍭', '🧁', '🍦'], rock: ['#ffa8d3', '#e0559f'], crate: ['#7be0c3', '#ff6fa8'], mud: ['#ff8fc1', '#ffa6cf'] },
  { name: 'Vulkaan', icon: '🌋', page: '#4a2f2c', edge: '#ff6a2a', hue: 345, amb: 'ember',
    trees: ['🌋', '🔥', '🌋'], rock: ['#8a7e7a', '#40373a'], crate: ['#ffcf52', '#ff6a2a'], mud: ['#2a1f24', '#3d2b30'] },
  { name: 'IJswereld', icon: '❄️', page: '#d7f1ff', edge: '#8fd3f4', hue: 190, amb: 'snow',
    trees: ['🌲', '⛄', '🌲'], rock: ['#e2f6ff', '#8cc9ea'], crate: ['#ff6fa8', '#ffcf52'], mud: ['#b3dcf0', '#cdeaf8'] },
  { name: 'Ruimte', icon: '🚀', page: '#2b2266', edge: '#9a7bff', hue: 235, amb: 'star',
    trees: ['🌙', '🛸', '🌍'], rock: ['#b0a2ff', '#5a46d6'], crate: ['#ffcf52', '#7be0c3'], mud: ['#6a52c9', '#8269e6'] },
];

const TAU = Math.PI * 2;

function stripes(g, w, h, c1, c2, size = 100) {
  for (let x = 0; x < w; x += size) {
    g.fillStyle = (x / size) % 2 ? c1 : c2;
    g.fillRect(x, 0, size, h);
  }
}

function petals(g, x, y, color, centre, r = 3) {
  g.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5;
    g.beginPath();
    g.arc(x + Math.cos(a) * r * 1.3, y + Math.sin(a) * r * 1.3, r, 0, TAU);
    g.fill();
  }
  g.fillStyle = centre;
  g.beginPath();
  g.arc(x, y, r * 0.85, 0, TAU);
  g.fill();
}

function walk(g, rnd, x, y, steps, len, spread) {
  g.beginPath();
  g.moveTo(x, y);
  let a = rnd() * TAU;
  for (let i = 0; i < steps; i++) {
    a += (rnd() - 0.5) * spread;
    x += Math.cos(a) * len;
    y += Math.sin(a) * len;
    g.lineTo(x, y);
  }
  g.stroke();
}

const PAINTERS = [
  // Jungle
  (g, w, h, rnd) => {
    stripes(g, w, h, '#9fd282', '#a9dc8d');
    g.strokeStyle = '#78b66c';
    g.lineWidth = 2;
    for (let i = 0; i < 300; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      g.beginPath();
      g.moveTo(x - 5, y);
      g.lineTo(x, y - 9);
      g.lineTo(x + 5, y);
      g.stroke();
    }
    const cols = ['#fff6d5', '#ffe8f0', '#e4f6c9', '#ffd9a8'];
    for (let i = 0; i < 120; i++) petals(g, rnd() * w, rnd() * h, cols[Math.floor(rnd() * cols.length)], '#f6c94e');
  },
  // Strand
  (g, w, h, rnd) => {
    stripes(g, w, h, '#f6e3a1', '#f9ebb4');
    for (let i = 0; i < 500; i++) {
      g.fillStyle = rnd() < 0.5 ? '#e5cd88' : '#fff6cf';
      g.beginPath();
      g.arc(rnd() * w, rnd() * h, 1 + rnd() * 2, 0, TAU);
      g.fill();
    }
    const shell = ['#ffc7da', '#fff', '#ffd9a8'];
    for (let i = 0; i < 40; i++) {
      const x = 80 + rnd() * (w - 160);
      const y = 80 + rnd() * (h - 160);
      g.fillStyle = shell[i % 3];
      g.beginPath();
      g.arc(x, y, 6, Math.PI, TAU);
      g.fill();
      g.strokeStyle = '#d9a9b4';
      g.lineWidth = 1;
      for (let k = -1; k <= 1; k++) {
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + k * 4, y - 6);
        g.stroke();
      }
    }
    g.strokeStyle = '#7fe0e8';
    g.lineWidth = 70;
    g.strokeRect(0, 0, w, h);
    g.strokeStyle = '#ffffffcc';
    g.lineWidth = 4;
    for (let x = 40; x < w - 40; x += 40) {
      for (const y of [36, h - 36]) {
        g.beginPath();
        g.arc(x, y, 14, 0, Math.PI);
        g.stroke();
      }
    }
    for (let y = 40; y < h - 40; y += 40) {
      for (const x of [36, w - 36]) {
        g.beginPath();
        g.arc(x, y, 14, Math.PI / 2, Math.PI * 1.5, x > w / 2);
        g.stroke();
      }
    }
  },
  // Snoepland
  (g, w, h, rnd) => {
    for (let x = 0; x < w; x += 100) {
      for (let y = 0; y < h; y += 100) {
        g.fillStyle = (x / 100 + y / 100) % 2 ? '#ffd1e8' : '#ffe4f1';
        g.fillRect(x, y, 100, 100);
      }
    }
    for (let i = 0; i < 6; i++) {
      const x = 100 + rnd() * (w - 200);
      const y = 100 + rnd() * (h - 200);
      for (let r = 60; r > 8; r -= 14) {
        g.fillStyle = r % 28 < 14 ? 'rgba(255,111,168,.22)' : 'rgba(255,255,255,.4)';
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.fill();
      }
    }
    const cols = ['#ff6fa8', '#7be0c3', '#ffcf52', '#8ab4ff', '#c58bff', '#ffffff'];
    for (let i = 0; i < 260; i++) {
      g.save();
      g.translate(rnd() * w, rnd() * h);
      g.rotate(rnd() * TAU);
      g.fillStyle = cols[Math.floor(rnd() * cols.length)];
      g.fillRect(-5, -2, 10, 4);
      g.restore();
    }
    g.lineWidth = 14;
    g.strokeStyle = '#fff';
    g.strokeRect(6, 6, w - 12, h - 12);
    g.strokeStyle = '#ff4f86';
    g.setLineDash([22, 22]);
    g.strokeRect(6, 6, w - 12, h - 12);
    g.setLineDash([]);
  },
  // Vulkaan
  (g, w, h, rnd) => {
    stripes(g, w, h, '#4a2f2c', '#553730');
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rnd() < 0.5 ? '#3a2421' : '#63413a';
      g.beginPath();
      g.arc(rnd() * w, rnd() * h, 1 + rnd() * 3, 0, TAU);
      g.fill();
    }
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (let i = 0; i < 16; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      g.strokeStyle = 'rgba(255,90,20,.35)';
      g.lineWidth = 11;
      const state = rnd() * 1e9;
      let s = state;
      const r2 = () => (s = (s * 16807) % 2147483647) / 2147483647;
      walk(g, r2, x, y, 9, 34, 1.6);
      s = state;
      g.strokeStyle = '#ff8a2a';
      g.lineWidth = 4;
      walk(g, r2, x, y, 9, 34, 1.6);
      s = state;
      g.strokeStyle = '#ffd25a';
      g.lineWidth = 1.5;
      walk(g, r2, x, y, 9, 34, 1.6);
    }
    for (let i = 0; i < 120; i++) {
      g.fillStyle = `rgba(255,${120 + Math.floor(rnd() * 100)},60,${0.25 + rnd() * 0.4})`;
      g.beginPath();
      g.arc(rnd() * w, rnd() * h, 1.5 + rnd() * 2, 0, TAU);
      g.fill();
    }
    g.lineCap = 'butt';
  },
  // IJswereld
  (g, w, h, rnd) => {
    stripes(g, w, h, '#dff3ff', '#eaf8ff');
    for (let i = 0; i < 8; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const grad = g.createRadialGradient(x, y, 0, x, y, 120);
      grad.addColorStop(0, 'rgba(255,255,255,.8)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(x - 120, y - 120, 240, 240);
    }
    g.strokeStyle = 'rgba(120,190,230,.55)';
    g.lineWidth = 1.6;
    for (let i = 0; i < 40; i++) walk(g, rnd, rnd() * w, rnd() * h, 5, 26, 1.8);
    g.strokeStyle = '#ffffffee';
    g.lineWidth = 2;
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 5 + rnd() * 5;
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI) / 3;
        g.beginPath();
        g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
        g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        g.stroke();
      }
    }
  },
  // Ruimte
  (g, w, h, rnd) => {
    const base = g.createLinearGradient(0, 0, w, h);
    base.addColorStop(0, '#2b2266');
    base.addColorStop(1, '#3d2c8a');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    const neb = ['255,111,216', '111,183,255', '160,123,255', '123,224,195'];
    for (let i = 0; i < 6; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = 160 + rnd() * 160;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, `rgba(${neb[i % neb.length]},.28)`);
      grad.addColorStop(1, `rgba(${neb[i % neb.length]},0)`);
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 380; i++) {
      g.fillStyle = `rgba(255,255,${220 + Math.floor(rnd() * 35)},${0.3 + rnd() * 0.7})`;
      g.beginPath();
      g.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 1.8, 0, TAU);
      g.fill();
    }
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      g.beginPath();
      g.moveTo(x - 7, y);
      g.lineTo(x + 7, y);
      g.moveTo(x, y - 7);
      g.lineTo(x, y + 7);
      g.stroke();
    }
  },
];

function paintBackground(b, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  let seed = 9871 + b * 131;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  PAINTERS[b](g, w, h, rnd);
  if (b !== 1 && b !== 2) {
    g.lineWidth = 12;
    g.strokeStyle = BIOMES[b].edge;
    g.strokeRect(6, 6, w - 12, h - 12);
  }
  return c;
}
