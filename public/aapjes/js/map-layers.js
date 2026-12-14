'use strict';

/**
 * Kaartlagen per wereld: het geschilderde veld bewaren (makeBg), emoji-plaatjes vooraf maken
 * (warmSprites) en alles wat per kaart vast ligt eenmalig op een eigen laag zetten (buildMapLayers).
 */

/* ---------- tekenen ---------- */
// Het geschilderde veld wordt per wereld bewaard: terug naar een eerdere wereld kost dan niets.
function makeBg() {
  const { w, h } = cfg.world;
  let c = bgCache.get(biome);
  if (c) bgCache.delete(biome);
  else c = paintBackground(biome, w, h);
  bgCache.set(biome, c);
  while (bgCache.size > 3) bgCache.delete(bgCache.keys().next().value);
  bg = c;
  ambient = makeAmbient(w, h);
  warmSprites();
  document.body.style.background = BIOMES[biome].page;
  buildMapLayers();
}

// Emoji-plaatjes worden pas gemaakt als ze voor het eerst nodig zijn; dat doen we liever nu dan midden in een golf.
function warmSprites() {
  for (const t of BIOMES[biome].trees) sprite(t);
  for (const m of cfg.mtypes) sprite(m.emoji, BIOMES[biome].hue);
  for (const e of ['💣', '✨', '👑', '🔥', '❗', '👻', ...PICKUP_SPRITES]) sprite(e);
  // De baas van deze wereld (golf 5, 10, …) staat klaar voordat hij verschijnt.
  const boss = cfg.bosses && cfg.bosses[biome % cfg.bosses.length];
  if (boss) {
    sprite(boss.emoji, boss.hue);
    sprite(boss.hat);
  }
}

// Alles wat per kaart vast ligt (achtergrond, modderplassen, rotsen) wordt hier één keer gemaakt, niet elk beeld opnieuw.
function buildMapLayers() {
  if (!cfg || !bg) return;
  if (!ground) {
    ground = document.createElement('canvas');
    ground.width = cfg.world.w;
    ground.height = cfg.world.h;
    groundCtx = ground.getContext('2d');
  }
  groundCtx.drawImage(bg, 0, 0);
  for (const z of mapData.zones) if (z[0] === 0) paintMud(groundCtx, z, biome);
  rockCache.clear();
  for (const o of mapData.obs) if (o[0] === 1) rockCache.set(o, rockSprite(o, biome));
}
