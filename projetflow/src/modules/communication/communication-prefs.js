/** Notifications déjà lues : propres au poste et à la personne (IndexedDB), jamais écrites sur OneDrive. */
const MAX_READ = 500;

export function createCommunicationPrefs({ kv, auth }) {
  const key = () => `communication:${auth.state().user?.id ?? 'visiteur'}`;
  const read = async () => {
    const stored = (await kv.get(key())) ?? {};
    return { read: Array.isArray(stored.read) ? stored.read : [] };
  };
  return {
    async readIds() {
      return new Set((await read()).read);
    },
    async markRead(ids) {
      const prefs = await read();
      await kv.set(key(), { ...prefs, read: [...new Set([...prefs.read, ...ids])].slice(-MAX_READ) });
    },
  };
}
