/** Kanban : colonnes issues du workflow, filtres et règles de déplacement (fonctions pures). */
import { AppError } from '../../core/errors.js';
import { normalizeText } from '../../core/text.js';

/** Workflow par défaut (utilisé tant que l'Administrateur n'en a pas enregistré un dans settings.json). */
export const DEFAULT_WORKFLOW = Object.freeze([
  Object.freeze({ code: 'todo', label: 'À faire', category: 'todo' }),
  Object.freeze({ code: 'in_progress', label: 'En cours', category: 'active' }),
  Object.freeze({ code: 'review', label: 'En revue', category: 'active' }),
  Object.freeze({ code: 'done', label: 'Terminé', category: 'done' }),
]);
export const CATEGORIES = Object.freeze([
  { code: 'todo', label: 'À faire' },
  { code: 'active', label: 'En cours' },
  { code: 'done', label: 'Terminé' },
]);
const CODE = /^[a-z][a-z0-9_]{1,29}$/;

/** @returns {{ statuses?: string }} erreurs de validation (objet vide si valide) */
export function validateWorkflow(statuses) {
  const fail = (message) => ({ statuses: message });
  if (!Array.isArray(statuses) || statuses.length < 2 || statuses.length > 12)
    return fail('Le workflow doit comporter de 2 à 12 colonnes.');
  const codes = new Set();
  for (const s of statuses) {
    if (!CODE.test(s.code ?? '')) return fail(`Code de colonne invalide : « ${s.code ?? ''} » (minuscules, chiffres et souligné).`);
    if (codes.has(s.code)) return fail(`Code de colonne en double : « ${s.code} ».`);
    codes.add(s.code);
    if (!String(s.label ?? '').trim() || s.label.length > 40)
      return fail(`Libellé de colonne invalide pour « ${s.code} » (1 à 40 caractères).`);
    if (!CATEGORIES.some((c) => c.code === s.category)) return fail(`Catégorie invalide pour « ${s.code} ».`);
    if (s.wipLimit !== undefined && (!Number.isInteger(s.wipLimit) || s.wipLimit < 1))
      return fail(`La limite WIP de « ${s.code} » doit être un entier positif.`);
  }
  if (!statuses.some((s) => s.category === 'done')) return fail('Au moins une colonne doit être de catégorie « Terminé ».');
  if (!statuses.some((s) => s.category === 'todo')) return fail('Au moins une colonne doit être de catégorie « À faire ».');
  return {};
}

const cards = (tasks) => tasks.filter((t) => t.kind !== 'phase' && !t.isMilestone && !t.deletedAt);

/** Filtres cumulables : responsable, priorité, phase, étiquette, texte. */
export function filterTasks(tasks, filters = {}) {
  const text = normalizeText(filters.text);
  return cards(tasks).filter(
    (t) =>
      (!filters.assigneeId || t.assigneeId === filters.assigneeId) &&
      (!filters.priority || t.priority === filters.priority) &&
      (!filters.phaseId || t.parentId === filters.phaseId) &&
      (!filters.label || (t.labels ?? []).includes(filters.label)) &&
      (!text || normalizeText(`${t.name} ${(t.labels ?? []).join(' ')}`).includes(text)),
  );
}

/** @returns {{ columns: object[], unknown: object[] }} colonnes (compteur, limite WIP) et cartes à statut inconnu */
export function buildBoard({ tasks, workflow = DEFAULT_WORKFLOW, filters = {} }) {
  const visible = filterTasks(tasks, filters);
  const codes = new Set(workflow.map((s) => s.code));
  const columns = workflow.map((status) => {
    const list = visible.filter((t) => t.status === status.code);
    return { ...status, tasks: list, count: list.length, overLimit: Boolean(status.wipLimit) && list.length > status.wipLimit };
  });
  return { columns, unknown: visible.filter((t) => !codes.has(t.status)) };
}

/**
 * Règles d'un déplacement de carte : vers « Terminé » → avancement 100 % et fin réelle ; vers une colonne active →
 * début réel (une seule fois, depuis « À faire ») ; réouverture → fin réelle retirée. La limite WIP avertit sans bloquer.
 * @returns {{ patch: object, wipExceeded: boolean }}
 */
export function moveToStatus(task, status, workflow, { today, currentCounts = {} }) {
  const target = workflow.find((s) => s.code === status);
  if (!target) throw new AppError('E_VALIDATION', 'Colonne inconnue : ce statut n’existe pas dans le workflow.');
  const previous = workflow.find((s) => s.code === task.status);
  const patch = { status };
  if (target.category === 'done') {
    patch.progress = 100;
    if (!task.actualEnd) patch.actualEnd = today;
  } else {
    if (previous?.category === 'done') patch.actualEnd = undefined;
    if (target.category === 'active' && !task.actualStart && previous?.category !== 'done') patch.actualStart = today;
  }
  return { patch, wipExceeded: Boolean(target.wipLimit) && (currentCounts[status] ?? 0) + 1 > target.wipLimit && task.status !== status };
}
