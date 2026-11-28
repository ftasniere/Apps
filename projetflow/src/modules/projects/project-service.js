/**
 * Service projet : seule porte d'entrée de l'interface. Vérifie le droit (y compris la visibilité par projet),
 * normalise et valide, écrit via les dépôts (jamais directement), puis journalise chaque modification.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { validateProject } from './project-validator.js';
import { filterProjects, sortProjects, paginate } from './project-filters.js';
import { computeKpis } from './project-kpis.js';
import { criticalThreshold, MATRIX_ID } from '../governance/risk-matrix.js';
import { evaluateTransition, stageOf } from '../settings/workflow-rules.js';
import { projectsToCsv, projectsToJson } from './project-export.js';
import { diffProjects, findDuplicateCodes, isClosed, suggestCode } from './project-model.js';

/** Champs modifiables par l'utilisateur ; tout le reste (id, archivage, suppression, audit) est géré par le service. */
const EDITABLE = [
  'code',
  'name',
  'description',
  'status',
  'phase',
  'priority',
  'health',
  'progress',
  'visibility',
  'sponsorId',
  'managerId',
  'team',
  'plannedStart',
  'plannedEnd',
  'actualStart',
  'actualEnd',
  'budget',
  'objectives',
  'benefits',
  'scope',
  'exclusions',
  'deliverables',
  'acceptanceCriteria',
  'custom',
];
const OPTIONAL_TEXT = ['description', 'scope', 'sponsorId', 'phase', 'plannedStart', 'plannedEnd', 'actualStart', 'actualEnd'];

const validationError = (errors) =>
  new AppError('E_VALIDATION', `Le projet contient des erreurs : ${Object.values(errors).join(' ')}`, { details: { errors } });
const locked = () => new AppError('E_LOCKED', 'Un projet archivé n’est plus modifiable.');
const notFound = () => new AppError('E_NOT_FOUND', 'Projet introuvable.');

const compact = (object) => Object.fromEntries(Object.entries(object).filter(([, v]) => v !== undefined));
const trimmed = (value) => (typeof value === 'string' ? value.trim() : value);
const lines = (value) => (Array.isArray(value) ? value.map(trimmed).filter((x) => x !== '') : value);

function normalize(input) {
  const out = {};
  for (const key of EDITABLE) if (input[key] !== undefined) out[key] = trimmed(input[key]);
  // Champ vidé : on garde la clé à `undefined` pour pouvoir le retirer du projet lors d'une modification.
  for (const key of OPTIONAL_TEXT) if (key in out && (out[key] === '' || out[key] === null)) out[key] = undefined;
  for (const key of ['objectives', 'benefits', 'exclusions']) if (key in out) out[key] = lines(out[key]);
  if (Array.isArray(out.deliverables))
    out.deliverables = out.deliverables
      .map((d) => ({ ...d, id: d.id ?? newId('dlv'), name: trimmed(d.name), ...(d.dueDate ? { dueDate: d.dueDate } : {}) }))
      .map(({ dueDate, ...rest }) => (dueDate ? { ...rest, dueDate } : rest));
  if (Array.isArray(out.acceptanceCriteria))
    out.acceptanceCriteria = out.acceptanceCriteria.map((c) => ({ ...c, id: c.id ?? newId('acc'), text: trimmed(c.text) }));
  return out;
}

