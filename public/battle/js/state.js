'use strict';

/**
 * Gedeelde toestand van de client: DOM-verwijzingen, verbindings- en spelstatus, invoerstatus,
 * deeltjeslijsten en kleine hulpfuncties (clamp, lerp, esc, nameOf …). Wordt als eerste geladen.
 */

const $ = (id) => document.getElementById(id);
const canvas = $('c');
const ctx = canvas.getContext('2d');
const INTERP_MIN = 66; // hoeveel ms we de wereld achter de server aan lopen (stijgt als de verbinding rommelig is)
const INTERP_MAX = 200;
const EXTRAP_MAX = 0.12; // zolang de volgende snapshot niet binnen is, rekenen we maximaal 120 ms door op snelheid
const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/battle`;

let ws = null;
let cfg = null;
let myId = null;
let joined = false;
let snaps = [];
let offset = null;
let interp = 90;
let jitter = 8;
let avgIv = 33;
let lastArrive = 0;
let lastSnapTs = 0;
let bg = null;
let ground = null;
let groundCtx = null;
const bgCache = new Map();
const rockCache = new Map();
const roster = new Map();
let rules = { speedMul: 1 };
let paused = false;
const keys = {};
let firing = false;
let touchFiring = false;
const touchMove = { dx: 0, dy: 0, active: false };
let biome = 0;
let mapV = -1;
let mapAt = 0;
const mapData = { obs: [], zones: [] };
let ambient = [];
let dashQueued = false;
let dashSend = false;
let peelSend = false;
let lastCount = -1;
let lastKiller = 0;
let lastTop = '';
let lastScores = '';
let tense = false;
const pointer = { cx: 0, cy: 0 };
const view = { s: 1, ox: 0, oy: 0, dpr: 1 };
const me = { x: 0, y: 0, alive: false, init: false, ang: 0, dashT: 0, ddx: 0, ddy: 0, dashLock: 0, dashPct: 100, flags: 0, bornAt: 0 };

const parts = [];
const floaters = [];
const rings = [];
let shake = 0;
let flash = 0;
let lastFrame = performance.now();
let lastHud = 0;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
function lerpAngle(a, b, t) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameOf = (id) => (roster.get(id) || { name: '?' }).name;
const colorOf = (id) => (roster.get(id) || { color: '#fff' }).color;
const avatarOf = (id) => (cfg && cfg.avatars ? cfg.avatars[(roster.get(id) || { slot: 0 }).slot] : '🐵');
