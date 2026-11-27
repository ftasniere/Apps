/**
 * Gestionnaire d'état global léger : état immuable (copie figée),
 * mises à jour par fusion, abonnements.
 */
export function createStore(initialState = {}) {
  let state = Object.freeze({ ...initialState });
  const listeners = new Set();

  return {
    getState: () => state,

    /** @param {object | ((s: object) => object)} patch */
    setState(patch) {
      const partial = typeof patch === 'function' ? patch(state) : patch;
      const changed = Object.keys(partial).some((k) => !Object.is(state[k], partial[k]));
      if (!changed) return;
      const prev = state;
      state = Object.freeze({ ...state, ...partial });
      for (const listener of [...listeners]) listener(state, prev);
    },

    /** @returns {() => void} désabonnement */
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
