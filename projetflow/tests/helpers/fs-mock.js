/**
 * Faux système de fichiers en mémoire, compatible avec l'API File System Access (sous-ensemble utilisé).
 * - Les poignées n'ont que des propriétés de données (clonables par IndexedDB, comme en navigateur) ;
 *   `reviveHandle` les rattache à l'arborescence mémoire après un aller-retour IndexedDB.
 * - Pannes injectables : fail({ op, name, error, times }) avec op ∈ read | write | close | list | any.
 * - Aucune donnée réelle : tout est fabriqué par les tests.
 */
export function createMockFs() {
  let seq = 0;
  let time = Date.parse('2026-03-02T09:00:00Z');
  const nodes = new Map();
  const failures = [];
  const afterCommit = [];
  const state = { permissionResponse: 'granted', requestCalls: 0, writes: 0, commits: 0 };

  const tick = () => (time += 1000);
  const err = (name, message = name) => new DOMException(message, name);

  function newNode(kind, name) {
    const node = {
      id: `n${(seq += 1)}`,
      kind,
      name,
      ...(kind === 'directory' ? { children: new Map(), permission: 'granted', readOnly: false } : { text: '', lastModified: tick() }),
    };
    nodes.set(node.id, node);
    return node;
  }

  function rootOf(node) {
    return node.root ?? node;
  }

  function guard(node, op, name) {
    const root = rootOf(node);
    if (root.permission !== 'granted') throw err('NotAllowedError', 'permission requise');
    const index = failures.findIndex((f) => (f.op === op || f.op === 'any') && (!f.name || f.name === name) && f.times > 0);
    if (index >= 0) {
      failures[index].times -= 1;
      throw err(failures[index].error);
    }
  }

  class Handle {
    constructor(node) {
      this.kind = node.kind;
      this.name = node.name;
      this.id = node.id;
      Object.defineProperty(this, 'node', { value: node, enumerable: false });
    }
  }

  class FileHandle extends Handle {
    async getFile() {
      guard(this.node, 'read', this.name);
      const { text, lastModified } = this.node;
      return { name: this.name, lastModified, size: this.node.bytes?.length ?? text.length, text: async () => text };
    }
    async createWritable() {
      guard(this.node, 'write', this.name);
      if (rootOf(this.node).readOnly) throw err('NoModificationAllowedError');
      state.writes += 1;
      let buffer = '';
      const chunks = []; // contenu binaire (octets) : DOCX générés
      const node = this.node;
      return {
        write: async (data) => {
          if (data instanceof Uint8Array) chunks.push(data);
          else buffer += String(data);
        },
        close: async () => {
          guard(node, 'close', node.name); // l'échec ici ne doit PAS modifier le fichier (écriture atomique)
          node.bytes = chunks.length ? Uint8Array.from(chunks.flatMap((c) => [...c])) : undefined;
          node.text = chunks.length ? '' : buffer;
          node.lastModified = tick();
          state.commits += 1;
          for (const hook of afterCommit.splice(0)) hook(node);
        },
        abort: async () => {},
      };
    }
  }

  class DirHandle extends Handle {
    async getFileHandle(name, { create = false } = {}) {
      guard(this.node, 'any', name);
      let child = this.node.children.get(name);
      if (!child) {
        if (!create) throw err('NotFoundError', `${name} introuvable`);
        if (rootOf(this.node).readOnly) throw err('NoModificationAllowedError');
        child = newNode('file', name);
        child.root = rootOf(this.node);
        this.node.children.set(name, child);
      }
      if (child.kind !== 'file') throw err('TypeMismatchError');
      return new FileHandle(child);
    }
    async getDirectoryHandle(name, { create = false } = {}) {
      guard(this.node, 'any', name);
      let child = this.node.children.get(name);
      if (!child) {
        if (!create) throw err('NotFoundError', `${name} introuvable`);
        child = newNode('directory', name);
        child.root = rootOf(this.node);
        this.node.children.set(name, child);
      }
      if (child.kind !== 'directory') throw err('TypeMismatchError');
      return new DirHandle(child);
    }
    async removeEntry(name) {
      guard(this.node, 'any', name);
      if (rootOf(this.node).readOnly) throw err('NoModificationAllowedError');
      if (!this.node.children.delete(name)) throw err('NotFoundError');
    }
    async *entries() {
      guard(this.node, 'list', this.name);
      for (const [name, child] of this.node.children)
        yield [name, child.kind === 'directory' ? new DirHandle(child) : new FileHandle(child)];
    }
    async queryPermission() {
      return rootOf(this.node).permission;
    }
    async requestPermission() {
      state.requestCalls += 1;
      rootOf(this.node).permission = state.permissionResponse;
      return state.permissionResponse;
    }
  }

  return {
    state,
    /** Nouveau dossier racine (simule le dossier OneDrive synchronisé). */
    createRoot(name = 'ProjetFlow') {
      const node = newNode('directory', name);
      return new DirHandle(node);
    },
    reviveHandle: (raw) =>
      raw && nodes.has(raw.id)
        ? nodes.get(raw.id).kind === 'directory'
          ? new DirHandle(nodes.get(raw.id))
          : new FileHandle(nodes.get(raw.id))
        : raw,
    setPermission(handle, value) {
      rootOf(handle.node).permission = value;
    },
    setReadOnly(handle, value) {
      rootOf(handle.node).readOnly = value;
    },
    fail(spec) {
      failures.push({ op: 'any', times: 1, ...spec });
    },
    clearFailures() {
      failures.length = 0;
    },
    /** Exécuté juste après la prochaine validation d'écriture (simule une course). */
    afterNextCommit(fn) {
      afterCommit.push(fn);
    },
    /** Écriture « externe » (client OneDrive, autre poste) : contourne droits et pannes. */
    setFile(dir, name, text) {
      let child = dir.node.children.get(name);
      if (!child) {
        child = newNode('file', name);
        child.root = rootOf(dir.node);
        dir.node.children.set(name, child);
      }
      child.text = text;
      child.lastModified = tick();
    },
    getFileText: (dir, name) => dir.node.children.get(name)?.text,
    getFileBytes: (dir, name) => dir.node.children.get(name)?.bytes,
    getSubdirectory: (dir, name) => ({ node: dir.node.children.get(name) }),
    has: (dir, name) => dir.node.children.has(name),
    names: (dir) => [...dir.node.children.keys()].sort(),
    pickerReturning: (handle) => async () => handle,
    pickerCancelling: () => async () => {
      throw err('AbortError');
    },
  };
}
