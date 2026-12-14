'use strict';

/**
 * HUD: scorebord, wedstrijdbalk, eigen spelerspaneel, aftellen, eindscherm (updateHud),
 * de banner-tekst (banner) en de killfeed (addKillfeed).
 */

/* ---------- HUD ---------- */
const fmtTime = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
const weaponOf = (i) => (cfg.weapons[i] || cfg.weapons[0]);

function updateHud(s) {
  const B = BIOMES[biome];
  let main;
  let sub;
  if (s.ph === 'countdown') {
    main = 'Maak je klaar!';
    sub = `${B.icon} ${B.name} · eerste tot ${s.lim} punten`;
  } else if (s.ph === 'over') {
    main = '🏆 Einde!';
    sub = 'Volgende arena komt zo';
  } else {
    main = s.mt < 0 ? '⏱ ∞' : `⏱ ${fmtTime(s.mt)}`;
    sub = s.ot ? 'VERLENGING! Het eerstvolgende punt wint' : `${B.icon} ${B.name} · eerste tot ${s.lim} punten`;
  }
  const top = `${main}<small>${sub}</small>`;
  if (top !== lastTop) {
    $('matchbar').innerHTML = top;
    lastTop = top;
  }
  $('matchbar').classList.toggle('ot', !!s.ot);

  const best = Math.max(0, ...s.p.map((r) => r[7]));
  tense = s.ph === 'play' && (s.ot || best >= s.lim - 3);

  const list = [...s.p].sort((a, b) => b[7] - a[7] || a[0] - b[0]);
  const scores = list
    .map((r) => {
      const info = roster.get(r[0]) || { name: '?', color: '#888', slot: 0 };
      const w = weaponOf(r[10]);
      const ammo = w.ammo ? ` ${r[11]}` : '';
      const pct = clamp((r[7] / s.lim) * 100, 0, 100);
      return `<div class="sc ${r[0] === myId ? 'me' : ''} ${r[5] ? '' : 'dead'}" style="border-left-color:${info.color}">` +
        `<span class="av">${cfg.avatars[info.slot]}</span>` +
        `<span class="nm">${esc(info.name)}${info.bot ? ' <small>bot</small>' : ''}${r[12] & 64 ? ' 👑' : ''}${r[21] ? ` <small>🏆${r[21]}</small>` : ''}</span>` +
        `<b class="pt">${r[7]}</b>` +
        `<span class="sub"><span>${r[5] ? w.icon + ammo : '💤'}</span><span>⚔️ ${r[8]} · 💀 ${r[9]}${r[15] >= 2 ? ` · 🔥${r[15]}` : ''}</span></span>` +
        `<div class="bar score"><i style="width:${pct}%;background:${info.color}"></i></div></div>`;
    })
    .join('');
  if (scores !== lastScores) {
    $('scores').innerHTML = scores;
    lastScores = scores;
  }

  const mine = s.pm.get(myId);
  if (mine) {
    $('hptxt').textContent = `❤️ ${Math.max(0, Math.ceil(mine[4]))} HP`;
    $('streak').textContent = mine[15] >= 2 ? `🔥 ${mine[15]}` : '';
    $('hpbar').style.width = `${clamp(mine[4], 0, 100)}%`;
    $('shbar').style.width = `${clamp(mine[16], 0, 100)}%`;
    const w = weaponOf(mine[10]);
    $('wname').textContent = `${w.icon} ${w.name}`;
    $('wammo').textContent = w.ammo ? `${mine[11]} / ${w.ammo}` : '∞';
    $('dashbar').style.width = `${mine[13]}%`;
    $('dashwrap').classList.toggle('ready', mine[13] >= 100);
    $('peelbar').style.width = `${mine[14]}%`;
    $('peelwrap').classList.toggle('ready', mine[14] >= 100);
    $('dashBtn').classList.toggle('cool', mine[13] < 100);
    $('peelBtn').classList.toggle('cool', mine[14] < 100);
    const buffs = [];
    if (mine[18] > 0) buffs.push(`<span>⭐ Superster ${Math.ceil(mine[18] / 10)}s</span>`);
    if (mine[19] > 0) buffs.push(`<span>⚡ Turbo ${Math.ceil(mine[19] / 10)}s</span>`);
    if (mine[20] > 0) buffs.push(`<span>👟 Sneller ${Math.ceil(mine[20] / 10)}s</span>`);
    if (mine[12] & 8) buffs.push('<span>🥶 Vertraagd</span>');
    if (mine[12] & 64) buffs.push('<span>👑 Kroon!</span>');
    const html = buffs.join('');
    if ($('buffs').innerHTML !== html) $('buffs').innerHTML = html;
    $('vignette').classList.toggle('low', !!mine[5] && mine[4] < 30);

    const rs = $('respawn');
    if (!mine[5] && s.ph !== 'idle') {
      rs.style.display = 'block';
      const who = lastKiller ? `${avatarOf(lastKiller)} ${esc(nameOf(lastKiller))} pakte je af!` : 'Au! Dat deed pijn!';
      rs.innerHTML = `💥 ${who}<small>Je doet zo weer mee</small><b>${Math.max(1, Math.ceil(mine[17] / 10))}</b>`;
    } else {
      rs.style.display = 'none';
    }
  }

  const count = $('count');
  if (s.ph === 'countdown' && s.tm >= 1) {
    count.style.display = 'block';
    if (s.tm !== lastCount) {
      lastCount = s.tm;
      count.textContent = s.tm;
      count.classList.remove('pop');
      void count.offsetWidth;
      count.classList.add('pop');
      sfx('count');
    }
  } else {
    count.style.display = 'none';
    lastCount = -1;
  }

  const over = s.ph === 'over' && s.res;
  $('over').classList.toggle('hidden', !over);
  if (over) {
    const win = s.res[0];
    $('overTitle').innerHTML = win[0] === myId ? '🏆 Jij wint! 🎉' : `🏆 ${avatarOf(win[0])} ${esc(nameOf(win[0]))} wint!`;
    $('overInfo').textContent = win[0] === myId ? 'Wat een held! Wie wordt de volgende winnaar?' : 'Goed gespeeld! Op naar de volgende arena.';
    const medals = ['🥇', '🥈', '🥉', '4️⃣'];
    $('overTable').innerHTML =
      '<tr><th></th><th>Speler</th><th>Punten</th><th>⚔️</th><th>💀</th><th>👑 sec</th><th>🔥</th><th>🎯</th></tr>' +
      s.res
        .map((r, i) => `<tr class="${i === 0 ? 'first' : ''}"><td>${medals[i]}</td><td>${avatarOf(r[0])} ${esc(nameOf(r[0]))}</td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td><td>${r[5]}</td><td>${r[6]}%</td></tr>`)
        .join('');
    $('overTimer').textContent = `Nieuwe ronde over ${s.tm}s…`;
  }
}

function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('show');
  void b.offsetWidth;
  b.classList.add('show');
}

function addKillfeed(killer, victim, w) {
  const el = document.createElement('div');
  el.className = 'kf';
  const who = (id) => `<span style="color:${colorOf(id)}">${avatarOf(id)} ${esc(nameOf(id))}</span>`;
  el.innerHTML = killer ? `${who(killer)} ${weaponOf(w).icon} ${who(victim)}` : `${who(victim)} 💥`;
  if (killer === myId || victim === myId) el.classList.add('mine');
  const box = $('killfeed');
  box.insertBefore(el, box.firstChild);
  while (box.children.length > 5) box.removeChild(box.lastChild);
  setTimeout(() => el.remove(), 6000);
}
