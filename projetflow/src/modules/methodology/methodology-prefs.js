/** Préférences de recherche et d'usage : favoris, consultations récentes et compteurs, historique de recherche, filtres enregistrés. Propres au poste et à la personne (IndexedDB), jamais écrites sur OneDrive. */
const MAX = { recent: 12, searches: 20, filters: 20, views: 500 };

export function createMethodologyPrefs({ kv, auth }) {
  const key = () => `methodology:${auth.state().user?.id ?? 'visiteur'}`;
  const read = async () => {
    const s = (await kv.get(key())) ?? {};
    return {
      favorites: Array.isArray(s.favorites) ? s.favorites : [],
      recent: Array.isArray(s.recent) ? s.recent : [],
      views: s.views && typeof s.views === 'object' ? s.views : {},
      searches: Array.isArray(s.searches) ? s.searches : [],
      filters: Array.isArray(s.filters) ? s.filters : [],
    };
  };
  const write = (value) => kv.set(key(), value);
  return {
    favorites: async () => (await read()).favorites,
    recent: async () => (await read()).recent,
    views: async () => (await read()).views,
    searchHistory: async () => (await read()).searches,
    savedFilters: async () => (await read()).filters,
    async toggleFavorite(id) {
      const p = await read();
      const on = !p.favorites.includes(id);
      await write({ ...p, favorites: on ? [...p.favorites, id] : p.favorites.filter((f) => f !== id) });
      return on;
    },
    /** Consultation d'une fiche : récents et compteur LOCAL (aucune écriture partagée). */
    async noteViewed(id) {
      const p = await read();
      const views = { ...p.views, [id]: (p.views[id] ?? 0) + 1 };
      const keep = Object.entries(views)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX.views);
      await write({ ...p, recent: [id, ...p.recent.filter((r) => r !== id)].slice(0, MAX.recent), views: Object.fromEntries(keep) });
    },
    async noteSearch(text) {
      const t = String(text ?? '').trim();
      if (t.length < 2) return;
      const p = await read();
      await write({ ...p, searches: [t, ...p.searches.filter((s) => s !== t)].slice(0, MAX.searches) });
    },
    async clearSearchHistory() {
      await write({ ...(await read()), searches: [] });
    },
    async saveFilter(name, criteria) {
      const label = String(name ?? '')
        .trim()
        .slice(0, 60);
      if (!label) throw new Error('Le nom du filtre est obligatoire.');
      const p = await read();
      const entry = { id: `flt_${Date.now().toString(36)}`, name: label, criteria: structuredClone(criteria) };
      await write({ ...p, filters: [entry, ...p.filters.filter((f) => f.name !== label)].slice(0, MAX.filters) });
      return entry;
    },
    async deleteFilter(id) {
      const p = await read();
      await write({ ...p, filters: p.filters.filter((f) => f.id !== id) });
    },
  };
}
