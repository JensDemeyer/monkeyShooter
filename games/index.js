'use strict';

/**
 * Alle games die de server aanbiedt (volgorde = volgorde op het startscherm).
 * Een nieuwe game toevoegen? Maak een map `games/<naam>/` met een `index.js` en zet hem hier bij.
 * Zie README-AANPASSEN.md voor de stappen.
 */
module.exports = [require('./battle'), require('./aapjes')];
