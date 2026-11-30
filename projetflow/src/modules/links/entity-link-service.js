/**
 * Liens entre modules : lecture des objets liés à un objet (documents, communications, réunions, décisions, risques, tâches,
 * jalons, comités, météos, fiches méthode), détection des liens orphelins et réparation. Les liens sont des RÉFÉRENCES par
 * identifiant portées par l'objet propriétaire ; ce service ne stocke rien et ne copie rien : libellés, statuts et dates sont relus
 * auprès des sources à chaque appel. Une source est `{ global?, load(projectId) → [{ id, label, status, date, phase, deleted, projectId, raw }] }`.
 */
import { AppError } from '../../core/errors.js';
import { GROUP_OF, classifyLink, emptyGroups, refsOf, summarize, typeLabel } from './entity-link-model.js';

const OWNER_TYPES = ['document', 'communication', 'meeting', 'weather'];
const SIBLING_TYPES = ['risk', 'decision', 'milestone', 'task'];
const PROJECT_LIMIT = 20;

export function createEntityLinkService({ auth, projectService, sources, recommendations = null, repairers = {} }) {
  /** Parcours mémorisé (un appel = une lecture de chaque source) ; une source illisible est signalée, jamais confondue avec « manquant ». */
  function createScan() {
    const memo = new Map();
    const unavailable = new Set();
    let projectsPromise;
    const projects = () =>
      (projectsPromise ??= projectService.list({ includeArchived: true }, { page: 1, size: 1_000_000 }).then((r) => r.items));
    async function load(type, projectId) {
      const source = sources[type];
      if (!source) return [];
      const key = `${type}:${source.global ? '*' : projectId}`;
      if (!memo.has(key))
        memo.set(
          key,
          Promise.resolve(source.load(source.global ? null : projectId))
            .then((rows) => rows.map((r) => ({ ...r, type })))
            .catch(() => {
              unavailable.add(type);
              return [];
            }),
        );
      return memo.get(key);
    }
    /** Index `type:id → entrée` de tous les objets (supprimés inclus) d'un projet, plus les objets globaux. */
    async function index(projectId) {
      const map = new Map();
      for (const type of Object.keys(sources)) {
        if (sources[type].global) continue;
        for (const row of await load(type, projectId)) map.set(`${type}:${row.id}`, { ...row, projectId });
      }
      for (const type of Object.keys(sources))
        if (sources[type].global) for (const row of await load(type, null)) map.set(`${type}:${row.id}`, row);
      return map;
    }
    return { load, index, projects, unavailable };
  }

  /** Le type historique « meeting » d'un lien de document peut désigner un comité : tranché par l'identifiant. */
  const normalize = (ref, idx) =>
    ref.type === 'meeting' && !idx.has(`meeting:${ref.id}`) && idx.has(`committee:${ref.id}`) ? { ...ref, type: 'committee' } : ref;

  const summaryOf = (entry) => summarize(entry.type, entry);
  const missing = (type, id, projectId) => ({
    type,
    typeLabel: typeLabel(type),
    id,
    label: 'Objet introuvable ou supprimé',
    projectId: projectId ?? null,
    phase: null,
    status: null,
    date: null,
    deleted: true,
    missing: true,
    restricted: false,
    route: summarize(type, { id, projectId }).route,
  });

  return {
    /** Résumé d'un objet (relu à la source). `projectId` accélère la recherche des objets d'un projet. */
    async resolve(type, id, { projectId = null } = {}) {
      auth.assertCan('projects.read');
      const scan = createScan();
      const hit = await locate(scan, type, id, projectId);
      return hit ? summaryOf(hit) : missing(type, id, projectId);
    },

    /**
     * Objets liés à un objet : liens directs (propriétaire → cible et cible → propriétaire), liens « via » un document ou une
     * communication qui référence aussi l'objet, et — pour un projet — tout ce qu'il contient. Rien n'est stocké.
     */
    async related(type, id, { projectId = null } = {}) {
      auth.assertCan('projects.read');
      const scan = createScan();
      const target = await locate(scan, type, id, projectId);
      if (!target) throw new AppError('E_NOT_FOUND', 'Objet introuvable ou non autorisé.');
      const pid = target.projectId ?? projectId;
      const idx = await scan.index(pid);
      const groups = emptyGroups();
      const seen = new Set([`${type}:${id}`]);
      const add = (entry, relation, via = null) => {
        const key = `${entry.type}:${entry.id}`;
        if (seen.has(key) || !GROUP_OF[entry.type]) return;
        seen.add(key);
        groups[GROUP_OF[entry.type]].push({ ...summaryOf(entry), relation, via });
      };
      // Sortants : objets référencés par l'objet.
      for (const ref of refsOf(type, target.raw).map((r) => normalize(r, idx))) {
        const hit = idx.get(`${ref.type}:${ref.id}`) ?? (ref.projectId ? await locate(scan, ref.type, ref.id, ref.projectId) : null);
        if (hit && !hit.deleted) add(hit, 'direct');
      }
      // Entrants : propriétaires qui référencent l'objet (documents, communications, réunions, météos, fiches méthode).
      const owners = [];
      for (const ownerType of [...OWNER_TYPES, 'methodology']) for (const row of await ownersOf(scan, ownerType, pid)) owners.push(row);
      for (const owner of owners) {
        if (owner.deleted) continue;
        const refs = refsOf(owner.type, owner.raw).map((r) => normalize(r, idx));
        if (refs.some((r) => r.type === type && r.id === id)) {
          add(owner, 'direct');
          if (['document', 'communication'].includes(owner.type))
            for (const r of refs) {
              const hit = SIBLING_TYPES.includes(r.type) ? idx.get(`${r.type}:${r.id}`) : null;
              if (hit && !hit.deleted) add(hit, 'via', owner.label);
            }
        }
      }
      // Projet : tout ce qu'il contient, dans la limite d'un aperçu.
      if (type === 'project') {
        for (const ownerType of ['document', 'communication', 'meeting', 'weather'])
          for (const row of (await scan.load(ownerType, id)).filter((r) => !r.deleted).slice(0, PROJECT_LIMIT)) add(row, 'direct');
      }
      // Météo : le contexte du projet (risques les plus critiques, décisions en attente, documents, communications) et la présentation.
      const shortcuts = [];
      if (type === 'weather') {
        const alive = async (t) => (await scan.load(t, pid)).filter((r) => !r.deleted);
        for (const row of (await alive('risk'))
          .filter((r) => r.raw.status !== 'closed')
          .sort((a, b) => (b.raw.criticality ?? 0) - (a.raw.criticality ?? 0))
          .slice(0, 5))
          add(row, 'via', 'projet');
        for (const row of (await alive('decision')).filter((r) => r.status === 'pending').slice(0, 5)) add(row, 'via', 'projet');
        for (const t of ['document', 'communication']) for (const row of (await alive(t)).slice(0, 5)) add(row, 'via', 'projet');
        shortcuts.push({ label: 'Générer la présentation PowerPoint', route: { path: `/meteo/${pid}/presentation`, focus: null } });
      }
      const counts = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length]));
      let recommended = [];
      if (recommendations && ['risk', 'decision', 'milestone', 'task', 'project'].includes(type)) {
        try {
          recommended =
            type === 'project'
              ? (await recommendations.forProject(id)).items
              : (await recommendations.forContext(type === 'task' ? 'phase' : type, { title: target.label })).items;
        } catch {
          recommended = [];
        }
      }
      return { entity: summaryOf(target), groups, counts, recommended, shortcuts };
    },

    /**
     * Liens orphelins : référence vers un objet supprimé logiquement (`deleted`) ou inexistant (`missing`). Les modules dont la
     * source est illisible (module désactivé, droit absent) sont ignorés : on ne signale jamais ce qu'on ne peut pas vérifier.
     */
    async orphans({ projectId = null } = {}) {
      auth.assertCan('projects.read');
      const scan = createScan();
      const out = [];
      const ids = projectId ? [projectId] : (await scan.projects()).map((p) => p.id);
      const seen = new Set();
      for (const pid of ids) {
        const idx = await scan.index(pid);
        for (const ownerType of [...OWNER_TYPES, 'methodology']) {
          for (const owner of ownersFromIndex(idx, ownerType, pid)) {
            const key = `${owner.type}:${owner.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            for (const ref of refsOf(owner.type, owner.raw)) {
              if (owner.type === 'methodology' && ref.projectId && ref.projectId !== pid) continue;
              const r = normalize(ref, idx);
              if (scan.unavailable.has(r.type)) continue;
              const state = classifyLink(idx, r);
              if (state !== 'ok')
                out.push({ owner: summaryOf(owner), target: { type: r.type, id: r.id, label: typeLabel(r.type) }, reason: state });
            }
          }
        }
      }
      return out;
    },

    /** Retire les liens orphelins des objets modifiables (documents, communications) ; les autres sont signalés, pas modifiés. */
    async repair({ projectId = null } = {}) {
      auth.assertCan('projects.read');
      const orphans = await this.orphans({ projectId });
      const removed = [];
      const skipped = [];
      for (const o of orphans) {
        const fix = repairers[o.owner.type];
        if (!fix) {
          skipped.push({ ...o, why: 'Lien conservé pour l’historique (non modifiable ici).' });
          continue;
        }
        try {
          await fix(o.owner.id, { type: o.target.type, id: o.target.id });
          removed.push(o);
        } catch (error) {
          skipped.push({ ...o, why: error.message });
        }
      }
      return { removed, skipped };
    },
  };

  async function locate(scan, type, id, projectId) {
    const ids = projectId || sources[type]?.global ? [projectId] : (await scan.projects()).map((p) => p.id);
    for (const pid of ids) {
      const hit = (await scan.index(pid)).get(`${type}:${id}`);
      if (hit) return hit;
    }
    return null;
  }
  async function ownersOf(scan, ownerType, projectId) {
    return ownersFromIndex(await scan.index(projectId), ownerType, projectId);
  }
  function ownersFromIndex(idx, ownerType, projectId) {
    return [...idx.values()].filter((e) => e.type === ownerType && (ownerType === 'methodology' || e.projectId === projectId));
  }
}
