/** Conservation de l'accès au dossier entre deux ouvertures (IndexedDB). */
const base = () =>
  new Promise<IDBDatabase>((ok, ko) => {
    const q = indexedDB.open('gestion-donnees', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('poste');
    q.onsuccess = () => ok(q.result);
    q.onerror = () => ko(q.error);
  });

export async function memoriser(h: FileSystemDirectoryHandle) {
  const db = await base();
  db.transaction('poste', 'readwrite').objectStore('poste').put(h, 'dossier');
}

export async function retrouver(): Promise<FileSystemDirectoryHandle | undefined> {
  const db = await base();
  return new Promise((ok, ko) => {
    const q = db.transaction('poste').objectStore('poste').get('dossier');
    q.onsuccess = () => ok(q.result);
    q.onerror = () => ko(q.error);
  });
}
