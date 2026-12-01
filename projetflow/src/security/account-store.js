/**
 * Port de stockage des comptes : { list(), get(id), getByLogin(login), put(account) }.
 *
 * PROVISOIRE : en attendant src/onedrive/file-store.js, les comptes sont conservés dans IndexedDB
 * (dérogation validée à « IndexedDB = session et préférences »). À remplacer par un adaptateur
 * lisant/écrivant users.json via file-store.js. Les mots de passe y sont toujours hachés.
 */
const clone = (value) => structuredClone(value);

function build(readAll, write) {
  return {
    list: async () => (await readAll()).map(clone),
    get: async (id) => {
      const found = (await readAll()).find((a) => a.id === id);
      return found ? clone(found) : undefined;
    },
    getByLogin: async (login) => {
      const found = (await readAll()).find((a) => a.login === login);
      return found ? clone(found) : undefined;
    },
    put: async (account) => write(clone(account)),
  };
}

export function createMemoryAccountStore(initial = []) {
  const map = new Map(initial.map((a) => [a.id, clone(a)]));
  return build(
    async () => [...map.values()],
    async (account) => {
      map.set(account.id, account);
    },
  );
}

export function createIdbAccountStore(kv) {
  return build(
    () => kv.values(),
    (account) => kv.set(account.id, account),
  );
}
