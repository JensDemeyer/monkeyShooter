'use strict';

/**
 * Invoer van de speler: toetsenbord, muis, aanraakbediening (stick, vuur- en rolknop), de interval die
 * de invoer naar de server stuurt (plus ping) en het meedoen aan het spel (doJoin).
 */

/* ---------- invoer ---------- */
let dashSend = false;
window.addEventListener('keydown', (e) => {
  if (!joined) return;
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys[k] = true;
  if (joined && ['1', '2', '3', '4', '5'].includes(k)) pickByKey(Number(k) - 1);
  if (k === 'shift' && !e.repeat) queueDash();
  if (k === 'm') setMuted(!muted);
  if (k === 'n') musicOn = !musicOn;
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});
window.addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  firing = false;
  touchFiring = false;
  touchMove.dx = 0;
  touchMove.dy = 0;
  touchMove.active = false;
  $('knob').style.transform = 'translate(-50%, -50%)';
});
canvas.addEventListener('mousedown', (e) => {
  if (e.button === 0) firing = true;
  if (e.button === 2) queueDash();
  pointer.cx = e.clientX;
  pointer.cy = e.clientY;
});
window.addEventListener('mouseup', () => {
  firing = false;
});
window.addEventListener('mousemove', (e) => {
  pointer.cx = e.clientX;
  pointer.cy = e.clientY;
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

const stick = $('stick');
const knob = $('knob');
function updateStick(e) {
  const rect = stick.getBoundingClientRect();
  const radius = Math.max(1, rect.width * 0.34);
  const dx = (e.clientX - (rect.left + rect.width / 2)) / radius;
  const dy = (e.clientY - (rect.top + rect.height / 2)) / radius;
  const length = Math.hypot(dx, dy);
  const scale = length > 1 ? 1 / length : 1;
  touchMove.dx = dx * scale;
  touchMove.dy = dy * scale;
  knob.style.transform = `translate(calc(-50% + ${touchMove.dx * radius}px), calc(-50% + ${touchMove.dy * radius}px))`;
}
stick.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touchMove.active = true;
  stick.setPointerCapture(e.pointerId);
  updateStick(e);
});
stick.addEventListener('pointermove', (e) => {
  if (touchMove.active && stick.hasPointerCapture(e.pointerId)) updateStick(e);
});
function releaseStick() {
  touchMove.dx = 0;
  touchMove.dy = 0;
  touchMove.active = false;
  knob.style.transform = 'translate(-50%, -50%)';
}
stick.addEventListener('pointerup', releaseStick);
stick.addEventListener('pointercancel', releaseStick);
$('fireBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  touchFiring = true;
  $('fireBtn').setPointerCapture(e.pointerId);
});
$('fireBtn').addEventListener('pointerup', () => { touchFiring = false; });
$('fireBtn').addEventListener('pointercancel', () => { touchFiring = false; });
$('dashBtn').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  queueDash();
});
$('sndBtn').addEventListener('click', () => {
  unlockAudio();
  setMuted(!muted);
});
$('sndBtn').addEventListener('mousedown', (e) => e.stopPropagation());
$('setBtn').addEventListener('mousedown', (e) => e.stopPropagation());

// Invoer gaat alleen naar de server als er iets verandert (plus af en toe een teken van leven).
let lastInput = '';
let lastInputAt = 0;
setInterval(() => {
  if (!joined || !ws || ws.readyState !== 1) return;
  const { dx, dy } = getMove();
  const fire = firing || touchFiring || keys[' '] ? 1 : 0;
  const ang = Math.round(me.ang * 100) / 100;
  if (fire && me.alive) sfx('shoot');
  const state = `${dx},${dy},${ang},${fire}`;
  const now = performance.now();
  if (state === lastInput && !dashSend && now - lastInputAt < 500) return;
  lastInput = state;
  lastInputAt = now;
  ws.send(JSON.stringify({ t: 'input', dx, dy, ang, f: fire, d: dashSend ? 1 : 0 }));
  dashSend = false;
}, 33);

setInterval(() => {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ t: 'ping', ts: performance.now() }));
}, 2000);

function doJoin() {
  unlockAudio();
  $('name').blur();
  const name = $('name').value.trim();
  playerStore.setName(name);
  $('joinBtn').disabled = true;
  $('status').textContent = '';
  ws.send(JSON.stringify({ t: 'join', name, cid: playerStore.cid() }));
}
$('joinBtn').addEventListener('click', doJoin);
$('name').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !$('joinBtn').disabled) doJoin();
});
$('name').value = playerStore.name();
