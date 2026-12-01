/**
 * Modèles de projet : création et maintenance (Administrateur, ou Gestionnaire si le droit lui est ouvert), prévisualisation
 * et application à un projet nouveau ou existant. L'application passe par les services métier (planning, risques, documents) :
 * mêmes droits, mêmes validations, même journal. Elle est pré-validée en entier ; si une écriture échoue en cours de route,
 * les éléments déjà créés restent (rapportés dans l'erreur) : aucune annulation automatique entre fichiers différents.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { limitedPermission } from './limited-rights.js';
import { captureInto } from './config-versions.js';
import { applicationPlan, summarizeTemplate, validateTemplate } from './template-rules.js';

const FIELDS = ['name', 'description', 'project', 'phases', 'tasks', 'milestones', 'risks', 'documents'];
const text = (v) => (typeof v === 'string' ? v.trim() : v);
const invalid = (problems, subject = 'Le modèle') =>
  new AppError('E_VALIDATION', `${subject} contient des erreurs : ${problems.join(' ')}`, { details: { errors: { template: problems } } });
const notFound = () => new AppError('E_NOT_FOUND', 'Modèle de projet introuvable.');
const clone = (v) => structuredClone(v);
/** Valeur « non renseignée » : le modèle fournit alors sa valeur par défaut. */
const blank = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

