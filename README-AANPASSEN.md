# 🛠️ Aanpassen: zo zit de game-hub in elkaar

Deze uitleg is voor wie de **code** wil veranderen: een nieuw wapen, een nieuwe klas, een regel erbij, of een hele nieuwe game. Wil je alleen **spelen**? Dan is [README.md](README.md) wat je zoekt.

Je hebt basiskennis van JavaScript nodig. Er is **geen framework en geen bouwstap**: de server is gewone Node.js, de browser draait gewone JavaScript. Bestand opslaan, server herstarten of pagina verversen, klaar.

---

## Inhoud

1. [Het grote plaatje](#1-het-grote-plaatje)
2. [De mappen](#2-de-mappen)
3. [De gouden regel: games blijven gescheiden](#3-de-gouden-regel-games-blijven-gescheiden)
4. [Aan de slag: draaien, testen, herstarten](#4-aan-de-slag-draaien-testen-herstarten)
5. [Hoe een toetsaanslag op het scherm komt](#5-hoe-een-toetsaanslag-op-het-scherm-komt)
6. [Het gamemodule-contract](#6-het-gamemodule-contract)
7. [Regels voor de admin toevoegen](#7-regels-voor-de-admin-toevoegen)
8. [Bananen-battle: waar vind ik wat?](#8-bananen-battle-waar-vind-ik-wat)
9. [Aapjes-aanval: waar vind ik wat?](#9-aapjes-aanval-waar-vind-ik-wat)
10. [Een nieuwe game toevoegen](#10-een-nieuwe-game-toevoegen)
11. [Het netwerkprotocol](#11-het-netwerkprotocol)
12. [Tests: wat bewaakt wat?](#12-tests-wat-bewaakt-wat)
13. [Snelheid: regels die we aanhouden](#13-snelheid-regels-die-we-aanhouden)

---

## 1. Het grote plaatje

```
 BROWSER (per speler)                          SERVER (één Node-proces)
┌──────────────────────────┐   WebSocket     ┌──────────────────────────────────────────┐
│ public/<game>/           │ ◄─────────────► │ server.js        HTTP + WebSocket-ingang │
│   index.html, style.css  │  /ws/<game>     │   │                                      │
│   js/…  (tekent, geluid, │                 │   ├─ lib/static.js   serveert public/     │
│          toetsen, HUD)   │                 │   └─ lib/room.js     één "kamer" per game │
│ public/shared/           │                 │        │  admin, kicken, toegang, pauze   │
│   admin.js (⚙️-paneel)   │                 │        ▼                                  │
└──────────────────────────┘                 │   games/<game>/  de echte spelregels      │
                                             │   lib/loop.js    60 Hz-klok voor alle games│
                                             └──────────────────────────────────────────┘
```

Drie ideeën houden alles bij elkaar:

1. **De server is de baas.** Alle spelregels (schade, punten, botsingen, bots) draaien op de server. De browser stuurt alleen wat je *wilt* (lopen, richten, schieten) en tekent wat de server terugstuurt.
2. **Elke game is een losse module** in `games/<id>/`. De motor (`lib/` en `server.js`) kent geen enkele game bij naam: hij praat met elke game via hetzelfde [contract](#6-het-gamemodule-contract).
3. **De server rekent met vaste stapjes** van 1/60 seconde en stuurt zo'n 30 keer per seconde een *snapshot* (een momentopname van alles wat de speler moet zien). De browser maakt daar vloeiende beweging van door tussen twee snapshots te interpoleren.

---

## 2. De mappen

```
.
├── README.md              uitleg om te spelen (voor beginners)
├── README-AANPASSEN.md    dit bestand
├── start.bat              Windows: dubbelklik om de server te starten
├── open-firewall.bat      Windows: laat andere laptops verbinden (als administrator)
├── package.json           npm-scripts (start, test) en de ene dependency: ws
├── server.js              OPSTARTPUNT: HTTP-server, WebSocket-routing, maakt een Room per game
│
├── lib/                   GEDEELDE SERVER-MOTOR (kent geen enkele game bij naam)
│   ├── room.js            een kamer per game: spelers, admin, kicken/weren, toegang, pauze, snapshots versturen
│   ├── loop.js            de klok: vaste 60 Hz-stappen, ± 30 snapshots per seconde
│   ├── rules.js           regel-schema: valideren en standaardwaarden (voor het admin-paneel)
│   └── static.js          statische bestanden met geheugen-cache, gzip en ETag
│
├── games/                 DE SPELREGELS, één map per game (server-kant)
│   ├── index.js           ★ de lijst van alle games: hier meld je een nieuwe game aan
│   ├── battle/            Bananen-battle   (zie hoofdstuk 8)
│   └── aapjes/            Aapjes-aanval    (zie hoofdstuk 9)
│
├── public/                WAT DE BROWSER KRIJGT
│   ├── index.html         startscherm (kiezen tussen de games)
│   ├── hub.js, hub.css    startscherm-code: kent geen game bij naam, leest alles uit /api/games
│   ├── shared/            gedeeld door alle games: admin.js + admin.css (⚙️-paneel), store.js (naam onthouden)
│   ├── battle/            browser-kant van Bananen-battle: index.html, style.css, js/…
│   └── aapjes/            browser-kant van Aapjes-aanval:  index.html, style.css, js/…
│
├── test/                  tests van de GEDEELDE delen + de bewakers
│   ├── helpers.js         start een echte server voor een test
│   ├── fake-game.js       een minuscuul nepspel (ook het kortste voorbeeld van het contract)
│   ├── room.test.js       admin, kicken, weren, toegang, pauze … (op het nepspel)
│   ├── loop.test.js       de 60 Hz-klok
│   ├── server.test.js     statische bestanden, /api/games
│   ├── contract.test.js   ★ controleert ELKE game uit games/index.js tegen het contract
│   └── isolation.test.js  ★ bewaakt dat de games gescheiden blijven
│
└── tools/cloudflared.exe  optioneel: spelen via internet (zie README.md)
```

Elke game heeft ook zijn **eigen tests** in `games/<id>/test/`.

---

## 3. De gouden regel: games blijven gescheiden

Je moet **één game kunnen aanpassen zonder een andere te breken**. Daarom gelden deze afspraken, en `test/isolation.test.js` controleert ze bij elke `npm test`:

| Regel | Betekenis |
|---|---|
| 🔒 **Een game importeert alleen uit zichzelf, uit `lib/`, en (in tests) uit `test/helpers.js`.** | In `games/battle/` komt nooit een `require('../aapjes/…')` voor, en andersom. |
| 🔒 **Een webpagina laadt alleen eigen bestanden en `../shared/`.** | `public/battle/` verwijst nooit naar `public/aapjes/`. |
| 🔒 **Gedeelde delen kennen geen game bij naam.** | `lib/`, `server.js`, `public/shared/` en het startscherm bevatten nergens het woord `battle` of `aapjes`. Wat een game daarvoor nodig heeft (naam, plaatje, kleuren) levert hij zelf aan in zijn `index.js`. |
| 🔒 **Elke game-map staat in `games/index.js`.** | Zo blijft er geen vergeten map slingeren. |

**Wat betekent dat voor jou?**

- ✅ Alles in `games/battle/` en `public/battle/` aanpassen kan **geen** effect hebben op Aapjes-aanval (en omgekeerd).
- ⚠️ Alles in `lib/`, `server.js` en `public/shared/` wordt door **alle** games gebruikt. Pas je daar iets aan, draai dan altijd alle tests (`npm test`) en probeer beide games.
- 🧪 `test/contract.test.js` draait voor elke game dezelfde controles. Maak je een fout in het contract van één game, dan wijst die test precies de game en het onderdeel aan.

---

## 4. Aan de slag: draaien, testen, herstarten

Eerst alles klaarzetten (eenmalig): zie [README.md](README.md). Daarna:

| Wat | Commando |
|---|---|
| Server starten | `npm start` |
| Alle tests draaien | `npm test` |
| Alleen de tests van één game | `node --test "games/battle/test/*.test.js"` |
| Eén testbestand | `node --test test/room.test.js` |
| Op een andere poort starten (PowerShell) | `$env:PORT=3001; npm start` |

**Wanneer moet ik wat herstarten?**

| Je hebt aangepast… | Doe dit |
|---|---|
| iets in `games/`, `lib/` of `server.js` (server-code) | Stop de server (**Ctrl + C**) en start hem opnieuw (`npm start`). De spelers in de browser verbinden zichzelf daarna weer. |
| iets in `public/` (browser-code, plaatjes, CSS) | **Niets herstarten**: ververs de pagina met **Ctrl + F5**. De server merkt zelf dat het bestand veranderd is. |

**Handig bij het zoeken van fouten**

- Browser: druk op **F12** en kijk op het tabblad *Console* voor rode foutmeldingen.
- Server: fouten verschijnen in het venster waar `npm start` draait.
- Wil je snel iets uitproberen zonder te spelen? Bij een test kun je een game direct aanmaken: `const game = require('./games/battle').create(); game.addPlayer('Test'); game.step(1/60);`.

---

## 5. Hoe een toetsaanslag op het scherm komt

Volg één speler die op de spatiebalk drukt in een game:

1. **Browser** (`public/<game>/js/input.js`): de toets wordt onthouden. Ongeveer 30× per seconde stuurt de client `{ t: 'input', dx, dy, ang, f: 1, … }` naar de server, maar alleen als er iets veranderd is.
2. **`server.js`** ziet de WebSocket-verbinding op `/ws/<game>` en geeft hem aan de `Room` van die game.
3. **`lib/room.js`** herkent dat het een `input`-bericht is en roept `game.setInput(speler, bericht)` aan. Een `admin`-bericht gaat naar `room.admin()`, andere berichten naar `mod.message()` van de game.
4. **`lib/loop.js`** laat 60× per seconde `room.advance()` lopen; die roept `game.step(1/60)` aan. De game verwerkt de invoer: de speler schiet, er komt een kogel bij.
5. Ongeveer elke 33 ms roept de kamer `game.snapshot()` aan en stuurt het resultaat (compact JSON) naar elke speler.
6. **Browser** (`js/network.js`): de snapshot wordt bewaard. Het teken-gedeelte (`js/render.js`) loopt iets *achter* (± 70–200 ms) en interpoleert tussen twee snapshots. Daardoor beweegt alles vloeiend, ook bij een onregelmatige verbinding.
7. Gebeurtenissen (een schot, een kill, een explosie) zitten in `snapshot.ev`. De client speelt daar geluid en effecten bij af (`js/effects.js`).

Eén eigen uitzondering: **je eigen speler** wordt op de client meteen voorspeld (hij beweegt direct mee met je toetsen) en zacht bijgestuurd naar wat de server zegt. Daardoor voelt lopen direct, ook met wat vertraging.

---

## 6. Het gamemodule-contract

Elke game is een map `games/<id>/` met een `index.js` dat een object exporteert. Dat object is het **contract** met de motor (`lib/room.js`). Het kortste complete voorbeeld is [`test/fake-game.js`](test/fake-game.js); de echte games zijn [`games/battle/index.js`](games/battle/index.js) en [`games/aapjes/index.js`](games/aapjes/index.js).

### Wat staat in `index.js`

| Veld | Verplicht? | Wat is het? |
|---|---|---|
| `id` | ✅ | Korte naam, alleen `a-z 0-9 -`. Bepaalt de URL (`/<id>/`), de WebSocket (`/ws/<id>`) en de mapnamen. |
| `name`, `icon`, `kind`, `blurb` | ✅ | Naam, emoji, korte soort (bijv. "Tegen elkaar") en een of twee zinnen uitleg voor het startscherm. |
| `card` | ➖ | `{ art: ['🥥','🍌','🚀'], colors: ['#ffe58a','#ffb86b'] }`: plaatje en kleurverloop van het kaartje op het startscherm. |
| `phases` | ➖ | Leesbare namen voor `game.phase`, bijv. `{ idle: 'Leeg', play: 'Bezig' }`. |
| `schema` | ✅ | De lijst met regels die de admin kan aanpassen ([hoofdstuk 7](#7-regels-voor-de-admin-toevoegen)). |
| `presets` | ✅ | Vaste instellingen met één klik: `[{ id, name, icon, desc, rules }]`. |
| `actions` | ➖ | Extra knoppen onder *Beheer*: `[{ id, label }]`. Een klik stuurt `{ t:'admin', a:id }` naar `admin()`. |
| `create()` | ✅ | Maakt een nieuwe, lege game (een object, zie hieronder). |
| `welcome(game, speler)` | ✅ | Geeft een object met alles wat de client één keer nodig heeft (wereldmaten, lijst wapens, enz.). `id` en `color` voegt de kamer zelf toe. |
| `intro(game, speler)` | ✅ | Lijst berichten die direct na het welkom naar die speler gaan (bijv. de kaart). |
| `message(room, ws, msg)` | ➖ | Berichten die de motor niet kent (bijv. `{ t:'cls' }`). `ws.player` is de speler. |
| `admin(room, ws, msg)` | ➖ | Extra admin-acties. Geef `true` terug als je de actie kent, anders `false`. Roep daarna `room.syncRoster()` aan als de spelerslijst veranderd is. |
| `afterSend(room)` | ➖ | Wordt na elke snapshot aangeroepen (bijv. om iets alleen naar één speler te sturen). |

### Wat moet het object van `create()` kunnen

`players` (een `Map` van id naar speler), `phase` (`'idle'` zolang er geen mens is), `rules`, `rosterDirty`, `mapDirty` en deze methodes:

| Methode | Wat doet het |
|---|---|
| `addPlayer(naam, opts)` | Nieuwe speler (of bot bij `opts.bot`); geeft `null` als de game vol is. |
| `removePlayer(id)` | Speler weg. Zonder mensen gaat de game terug naar `idle`. |
| `roster()` | `[{ id, name, color, slot, bot, skill }]` voor de spelerslijst. |
| `humanCount()` / `maxPlayers()` | Aantal mensen / maximum. |
| `setRules(patch)` | Past regels toe (gebruik `applyRules` uit `lib/rules.js`) en geeft de gewijzigde sleutels terug. |
| `setInput(speler, bericht)` | Verwerkt de invoer van een speler. Vertrouw nooit wat de client stuurt: controleer getallen! |
| `step(dt)` | Eén rekenstap (altijd `1/60`). |
| `snapshot()` | Het bericht voor alle spelers. Moet `t: 's'` hebben. De kamer zet er zelf `ts` bij. |
| `mapMsg()` | Het kaartbericht, ook gebruikt bij `mapDirty`. |
| `command(naam)` | Voor `actions` (bijv. `'restart'`). |
| `dismissBot(id)` | Een bot wegsturen (de admin klikt op ✖ bij een bot). |

> ✅ Je hoeft dit niet uit je hoofd te leren: **`npm test` controleert het contract** van elke game (`test/contract.test.js`) en zegt precies wat er ontbreekt.

---

## 7. Regels voor de admin toevoegen

De admin past regels aan in het ⚙️-paneel. Het paneel **tekent zichzelf** uit het `schema`, dus voor een nieuwe regel hoef je **niets in de browser te bouwen**. Je doet twee dingen: de regel beschrijven en de game er iets mee laten doen.

**Stap 1: beschrijf de regel** in `games/<id>/rules.js` (bij `RULES`):

```js
{ key: 'respawn', group: 'Wedstrijd', label: 'Terugkomtijd', icon: '💤', type: 'range', min: 1, max: 10, step: 1, default: 3, unit: 's' },
```

De vier soorten:

| `type` | Extra velden | Wordt in het paneel een… |
|---|---|---|
| `range` | `min`, `max`, `step`, `default`, optioneel `unit`, `zero` (tekst bij 0, bijv. `'∞'`) | schuifbalk |
| `select` | `options: [{ v, label }]`, `default` | knoppen (of lijstje bij veel opties) |
| `toggle` | `default: true/false` | aan/uit-schakelaar |
| `multi` | `options: [{ v, label, icon }]` (standaard staat alles aan) | vinkjes (chips) |

Een `hint` toont een uitleg onder de regel; `group` bepaalt onder welke kop hij komt te staan.

**Stap 2: gebruik de waarde** in de game, via `this.rules.respawn`. De server controleert elke waarde (begrenzen, afronden op `step`, onbekende opties negeren) voordat hij in `rules` terechtkomt, dus je kunt erop vertrouwen.

**Stap 3 (alleen als de client het moet weten):** `rules` gaat bij elke wijziging mee in het `roster`-bericht, dus de client kan `rules.respawn` gewoon lezen.

**Presets:** zet de nieuwe regel (met waarde) in de presets in dezelfde `rules.js`. De contracttest controleert dat elke preset-waarde geldig is.

---

## 8. Bananen-battle: waar vind ik wat?

Een 1-tegen-1-tegen-1 arena-shooter voor 2 tot 4 spelers, met bots, wapens op de grond, de Gouden Kroon en zes werelden.

### Server: `games/battle/`

| Bestand | Wat staat erin |
|---|---|
| `index.js` | De koppeling met de hub ([contract](#6-het-gamemodule-contract)): naam, kaartje, schema, presets, `welcome`, extra admin-acties (`addBot`, `botSkill`, `restart`, `finish`). |
| `game.js` | **De kern** van `class Game`: spelers en bots-beheer, `setRules`, de wedstrijd-flow (`newMatch`, `checkEnd`, `endMatch`), de hoofdlus `step()` en `snapshot()`. Onderaan worden de losse onderdelen (hieronder) aan `Game` gehangen. |
| `config.js` | Vaste getallen en tabellen: tempo, rol, kleuren, namen van bots, **`WEAPONS`**, soorten power-ups en hun kans. |
| `rules.js` | Wat de admin kan aanpassen: **`RULES`** (het schema), `PRESETS`, `BOT_SKILLS` (hoe goed bots zijn), `BIOME_OPTIONS`. |
| `maps.js` | De arena-generator: bomen, rotsen, kratten, modder, portalen, boostpads. Alles is gespiegeld, dus eerlijk. |
| `movement.js` | Lopen, rollen, botsen met bomen en rotsen, zones (modder, genezen, boost), portalen, spawnen, schieten-op-commando. |
| `combat.js` | Kogels, schade, doodgaan en punten, explosies, bananenschillen. |
| `pickups.js` | Wapens en power-ups op de grond: wat verschijnt waar, wat doet het. |
| `hazards.js` | De rode waarschuwingscirkels en de **gebeurtenis per wereld** (mijnen, meteoren, sneeuwstorm, UFO…). |
| `crown.js` | De Gouden Kroon. |
| `bots.js` | De AI van de bots (doelwit kiezen, ontwijken, richten met voorspellen, schillen leggen). |
| `util.js` | Kleine hulpjes (`clamp`, `rand`, `shuffle`, …). |
| `test/` | `arena`, `combat`, `match`, `bots` (spelregels zonder netwerk) en `network` (via de echte server). |

> 🧩 **Hoe hangen de onderdelen aan `Game`?** `movement.js`, `combat.js`, `pickups.js`, `hazards.js`, `crown.js` en `bots.js` zijn "mixins": een bestand met `module.exports = { methode() {…}, … }`. Onderaan `game.js` staat `Object.assign(Game.prototype, require('./combat'), …)`. Daardoor is `this.fire()` of `this.hurt()` overal in `Game` gewoon beschikbaar, maar staat de code netjes per onderwerp bij elkaar. Een nieuw onderdeel toevoegen? Maak zo'n bestand en voeg het toe aan die regel.

### Browser: `public/battle/`

De scripts zijn gewone `<script>`-bestanden die **in deze volgorde** worden geladen (zie `index.html`); ze delen één globale scope. Verander de volgorde dus niet zomaar.

| Bestand | Wat staat erin |
|---|---|
| `index.html`, `style.css` | De pagina (join-scherm, HUD, knoppen voor aanraken) en alle opmaak. |
| `js/art.js` | Emoji-plaatjes (`sprite`), de zes werelden (`BIOMES`) en de schilders van de achtergrond (`PAINTERS`). |
| `js/art-objects.js` | Tekenen van bomen, rotsen, kratten, zones, rode cirkels, **kogels per wapen** (`drawBullet`) en zweefdeeltjes. |
| `js/state.js` | De gedeelde variabelen (`cfg`, `snaps`, `me`, `view` …) en kleine hulpjes. |
| `js/audio.js` | Geluidseffecten, **schotgeluiden per wapen** (`SHOT_SOUNDS`) en de muziek (per wereld een eigen toonsoort en tempo). |
| `js/network.js` | Verbinden, berichten verwerken, de spelerslijst, de kaart, en de **vloeiende-beweging-instelling** (`onSnap`). |
| `js/hud.js` | Scorebord, tijd, gezondheid, killfeed, "Nieuwe ronde"-scherm. |
| `js/effects.js` | Deeltjes en drijvende cijfers, en `handleEvent`: wat er gebeurt bij elke gebeurtenis uit de server. |
| `js/local.js` | Je eigen speler meteen laten bewegen (voorspelling) en de indeling van het venster. |
| `js/render.js` | Het speelveld tekenen: spelers, power-ups, kogels, `drawWorld` en de beeldlus `frame`. |
| `js/input.js` | Toetsen, muis, aanraakknoppen, invoer versturen, meedoen. |
| `js/main.js` | De laatste regel: verbinden en de beeldlus starten. |

### Veelvoorkomende aanpassingen

**🔫 Een wapen bijstellen** (schade, tempo, bereik): pas de getallen aan in `WEAPONS` in `games/battle/config.js`. Server herstarten, klaar.

**🔫 Een nieuw wapen toevoegen**
1. `games/battle/config.js`: zet een regel **onderaan** `WEAPONS`: `{ id, name, icon, dmg, rate, speed, life, count, spread, r, ammo, kb }`, eventueel met `pierce` (dwars door), `splash` (explosie), `bounce` (stuiteren) of `slow`.
2. `public/battle/js/audio.js`: voeg een geluid toe onderaan `SHOT_SOUNDS` (de plek in de lijst = het nummer van het wapen).
3. `public/battle/js/art-objects.js`: voeg in `drawBullet` een tak toe voor jouw wapennummer (hoe de kogel eruitziet).
4. Het wapen verschijnt automatisch op de grond, in het admin-paneel onder *Wapens op de grond* en in de presets: die lijsten worden uit `WEAPONS` gemaakt.

**📏 Een regel voor de admin toevoegen:** zie [hoofdstuk 7](#7-regels-voor-de-admin-toevoegen). Bestand: `games/battle/rules.js`; lees de waarde met `this.rules.<naam>`.

**🤖 Bots slimmer of dommer maken:** pas `BOT_SKILLS` aan in `games/battle/rules.js`. Per niveau: `err` (richtfout), `react` (reactietijd), `dodge` (kogels ontwijken), `peel` (schillen leggen), `lead` (hoe ver vooruit richten), `speed` (looptempo). De AI zelf staat in `bots.js`.

**🏁 Hoe je punten krijgt veranderen:** `combat.js` (`kill()` geeft het punt en de bonus voor een reeks), `crown.js` (punten per paar seconden kroon), `game.js` (`checkEnd()`: wanneer de ronde eindigt).

**🌋 De gebeurtenis van een wereld veranderen:** `games/battle/hazards.js`, functie `updateEnv` (een `case` per wereld). De tekst die de spelers zien staat in `ENV_TEXT` in `public/battle/js/effects.js`.

**🎁 Een nieuwe power-up:**
1. `games/battle/config.js`: een nieuwe `P_…`-soort en een gewicht in `PICKUP_WEIGHTS` (hoe vaak hij voorkomt).
2. `games/battle/pickups.js`: wat gebeurt er in `applyPickup`.
3. `public/battle/js/effects.js`: icoon, kleur en tekst (`PICK_ICONS`, `PICK_GLOW`, `PICK_TEXT`).

**🗺️ Een nieuwe wereld toevoegen** (de zevende)
1. `games/battle/maps.js`: `BIOME_COUNT` verhogen.
2. `games/battle/rules.js`: een optie erbij in `BIOME_OPTIONS`.
3. `games/battle/hazards.js`: een `case` in `updateEnv` voor de gebeurtenis van de wereld.
4. `public/battle/js/art.js`: een nieuw item in `BIOMES` (kleuren, bomen, rotsen…) **en** een schilder op dezelfde plek in `PAINTERS`.
5. `public/battle/js/audio.js`: een waarde erbij in `MUSIC_ROOTS`, `MUSIC_TEMPO` en `MUSIC_MINOR`.
6. `public/battle/js/effects.js`: kleuren in `KILL_COLORS` en een tekst in `ENV_TEXT` voor de gebeurtenis.

De volgorde van de lijsten is het wereldnummer: wereld 0 is overal het eerste item.


---

## 9. Aapjes-aanval: waar vind ik wat?

Een samenwerkspel voor 1 tot 4 spelers tegen golven aapjes, met baas-gevechten, upgrades, **klassen** (diep.io-stijl) en AI-maatjes.

Een run bestaat uit golven. De fase (`game.phase`) is `idle` (niemand) → `break` (pauze) → `wave` (golf bezig) → `over` (iedereen dood; daarna begint een nieuwe run). Elke vijfde golf komt er een baas; elke vijf golven is er een nieuwe wereld (zes werelden, elk met een eigen baas).

### Server: `games/aapjes/`

| Bestand | Wat staat erin |
|---|---|
| `index.js` | De koppeling met de hub ([contract](#6-het-gamemodule-contract)): naam, kaartje, schema, presets, `welcome` (upgrades, klassen, aapjes- en baassoorten), de berichten `pick` en `cls`, extra admin-acties (`addBot`, `botSkill`, `restart`, `skip`, `heal`). |
| `game.js` | **De kern** van `class Game`: spelers en bots toevoegen/verwijderen, `setRules`, upgrades en klassen kiezen, XP, de hoofdlus `step()`, de golven (`startWave`, `endWave`), `meInfo()` en `snapshot()`. Onderaan worden de losse onderdelen (hieronder) aan `Game` gehangen. |
| `config.js` | Vaste getallen en tabellen: **`UPGRADES`**, **`MONKEY_TYPES`** (en de `T_…`-nummers), soorten cadeautjes (`P_…`, `PICKUP_WEIGHTS`), kleuren, namen van bots, tempo van de rol. |
| `rules.js` | Wat de admin kan aanpassen: **`RULES`** (het schema), `PRESETS`, `DIFFICULTY`, `BOT_SKILLS` (hoe goed bots zijn) en `BOT_LIKES` (welke upgrades bots kiezen). |
| `classes.js` | **De klassenboom**: `CLASSES` (35 klassen op level 5, 12 en 20), `TIERS`, `BULLET` (uiterlijk van kogels) en de hulpjes `classMods`, `optionsFor` en `publicClasses`. |
| `stats.js` | `computeStats`: rekent upgrades + klas om naar schade, vuursnelheid, HP … en `xpNeed`: hoeveel XP voor het volgende level. |
| `bosses.js` | `BOSSES` (één baas per wereld) en de aanvalspatronen (`PATTERNS`: charge, slam, radial, spiral, summon, meteors, frost, teleport …) met `runBoss`. |
| `world.js` | De kaartgrootte (`W`, `H`), de wereld bij een golf (`biomeOf`) en `generateMap` (rotsen, kratten, modder, genezende plekken). |
| `grid.js` | Het ruimtelijke raster (`MonkeyGrid`, `SolidGrid`) voor snel "wie zit er dichtbij?". |
| `field.js` | Het speelveld: kaart bouwen, botsen met rotsen en kratten (`pushOut…`), modder- en genezingsplekken. |
| `players.js` | Spelers elke stap: lopen, rollen, redden van gevallen maatjes, auras van klassen, de geest. |
| `monkeys.js` | De aapjes: welke soort verschijnt wanneer (`pickType`), `spawnMonkey`, hun gedrag per soort (`updateMonkeys`), schade en doodgaan. |
| `combat.js` | Schieten (`fire`), kogels en inslag, explosies, de kogels van aapjes en bazen, rode waarschuwingscirkels (`hazards`). |
| `pickups.js` | Cadeautjes (hartje, ster, bom, vries, turbo): laten vallen en oppakken. |
| `bots.js` | De AI-maatjes: doelwit kiezen, ontwijken, redden, upgrades en klassen kiezen. |
| `util.js` | Kleine hulpjes (`clamp`, `shuffle`, `segDist2`, …). |
| `test/` | `game`, `rules`, `bots`, `classes`, `grid`, `module` (spelregels zonder netwerk) en `network` (via de echte server). |

> 🧩 Net als bij Bananen-battle zijn `field.js`, `players.js`, `monkeys.js`, `combat.js`, `pickups.js` en `bots.js` "mixins" die onderaan `game.js` aan `Game` worden gehangen (zie [hoofdstuk 8](#8-bananen-battle-waar-vind-ik-wat)). `bosses.js` en `classes.js` zijn gewone modules met data en hulpfuncties.

### Browser: `public/aapjes/`

Gewone `<script>`-bestanden die **in deze volgorde** worden geladen (zie `index.html`); ze delen één globale scope. Verander de volgorde dus niet zomaar.

| Bestand | Wat staat erin |
|---|---|
| `index.html`, `style.css` | De pagina (join-scherm, HUD, kaarten voor upgrades en klassen, aanraakknoppen) en alle opmaak. |
| `js/art.js` | Emoji-plaatjes (`sprite`), de zes werelden (`BIOMES`) en de schilders van de achtergrond (`PAINTERS`). |
| `js/art-objects.js` | Tekenen van rotsen, kratten, zones, rode cirkels, kogels van aapjes (`drawEBullet`) en zweefdeeltjes. |
| `js/state.js` | De gedeelde variabelen (`cfg`, `snaps`, `me`, `view` …) en kleine hulpjes. |
| `js/classes.js` | De klassenboom aan de kant van de browser: `setupClasses` en `classChips` (de kleine uitleg-labels op de kaarten). |
| `js/audio.js` | Geluidseffecten en de muziek (per wereld een eigen toonsoort). |
| `js/network.js` | Verbinden, berichten verwerken (`hello`, `roster`, `welcome`, `map`, `me`, `s`), spelerslijst en de vloeiende-beweging-instelling (`onSnap`). |
| `js/hud.js` | De kaarten om een upgrade of klas te kiezen (`renderCards`), gezondheid, XP, golf, baas-balk en de lijst met je team. |
| `js/effects.js` | Deeltjes en drijvende cijfers, en `handleEvent`: wat er gebeurt bij elke gebeurtenis uit de server. |
| `js/map-layers.js` | De achtergrond en de vaste delen van de kaart één keer vooraf tekenen. |
| `js/local.js` | Je eigen speler meteen laten bewegen (voorspelling) en de indeling van het venster. |
| `js/draw-entities.js` | Spelers en aapjes tekenen: `drawMonkey`, `drawPlayer`, het wapen per klas (`drawHeld`), de aura (`drawAura`) en doornen. |
| `js/render.js` | Het speelveld tekenen: kogels (`drawShot`), `drawWorld` en de beeldlus `frame`. |
| `js/input.js` | Toetsen, muis, aanraakknoppen, invoer versturen, meedoen. |
| `js/main.js` | De laatste regel: verbinden en de beeldlus starten. |

### Veelvoorkomende aanpassingen

**🎖️ Een klas bijstellen:** pas de getallen in `mods` aan bij de klas in `games/aapjes/classes.js`. Bovenaan dat bestand staat uitgelegd welke sleutels er zijn (`dmg`, `rate`, `spd`, `hp`, `pierce`, `splash`, `aura` …). Een klas bouwt voort op zijn voorganger, dus de effecten van de hele lijn worden op elkaar gestapeld.

**🎖️ Een nieuwe klas toevoegen**
1. `games/aapjes/classes.js`: zet een regel `C('id', tier, 'ouder', '🎯', 'Naam', 'r,g,b', 'uitleg', { …mods })` in `CLASSES`. Tier 1 heeft geen ouder (`null`), tier 2 en 3 verwijzen naar de klas uit de vorige laag.
2. Dat is alles: de klas verschijnt vanzelf bij de keuze van de ouder, bots kunnen hem kiezen en de uitleg-labels worden automatisch gemaakt.
3. Wil je een eigen uiterlijk voor de kogel? Voeg een soort toe aan `BULLET` en teken hem in `drawShot` in `public/aapjes/js/render.js`.
4. Een **nieuwe basisklas** (tier 1) krijgt ook een wapen in de hand: voeg een `case` toe in `drawHeld` in `public/aapjes/js/draw-entities.js`.

**⬆️ Een nieuwe upgrade toevoegen**
1. `games/aapjes/config.js`: een regel in `UPGRADES` (`id`, `icon`, `name`, `desc`, `max`).
2. `games/aapjes/stats.js`: laat `computeStats` het effect gebruiken, bijv. `g('jouwId')`.
3. `games/aapjes/rules.js`: een gewicht in `BOT_LIKES` (hoe graag bots hem kiezen).
4. Het plaatje, de naam en de beschrijving worden automatisch bij de spelers getoond (ze komen via `welcome`).

**🐒 Een nieuwe aapjessoort toevoegen**
1. `games/aapjes/config.js`: een `T_…`-nummer **onderaan** de rij en een regel op dezelfde plek in `MONKEY_TYPES` (emoji, hp, tempo, grootte, schade, xp).
2. `games/aapjes/monkeys.js`: in `pickType` zet je hem in de lijst met een gewicht (vanaf welke golf hij verschijnt) en in `updateMonkeys` bepaal je zijn gedrag.
3. `public/aapjes/js/draw-entities.js`: in `drawMonkey` kun je hem een eigen uiterlijk geven (anders wordt zijn emoji getekend).

**👑 Een baas aanpassen of toevoegen:** `games/aapjes/bosses.js`. Een baas is een regel in `BOSSES` (naam, emoji, hoed, kleur, `hpMul` en een lijst `patterns`). Een patroon is een object in `PATTERNS` met `wind` (hoe lang hij zich opmaakt) en `fire` (wat hij doet). De bazen volgen de werelden: de eerste in de lijst hoort bij wereld 0. De naam, emoji en kleur komen via `welcome` vanzelf in de browser.

**🌊 Golven aanpassen:** `startWave` in `games/aapjes/game.js` (hoeveel aapjes, hoe snel ze verschijnen, wanneer er een baas komt) en `pickType` in `monkeys.js` (welke soorten wanneer). De sterkte-schaal per golf staat in `spawnMonkey`.

**📏 Een regel voor de admin toevoegen:** zie [hoofdstuk 7](#7-regels-voor-de-admin-toevoegen). Bestand: `games/aapjes/rules.js`, zet hem ook in `BASE_PRESET`; lees de waarde met `this.rules.<naam>`.

**🤖 Bots slimmer of dommer maken:** pas `BOT_SKILLS` aan in `games/aapjes/rules.js` (richtfout, reactietijd, ontwijken, durf …). De AI zelf staat in `bots.js`.

**🎁 Een nieuw cadeautje toevoegen:** `games/aapjes/config.js` (een `P_…`-nummer en een gewicht in `PICKUP_WEIGHTS`), `pickups.js` (`applyPickup`: wat het doet) en `public/aapjes/js/effects.js` + `render.js` (icoon en kleur: `PICKUP_INFO`, `PICKUP_SPRITES`, `PICKUP_GLOW`).

**🗺️ Een nieuwe wereld toevoegen:** `BIOME_COUNT` in `games/aapjes/world.js`, een baas erbij in `BOSSES`, een nieuw item in `BIOMES` én een schilder in `PAINTERS` in `public/aapjes/js/art.js`, en een waarde erbij in `MUSIC_SCALES` en `MUSIC_ROOTS` bovenaan `public/aapjes/js/audio.js`.

### De rijen in de snapshot

Spelers `[id, x, y, hoek, hp, maxHp, leeft, onkwetsbaar, level, xp, xpNodig, keuzesOpen, kills, schade, vlaggen, rolKlaar%, redden%, ster, turbo, klas]`, aapjes `[id, soort, x, y, hp%, toestand, vlaggen, baas]`, kogels `[id, x, y, hoek, crit, eigenaar, uiterlijk]`, kogels van aapjes `[id, x, y, soort, straal]`, cadeautjes `[id, x, y, soort]`. Boven de rijen in `snapshot()` (`games/aapjes/game.js`) staat precies wat de vlaggen betekenen.

---

## 10. Een nieuwe game toevoegen

Stel: je wilt een game **`race`** maken.

1. **Server-map aanmaken:** `games/race/` met een `index.js` (het [contract](#6-het-gamemodule-contract)) en een `game.js` met de spelregels. Begin klein: kopieer [`test/fake-game.js`](test/fake-game.js) als startpunt; dat is een complete, werkende, lege game.
2. **Aanmelden** in [`games/index.js`](games/index.js):

   ```js
   module.exports = [require('./battle'), require('./aapjes'), require('./race')];
   ```

3. **Browser-map aanmaken:** `public/race/` met:
   - `index.html` met een `<canvas id="c">`, de knop waar het ⚙️-paneel aan hangt, en de scripts in deze volgorde:

     ```html
     <link rel="stylesheet" href="../shared/admin.css">
     <link rel="stylesheet" href="style.css">
     …
     <script src="../shared/store.js"></script>
     <script src="../shared/admin.js"></script>
     <script src="js/…"></script>
     ```

   - `style.css` en een map `js/` met je eigen code (geen inline `<style>` of `<script>`: de contracttest keurt dat af).
4. **Verbinden** met `ws://<host>/ws/race` en elk bericht eerst aan het admin-paneel geven. Zie [`public/battle/js/network.js`](public/battle/js/network.js) voor het kortste voorbeeld:

   ```js
   const admin = createAdmin({
     send: (obj) => ws.send(JSON.stringify(obj)),   // berichten van het paneel naar de server
     button: document.getElementById('setBtn'),      // het ⚙️-knopje
     onStatus: (text, kind) => { /* toon "wachten op toestemming", "geweerd", … bij het join-scherm */ },
     onKicked: () => { /* terug naar het join-scherm */ },
   });
   ws.onmessage = (e) => {
     const msg = JSON.parse(e.data);
     if (admin.handle(msg)) return;   // het paneel heeft het bericht afgehandeld
     // … eigen berichten: welcome, map, s (snapshot) …
   };
   // meedoen:
   ws.send(JSON.stringify({ t: 'join', name, cid: playerStore.cid() }));
   ```

5. **Draai `npm test`.** `contract.test.js` en `isolation.test.js` controleren je nieuwe game automatisch: staat er iets fout in het contract, of verwijst je pagina naar een andere game, dan zegt de test het meteen.
6. **Eigen tests** zet je in `games/race/test/*.test.js` (ze worden vanzelf meegenomen door `npm test`).

Het startscherm hoef je **niet** aan te passen: het leest alle games uit `/api/games`, inclusief hun `card` en `phases`.

---

## 11. Het netwerkprotocol

Alle berichten zijn JSON over één WebSocket per speler. Elk bericht heeft een veld `t` (type).

### Van de browser naar de server

| `t` | Inhoud | Wat gebeurt er |
|---|---|---|
| `join` | `{ name, cid }` | Meedoen. `cid` is een anoniem apparaat-id, gebruikt om te kunnen weren. |
| `input` | game-eigen (lopen, richten, schieten …) | Naar `game.setInput()`. |
| `ping` | `{ ts }` | De server antwoordt met `pong`. |
| `admin` | `{ a: '…', … }` | Alleen de admin. Acties: `rules`, `preset`, `kick`, `unban`, `admin` (overdragen), `join` (open/approve/locked), `let` (toelaten/weigeren), `pause`, `say`, plus de `actions` en extra acties van de game. |
| *(game-eigen)* | bijv. `pick`, `cls` | Naar `mod.message()`. |

De server begrenst het aantal berichten per seconde per speler en negeert alles wat geen geldig JSON-object is.

### Van de server naar de browser

| `t` | Wanneer | Inhoud |
|---|---|---|
| `hello` | Bij verbinden, nog vóór meedoen | Alles uit `roster` + `game`, `urls`, `schema`, `presets`, `actions`. |
| `welcome` | Na `join` | `id`, `game`, `color` + wat `mod.welcome()` teruggeeft. |
| `roster` | Bij elke wijziging | `players`, `max`, `admin` (id), `joinMode`, `paused`, `rules`. |
| `adm` | Alleen naar de admin | `pending` (wachtenden) en `bans`. |
| `say` | Bericht van de admin of een systeemmelding | `from`, `text`. |
| `wait`, `denied`, `full`, `kicked` | Antwoord op meedoen, of na eruit gezet worden | `denied` heeft `why` (`banned`, `locked`, `rejected`, `timeout`) en `text`. |
| `pong` | Antwoord op `ping` | `ts`. |
| `s` | ± 30× per seconde | De snapshot; `ts` komt van de kamer, `pz: 1` als het spel gepauzeerd is. |
| *(game-eigen)* | bijv. `map`, `me` | Via `intro()`, `mapMsg()` of `afterSend()`. |

### Snapshots zijn rijen getallen

Om verkeer te besparen zijn spelers, kogels enz. **arrays** in plaats van objecten (`[id, x, y, hoek, hp, …]`). Welke plek wat betekent staat in de `snapshot()` van de game, direct boven de rij, **en dat is de enige bron van waarheid**. Verander je de volgorde, pas dan ook de client aan (zoek op de indexen, bijv. `row[12]`).

---

## 12. Tests: wat bewaakt wat?

`npm test` draait alle tests (± 6 seconden). Niets is stuk als alles groen is.

| Waar | Wat | Hangt af van |
|---|---|---|
| `test/room.test.js`, `loop.test.js`, `server.test.js` | Admin, kicken, weren, toegang, pauze, de klok, statische bestanden | Alleen een nepspel: een echte game kan ze niet breken. |
| `test/contract.test.js` | Elke game voldoet aan het [contract](#6-het-gamemodule-contract): schema, presets, acties, pagina en alle bestanden bereikbaar, meedoen via de echte server | `games/index.js` |
| `test/isolation.test.js` | De [gouden regel](#3-de-gouden-regel-games-blijven-gescheiden) | De mappen zelf |
| `games/<id>/test/` | De spelregels van die ene game | Alleen die game en `lib/` |

**Een test schrijven voor een game** gaat met `node:test` (ingebouwd in Node, niets te installeren):

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { Game } = require('../game');

test('een speler begint met 100 HP', () => {
  const game = new Game({ autoFill: false });
  const p = game.addPlayer('Test');
  assert.equal(p.hp, 100);
});
```

De games zijn zo gebouwd dat je ze **zonder netwerk** kunt testen: maak een `Game` (bij Aapjes-aanval zonder `{ autoFill: false }`, dat is alleen voor Bananen-battle), roep `step(1/60)` aan en kijk wat er in de game zit. Voor een test met echte verbindingen gebruik je `start()` uit `test/helpers.js`. Handige hulpjes per game staan in `games/<id>/test/helpers.js`.

---

## 13. Snelheid: regels die we aanhouden

De server moet 60 stappen per seconde halen, ook met vier spelers, bots en honderd aapjes. Wat daarvoor belangrijk is:

- **Geen nieuwe lijsten of objecten per stap** in de "hete" lussen (kogels, aapjes, bots). Hergebruik arrays, gebruik gewone `for`-lussen en vermijd `filter`/`map`/spread per tik.
- **Kwadraten vergelijken** in plaats van `Math.sqrt`/`Math.hypot` waar het kan.
- **Ruimtelijk raster** (`grid.js` in Aapjes-aanval) voor "wie zit er dichtbij?" bij veel dingen.
- **Alleen sturen wat verandert**: snapshots zijn compacte arrays, en de client stuurt invoer alleen als er iets verandert.
- In de browser: alles wat per kaart vast ligt (achtergrond, modder, rotsen) wordt **één keer** op een eigen canvas getekend, niet elk beeld opnieuw. Emoji-plaatjes worden vooraf gemaakt (`sprite()`), niet midden in het spel.
