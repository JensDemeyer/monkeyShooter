'use strict';

/**
 * Opstart van de client: verbinding maken en de beeldlus starten.
 * Moet als laatste worden geladen, zodat alles wat hier wordt aangeroepen al bestaat.
 */

connect();
requestAnimationFrame(frame);