export function createTemplateService({
  repo,
  documents,
  settings,
  governanceSettings,
  planning,
  risks,
  createProject,
  updateProject,
  getProject,
  notifications,
  auth,
  audit,
  now = Date.now,
}) {
  const actor = () => auth.state().user?.id ?? null;
  const log = (action, objectId, extra = {}) => audit.record({ action, actorId: actor(), objectType: 'template', objectId, ...extra });
  const permission = () => limitedPermission({ repo, auth }, 'templates');
  const matrix = () => governanceSettings?.get();

  const pick = (input) =>
    Object.fromEntries(
      FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, k === 'name' || k === 'description' ? text(input[k]) : clone(input[k])]),
    );

  async function find(id) {
    const tpl = (await repo.snapshot()).projectTemplates.find((t) => t.id === id);
    if (!tpl) throw notFound();
    return tpl;
  }

  const api = {
    async list({ includeArchived = false } = {}) {
      const { projectTemplates } = await repo.snapshot();
      return projectTemplates.filter((t) => includeArchived || t.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },
    get: (id) => find(id),
    /** Le profil connecté peut-il créer / modifier des modèles ? (Administrateur, ou Gestionnaire si le droit est ouvert) */
    async canManage() {
      try {
        await permission();
        return true;
      } catch {
        return false;
      }
    },

    async create(input) {
      const perm = await permission();
      const tpl = { ...pick(input), id: newId('tpl', { now: now() }), active: true, version: 1 };
      const problems = validateTemplate(tpl, { matrix: await matrix() });
      if (problems.length) throw invalid(problems);
      await repo.transact(
        (draft, { stamp, actor: by }) => {
          captureInto(draft, { label: `Modèle « ${tpl.name} »`, stamp, actor: by, now: now() });
          draft.projectTemplates.push({ ...tpl, createdAt: stamp, createdBy: by, updatedAt: stamp, updatedBy: by });
        },
        { permission: perm },
      );
      await log('settings.template.create', tpl.id, { newValue: { name: tpl.name, ...summarizeTemplate(tpl) } });
      return tpl;
    },

    async update(id, patch) {
      const perm = await permission();
      const current = await find(id);
      const next = { ...current, ...pick(patch), version: (current.version ?? 1) + 1 };
      const problems = validateTemplate(next, { matrix: await matrix() });
      if (problems.length) throw invalid(problems);
      await repo.transact(
        (draft, { stamp, actor: by }) => {
          captureInto(draft, { label: `Modèle « ${current.name} »`, stamp, actor: by, now: now() });
          const index = draft.projectTemplates.findIndex((t) => t.id === id);
          draft.projectTemplates[index] = { ...next, updatedAt: stamp, updatedBy: by };
        },
        { permission: perm },
      );
      await log('settings.template.update', id, {
        oldValue: { version: current.version ?? 1 },
        newValue: { version: next.version, changed: Object.keys(pick(patch)) },
      });
      return next;
    },

    async archive(id) {
      const perm = await permission();
      const current = await find(id);
      await repo.transact(
        (draft, { stamp, actor: by }) => {
          captureInto(draft, { label: `Modèle « ${current.name} »`, stamp, actor: by, now: now() });
          draft.projectTemplates.find((t) => t.id === id).active = false;
        },
        { permission: perm },
      );
      await log('settings.template.archive', id, { oldValue: { name: current.name } });
    },

    /** Aperçu de l'application : contenu, étapes, avertissements, problèmes bloquants. Aucune écriture. */
    async preview(id) {
      const tpl = await find(id);
      const problems = validateTemplate(tpl, { matrix: await matrix() });
      if (tpl.active === false) problems.push('Ce modèle est archivé : il ne peut plus être appliqué.');
      const plan = applicationPlan(tpl, { modules: await settings.getModules() });
      return { template: tpl, summary: summarizeTemplate(tpl), plan, problems };
    },

    /** Applique le modèle à un projet existant (droit de modifier le projet). */
    async apply(id, projectId, { startDate } = {}) {
      const project = await getProject(projectId);
      auth.assertCan('projects.update', project);
      if (project.status === 'archived') throw new AppError('E_LOCKED', 'Un projet archivé n’est plus modifiable.');
      const { template: tpl, plan, problems } = await api.preview(id);
      if (problems.length) throw invalid(problems);
      if (startDate && !project.plannedStart && updateProject) await updateProject(projectId, { plannedStart: startDate });
      const created = { phases: 0, tasks: 0, dependencies: 0, milestones: 0, risks: 0, documents: 0 };
      const phaseIds = new Map();
      const taskIds = new Map();
      try {
        for (const step of plan.steps) {
          if (step.kind === 'phase') {
            const { task } = await planning.createPhase(projectId, { name: tpl.phases.find((p) => p.key === step.key).name });
            phaseIds.set(step.key, task.id);
            created.phases += 1;
          } else if (step.kind === 'task') {
            const t = tpl.tasks.find((x) => x.key === step.key);
            const { task } = await planning.createTask(projectId, {
              name: t.name,
              durationDays: t.durationDays,
              ...(t.phaseKey ? { parentId: phaseIds.get(t.phaseKey) } : {}),
              ...(t.priority ? { priority: t.priority } : {}),
            });
            taskIds.set(step.key, task.id);
            created.tasks += 1;
          } else if (step.kind === 'dependency') {
            const [from, to] = step.key.split('>');
            const dep = tpl.tasks.find((x) => x.key === to).dependsOn.find((d) => d.key === from);
            await planning.addDependency(taskIds.get(to), {
              predecessorId: taskIds.get(from),
              type: dep.type ?? 'FS',
              lagDays: dep.lagDays ?? 0,
            });
            created.dependencies += 1;
          } else if (step.kind === 'milestone') {
            const m = tpl.milestones.find((x) => x.key === step.key);
            await planning.createMilestone(projectId, {
              name: m.name,
              dependencies: (m.afterTasks ?? []).map((k) => ({ taskId: taskIds.get(k) })),
            });
            created.milestones += 1;
          } else if (step.kind === 'risk') {
            const r = tpl.risks.find((x) => x.key === step.key);
            await risks.create(projectId, {
              kind: r.kind,
              title: r.title,
              probability: r.probability,
              impact: r.impact,
              strategy: r.strategy,
              response: r.response,
            });
            created.risks += 1;
          } else if (step.kind === 'document') {
            const d = tpl.documents.find((x) => x.key === step.key);
            await documents.transact(
              (draft, { stamp, actor: by }) => {
                draft.documents.push({
                  id: newId('doc', { now: now() }),
                  projectId,
                  title: d.title,
                  ...(d.type ? { type: d.type } : {}),
                  status: 'draft',
                  fromTemplate: tpl.id,
                  createdAt: stamp,
                  createdBy: by,
                });
              },
              { permission: 'projects.update' },
            );
            created.documents += 1;
          }
        }
      } catch (error) {
        throw new AppError(
          error.code ?? 'E_TEMPLATE_PARTIAL',
          `Application du modèle interrompue : ${error.userMessage ?? error.message} Éléments déjà créés : ${JSON.stringify(created)}.`,
          {
            cause: error,
            details: { created, projectId },
          },
        );
      }
      await log('settings.template.apply', tpl.id, { projectId, newValue: { name: tpl.name, ...created } });
      await notifications?.emit('template.applied', {
        projectId,
        message: `Le modèle « ${tpl.name} » a été appliqué au projet « ${project.name} ».`,
      });
      return { created, warnings: plan.warnings, project };
    },

    /** Crée un projet à partir d'un modèle (valeurs par défaut du modèle, puis éléments du modèle). */
    async createProject(id, input, options = {}) {
      auth.assertCan('projects.create');
      const { template: tpl, problems } = await api.preview(id);
      if (problems.length) throw invalid(problems);
      const merged = {
        status: 'idea',
        priority: 'medium',
        ...clone(tpl.project ?? {}),
        ...Object.fromEntries(Object.entries(input).filter(([, v]) => !blank(v))),
      };
      const { project } = await createProject(merged);
      const result = await api.apply(id, project.id, options);
      return { ...result, project: await getProject(project.id) };
    },
  };
  return api;
}