export function createProjectService({ repos, customFields, lifecycle, auth, audit, engine, now = Date.now }) {
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const actorId = () => auth.state().user?.id ?? null;
  const log = (action, objectId, extra = {}) => audit.record({ action, actorId: actorId(), objectType: 'project', objectId, ...extra });
  const visible = (project) => auth.can('projects.read', project);

  async function loadAll() {
    const all = await repos.projects.list({ includeDeleted: true });
    return all.filter((p) => !p.deletedAt && visible(p));
  }
  async function resourceMap() {
    return new Map((await repos.resources.list()).map((r) => [r.id, r]));
  }
  async function context(projects, excludeId) {
    return {
      resourceIds: new Set((await resourceMap()).keys()),
      otherCodes: projects.filter((p) => p.id !== excludeId).map((p) => p.code),
    };
  }
  async function find(id) {
    const project = (await loadAll()).find((p) => p.id === id);
    if (!project) throw notFound(); // identique pour « inexistant » et « non visible » : pas de fuite d'information
    return project;
  }
  /** Lecture d'une collection liée. Les erreurs sont PROPAGÉES : jamais de « 0 » silencieux quand un fichier est illisible. */
  async function readCollection(domain, name) {
    return ((await engine.read(domain)).envelope[name] ?? []).filter((e) => !e.deletedAt);
  }
  const check = (candidate, ctx) => {
    const { valid, errors } = validateProject(candidate, ctx);
    if (!valid) throw validationError(errors);
  };
  const withCodeError = async (task) => {
    try {
      return await task();
    } catch (error) {
      if (error.code === 'E_DUPLICATE_CODE') throw validationError({ code: error.userMessage });
      throw error;
    }
  };

  async function select(criteria = {}, sort) {
    const [projects, resources] = await Promise.all([loadAll(), resourceMap()]);
    const name = (id) => resources.get(id)?.displayName ?? '';
    const matched = filterProjects(projects, criteria, { today: today() });
    return { sorted: sortProjects(matched, sort, { managerName: name }), resources, name, all: projects };
  }

  const api = {
    suggestCode: async () => suggestCode(await repos.projects.list({ includeDeleted: true }), new Date(now()).getUTCFullYear()),

    async list(criteria = {}, { page = 1, size = 20, sort = { key: 'name', direction: 'asc' } } = {}) {
      const { sorted, resources, all } = await select(criteria, sort);
      return {
        ...paginate(sorted, { page, size }),
        page,
        size,
        resources: Object.fromEntries([...resources].map(([id, r]) => [id, r.displayName])),
        // Codes en double (deux postes ont créé le même code en parallèle) : à corriger par un Gestionnaire.
        duplicateCodes: findDuplicateCodes(all),
      };
    },

    get: find,

    async create(input) {
      auth.assertCan('projects.create');
      const all = await repos.projects.list({ includeDeleted: true });
      const candidate = { visibility: 'all', progress: 0, health: 'green', custom: {}, ...normalize(input) };
      candidate.custom = await customFields.prepare('project', candidate.custom, { entityValues: candidate });
      check(candidate, await context(all.filter((p) => !p.deletedAt)));
      const { entity, status } = await withCodeError(() => repos.projects.create(compact(candidate)));
      await log('project.create', entity.id, {
        newValue: { code: entity.code, name: entity.name, status: entity.status, priority: entity.priority, managerId: entity.managerId },
      });
      return { project: entity, status };
    },

    async update(id, patch) {
      const existing = await find(id);
      auth.assertCan('projects.update', existing);
      if (existing.status === 'archived') throw locked();
      const changes = normalize(patch);
      const customTouched = patch.custom !== undefined;
      // Une liste/un objet vide équivaut à « absent » : ne pas journaliser une modification fantôme.
      const empty = (v) =>
        v === undefined || (Array.isArray(v) && !v.length) || (v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
      for (const [key, value] of Object.entries(changes)) if (empty(value) && empty(existing[key])) delete changes[key];
      if (changes.status === 'archived') throw validationError({ status: 'Utilisez l’action « Archiver » pour archiver un projet.' });
      const candidate = { ...existing, ...changes };
      for (const [key, value] of Object.entries(changes)) if (value === undefined) delete candidate[key];
      // Les règles des champs personnalisés ne s'appliquent que si la modification les concerne (données existantes préservées).
      if (customTouched) {
        candidate.custom = await customFields.prepare('project', candidate.custom, { entityValues: candidate, previous: existing.custom });
        changes.custom = candidate.custom;
      }
      check(candidate, await context(await loadAll(), id));
      // Cycle de vie : transition, rôle, motif et approbation contrôlés avant toute écriture (statuts libres sans cycle de vie actif).
      const transition = changes.status !== undefined && changes.status !== existing.status && lifecycle;
      const authorization = transition ? await lifecycle.authorize(existing, changes.status, { reason: patch.transitionReason }) : null;
      const { entity, previous, status } = await withCodeError(() => repos.projects.update(id, changes));
      if (authorization) await lifecycle.complete(existing, changes.status, authorization);
      const { oldValue, newValue } = diffProjects(previous, entity);
      if (Object.keys(newValue).length + Object.keys(oldValue).length) await log('project.update', id, { oldValue, newValue });
      return { project: entity, status };
    },

    /** Copie le cadrage et la structure ; repart de « Idée », sans dates ni dépenses, avec un nouveau code. */
    async duplicate(id) {
      auth.assertCan('projects.create');
      const source = await find(id);
      const all = await repos.projects.list({ includeDeleted: true });
      const zero = (money) => (money ? { amountMinor: 0, currency: money.currency } : undefined);
      const budget = source.budget?.planned
        ? { planned: source.budget.planned, committed: zero(source.budget.planned), spent: zero(source.budget.planned) }
        : undefined;
      const copy = {
        code: suggestCode(all, new Date(now()).getUTCFullYear()),
        name: `${source.name} (copie)`.slice(0, 120),
        description: source.description,
        status: 'idea',
        phase: 'start',
        priority: source.priority,
        health: 'green',
        progress: 0,
        visibility: source.visibility ?? 'all',
        sponsorId: source.sponsorId,
        managerId: source.managerId,
        team: source.team,
        budget,
        objectives: source.objectives,
        benefits: source.benefits,
        scope: source.scope,
        exclusions: source.exclusions,
        deliverables: source.deliverables?.map(({ name, description }) => ({
          id: newId('dlv'),
          name,
          ...(description ? { description } : {}),
        })),
        acceptanceCriteria: source.acceptanceCriteria?.map(({ text }) => ({ id: newId('acc'), text })),
        custom: source.custom ?? {},
      };
      const candidate = { ...normalize(copy), duplicatedFrom: source.id };
      candidate.custom = await customFields.prepare('project', candidate.custom, { entityValues: candidate, previous: source.custom });
      check(candidate, await context(all.filter((p) => !p.deletedAt)));
      const { entity, status } = await withCodeError(() => repos.projects.create(compact(candidate)));
      await log('project.duplicate', entity.id, { newValue: { duplicatedFrom: source.id, code: entity.code } });
      return { project: entity, status };
    },

    /** Archivage : réservé aux projets clôturés ou annulés (PRINCE2 : on clôt avant d'archiver). */
    async archive(id) {
      const existing = await find(id);
      auth.assertCan('projects.archive', existing);
      if (existing.status === 'archived') throw locked();
      if (!isClosed(existing.status)) throw validationError({ status: 'Seul un projet clôturé ou annulé peut être archivé.' });
      const { entity, status } = await repos.projects.update(
        id,
        { status: 'archived', archivedAt: new Date(now()).toISOString() },
        { permission: 'projects.archive' },
      );
      await log('project.archive', id, { oldValue: { status: existing.status }, newValue: { status: 'archived' } });
      return { project: entity, status };
    },

    /** Suppression logique (Administrateur) : le projet disparaît des listes, l'historique reste. */
    async remove(id, { reason } = {}) {
      const existing = await find(id);
      auth.assertCan('projects.delete', existing);
      const { status } = await repos.projects.remove(id, { reason });
      await log('project.delete', id, {
        oldValue: { code: existing.code, name: existing.name, status: existing.status },
        ...(reason ? { reason } : {}),
      });
      return { status };
    },

    async kpis() {
      const [projects, risks, decisions, governance] = await Promise.all([
        loadAll(),
        readCollection('risks', 'risks'),
        readCollection('decisions', 'decisions'),
        readCollection('settings', 'governance'),
      ]);
      const matrix = governance.find((g) => g.id === MATRIX_ID);
      return computeKpis({ projects, risks, decisions, today: today(), riskThreshold: criticalThreshold(matrix) });
    },

    async exportAs(format, criteria = {}, sort) {
      auth.assertCan('projects.export');
      if (!['json', 'csv'].includes(format)) throw new AppError('E_VALIDATION', 'Format d’export inconnu.');
      const { sorted, name } = await select(criteria, sort);
      const defs = await customFields.list({ entity: 'project' });
      const exportedAt = new Date(now()).toISOString();
      await log('project.export', 'liste', { newValue: { format, count: sorted.length } });
      return format === 'json'
        ? {
            filename: `projets-${today()}.json`,
            mime: 'application/json;charset=utf-8',
            text: projectsToJson(sorted, { exportedAt, customFields: defs }),
            count: sorted.length,
          }
        : {
            filename: `projets-${today()}.csv`,
            mime: 'text/csv;charset=utf-8',
            text: projectsToCsv(sorted, { resourceName: name, customFields: defs }),
            count: sorted.length,
          };
    },

    /** Historique d'un projet (journal d'audit partagé). */
    async history(id) {
      await find(id);
      return repos.audit.listFor('project', id);
    },

    /** Éléments liés (lecture seule : ces modules arrivent dans leurs propres lots). */
    async related(id) {
      await find(id);
      // Une collection illisible n'empêche pas d'afficher les autres : elle est signalée dans `unavailable`.
      const sources = [
        ['tasks', 'tasks', 'tasks'],
        ['milestones', 'tasks', 'milestones'],
        ['risks', 'risks', 'risks'],
        ['documents', 'documents', 'documents'],
        ['decisions', 'decisions', 'decisions'],
      ];
      const settled = await Promise.allSettled(sources.map(([, domain, name]) => readCollection(domain, name)));
      const mine = (list) => list.filter((e) => e.projectId === id);
      const out = { unavailable: [] };
      sources.forEach(([key], i) => {
        if (settled[i].status === 'fulfilled') out[key] = mine(settled[i].value);
        else {
          out[key] = [];
          out.unavailable.push(key);
        }
      });
      return out;
    },

    listResources: () => repos.resources.list().then((all) => all.sort((a, b) => a.displayName.localeCompare(b.displayName, 'fr'))),

    async createResource({ displayName, title, custom }) {
      auth.assertCan('resources.manage');
      const name = String(displayName ?? '').trim();
      const role = String(title ?? '').trim();
      if (!name) throw validationError({ displayName: 'Le nom est obligatoire.' });
      if (name.length > 80 || role.length > 80)
        throw validationError({ displayName: 'Le nom et la fonction ne doivent pas dépasser 80 caractères.' });
      const values = await customFields.prepare('resource', custom, { entityValues: { title: role } });
      const { entity, status } = await repos.resources.create({
        displayName: name,
        ...(role ? { title: role } : {}),
        ...(Object.keys(values).length ? { custom: values } : {}),
      });
      await audit.record({
        action: 'resource.create',
        actorId: actorId(),
        objectType: 'resource',
        objectId: entity.id,
        newValue: { displayName: name },
      });
      return { resource: entity, status };
    },

    /** Associe (ou dissocie avec `null`) une personne à un identifiant de connexion : notifications ciblées et « mes revues ». */
    async linkResourceAccount(resourceId, login) {
      auth.assertCan('users.manage');
      const value = login === null || login === undefined || String(login).trim() === '' ? null : String(login).trim().toLowerCase();
      if (value !== null && !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(value))
        throw validationError({ accountLogin: 'Identifiant invalide : 3 à 64 caractères (lettres, chiffres, point, tiret).' });
      const all = await repos.resources.list();
      const target = all.find((r) => r.id === resourceId);
      if (!target) throw new AppError('E_NOT_FOUND', 'Personne introuvable.');
      if (value && all.some((r) => r.id !== resourceId && r.accountLogin === value))
        throw validationError({ accountLogin: 'Cet identifiant est déjà associé à une autre personne.' });
      await repos.resources.update(resourceId, { accountLogin: value });
      await audit.record({
        action: 'resource.link-account',
        actorId: actorId(),
        objectType: 'resource',
        objectId: resourceId,
        oldValue: { accountLogin: target.accountLogin ?? null },
        newValue: { accountLogin: value },
      });
      return { ...target, accountLogin: value };
    },

    listCustomFields: (options) => customFields.list({ entity: 'project', ...options }),
    listValueLists: () => customFields.listValueLists(),

    /** Cycle de vie du projet : étape, transitions possibles pour le profil connecté, demandes d'approbation. `null` si statuts libres. */
    async lifecycleOf(id) {
      const project = await find(id);
      const lc = await lifecycle?.getActive();
      if (!lc) return null;
      const role = auth.state().profile;
      const label = (code) => lc.statuses.find((x) => x.code === code)?.label ?? code;
      const approvals = await lifecycle.listApprovals({ projectId: id });
      return {
        stage: stageOf(lc, project.status),
        statusLabel: label(project.status),
        options: lc.transitions
          .filter((t) => t.from === project.status)
          .map((t) => {
            const ev = evaluateTransition(lc, { from: t.from, to: t.to, role });
            return {
              to: t.to,
              label: label(t.to),
              allowed: ev.allowed,
              message: ev.message,
              requiresReason: ev.requiresReason,
              approvalRoles: ev.approval?.roles ?? null,
            };
          }),
        approvals: approvals.filter((a) => a.state === 'pending' || (a.state === 'approved' && a.from === project.status)),
      };
    },
    requestApproval: (id, to, options) => lifecycle.requestApproval(id, to, options),
    changeStatus: (id, to, { reason } = {}) => api.update(id, { status: to, transitionReason: reason }),
  };
  return api;
}
