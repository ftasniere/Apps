/** Favoris et documents récemment consultés : propres au poste et à la personne (IndexedDB, jamais écrits sur OneDrive). */
const MAX_RECENT = 12;

export function createDocumentPrefs({ kv, auth }) {
  const key = () => `documents:${auth.state().user?.id ?? 'visiteur'}`;
  const read = async () => {
    const stored = (await kv.get(key())) ?? {};
    return {
      favorites: Array.isArray(stored.favorites) ? stored.favorites : [],
      recent: Array.isArray(stored.recent) ? stored.recent : [],
    };
  };
  const write = (value) => kv.set(key(), value);
  return {
    async favorites() {
      return (await read()).favorites;
    },
    async recent() {
      return (await read()).recent;
    },
    async isFavorite(id) {
      return (await read()).favorites.includes(id);
    },
    /** @returns {Promise<boolean>} vrai si le document est maintenant en favori */
    async toggleFavorite(id) {
      const prefs = await read();
      const on = !prefs.favorites.includes(id);
      await write({ ...prefs, favorites: on ? [...prefs.favorites, id] : prefs.favorites.filter((f) => f !== id) });
      return on;
    },
    async noteViewed(id) {
      const prefs = await read();
      await write({ ...prefs, recent: [id, ...prefs.recent.filter((r) => r !== id)].slice(0, MAX_RECENT) });
    },
  };
}
