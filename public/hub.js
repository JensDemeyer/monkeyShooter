'use strict';

/**
 * Startscherm (public/index.html): haalt elke paar seconden /api/games op en tekent per game een kaartje
 * met live info (spelers, admin, gesloten…). Alles wat bij een game hoort (plaatjes, kleuren, namen van
 * fases) komt uit de game zelf (games/<id>/index.js), dus dit bestand kent geen enkele game bij naam.
 */

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLOR = /^#[0-9a-f]{3,8}$/i;

$('name').value = playerStore.name();
$('name').addEventListener('input', () => playerStore.setName($('name').value.trim()));

function chips(g) {
  const out = [];
  if (g.humans === 0) out.push('<span class="chip">✨ Leeg: jij wordt admin 👑</span>');
  else out.push(`<span class="chip">👥 ${g.humans} ${g.humans === 1 ? 'speler' : 'spelers'}${g.players > g.humans ? ` + ${g.players - g.humans} 🤖` : ''} · max ${g.max}</span>`);
  if (g.humans > 0) out.push(`<span class="chip">${esc((g.phases && g.phases[g.phase]) || g.phase)}</span>`);
  if (g.admin) out.push(`<span class="chip">👑 ${esc(g.admin)}</span>`);
  if (g.joinMode === 'approve') out.push('<span class="chip warn">✋ Toelating nodig</span>');
  if (g.joinMode === 'locked') out.push('<span class="chip warn">🔒 Gesloten</span>');
  if (g.paused) out.push('<span class="chip warn">⏸️ Gepauzeerd</span>');
  return out.join('');
}

// Het plaatje bovenaan de kaart: emoji's en een kleurverloop uit games/<id>/index.js (veld 'card').
function artOf(g) {
  const card = g.card || {};
  const emoji = Array.isArray(card.art) && card.art.length ? card.art : [g.icon];
  const colors = Array.isArray(card.colors) ? card.colors.filter((c) => COLOR.test(c)) : [];
  const style = colors.length === 2 ? ` style="background:linear-gradient(135deg,${colors[0]},${colors[1]})"` : '';
  return `<div class="art"${style}>${emoji.map((e) => `<span>${esc(e)}</span>`).join('')}</div>`;
}

let built = false;
function render(list) {
  if (!built) {
    $('games').innerHTML = list.map((g) =>
      `<a class="card" data-game="${esc(g.id)}" href="${esc(g.id)}/">` +
      artOf(g) +
      `<div class="info"><h2>${esc(g.icon)} ${esc(g.name)}</h2><span class="kind">${esc(g.kind)}</span>` +
      `<p class="blurb">${esc(g.blurb)}</p><div class="live"></div><div class="go">Spelen ▶</div></div></a>`).join('');
    built = true;
  }
  for (const g of list) $('games').querySelector(`[data-game="${g.id}"] .live`).innerHTML = chips(g);
}

async function poll() {
  try {
    const res = await fetch('api/games', { cache: 'no-store' });
    const data = await res.json();
    $('offline').hidden = true;
    render(data.games);
    $('urls').innerHTML = data.urls.map((u) => `<div>${esc(u)}</div>`).join('') || esc(location.origin);
  } catch {
    $('offline').hidden = false;
  }
}
poll();
setInterval(() => { if (!document.hidden) poll(); }, 2500);
document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
