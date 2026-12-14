'use strict';

// Naam en een anoniem apparaat-id (voor het weren van spelers), bewaard in de browser en gedeeld door alle games.
(function (global) {
  const get = (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  const set = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch { /* privémodus: dan onthouden we niets */ }
  };
  global.playerStore = {
    name: () => get('player-name') || get('battle-name') || get('aapjes-name') || '',
    setName: (n) => set('player-name', n),
    cid() {
      let id = get('player-cid');
      if (!id) {
        id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
        set('player-cid', id);
      }
      return id;
    },
  };
})(window);
