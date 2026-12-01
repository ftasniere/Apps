/** Préférences de notification : lues, catégories masquées, notifications importantes déjà journalisées. Propres au poste et à la personne (IndexedDB), jamais écrites sur OneDrive. */
const MAX = { read: 1000, logged: 1000 };

export function createNotificationPrefs({ kv, auth }) {
  const key = () => `notifications:${auth.state().user?.id ?? 'visiteur'}`;
  const read = async () => {
    const s = (await kv.get(key())) ?? {};
    return {
      read: Array.isArray(s.read) ? s.read : [],
      muted: Array.isArray(s.muted) ? s.muted : [],
      logged: Array.isArray(s.logged) ? s.logged : [],
    };
  };
  const write = (value) => kv.set(key(), value);
  return {
    async readIds() {
      return new Set((await read()).read);
    },
    async markRead(ids) {
      const p = await read();
      await write({ ...p, read: [...new Set([...p.read, ...ids])].slice(-MAX.read) });
    },
    async muted() {
      return new Set((await read()).muted);
    },
    async setMuted(categories) {
      await write({ ...(await read()), muted: [...new Set(categories)] });
    },
    async loggedIds() {
      return new Set((await read()).logged);
    },
    async markLogged(ids) {
      const p = await read();
      await write({ ...p, logged: [...new Set([...p.logged, ...ids])].slice(-MAX.logged) });
    },
  };
}
