import { h, uniqueId } from '../../core/dom.js';
import { field } from './field.js';
import { button } from './button.js';
import { formModal } from './login-modal.js';
import { wouldCreateCycle } from '../../modules/planning/dependency-service.js';
import { CONSTRAINTS, DEPENDENCY_LABELS, MODES } from '../../modules/planning/task-model.js';
import { PRIORITIES } from '../../modules/projects/project-model.js';

const select = (label, name, options, value, { empty } = {}) => {
  const id = uniqueId('tf');
  return h(
    'div',
    { class: 'field' },
    h('label', { class: 'field__label', for: id }, label),
    h(
      'select',
      { class: 'input', id, name },
      ...(empty ? [h('option', { value: '' }, empty)] : []),
      ...options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)),
    ),
  );
};

/** Lignes « prédécesseur / type / décalage » : les prédécesseurs qui créeraient un cycle ne sont pas proposés. */
function dependencyRows({ selfId, nodes, initial = [] }) {
  const candidates = nodes.filter(
    (n) => n.id !== selfId && !n.deletedAt && n.kind !== 'phase' && (!selfId || !wouldCreateCycle(nodes, n.id, selfId)),
  );
  const host = h('div', { class: 'stack', 'data-role': 'dependency-rows' });
  let counter = 0;
  const add = (dep = {}) => {
    const n = counter++;
    const row = h(
      'div',
      { class: 'field-row', 'data-row': 'dependency' },
      h(
        'select',
        { class: 'input', name: `dep.pred.${n}`, 'aria-label': 'Prédécesseur' },
        h('option', { value: '' }, 'Choisir…'),
        ...candidates.map((c) =>
          h('option', { value: c.id, selected: c.id === dep.taskId }, `${c.isMilestone ? 'Jalon' : 'Tâche'} : ${c.name}`),
        ),
      ),
      h(
        'select',
        { class: 'input', name: `dep.type.${n}`, 'aria-label': 'Type de dépendance' },
        ...Object.entries(DEPENDENCY_LABELS).map(([code, label]) =>
          h('option', { value: code, selected: code === (dep.type ?? 'FS') }, `${code} — ${label}`),
        ),
      ),
      h('input', {
        class: 'input',
        type: 'number',
        name: `dep.lag.${n}`,
        value: dep.lagDays ?? 0,
        'aria-label': 'Décalage en jours ouvrés (négatif = avance)',
        step: 1,
      }),
      button({ label: 'Retirer', variant: 'ghost', onClick: () => row.remove(), attrs: { 'aria-label': 'Retirer cette dépendance' } }),
    );
    host.append(row);
  };
  initial.forEach(add);
  return {
    element: h(
      'div',
      { class: 'stack' },
      h('h3', {}, 'Dépendances (prédécesseurs)'),
      host,
      button({ label: 'Ajouter une dépendance', onClick: () => add(), attrs: { 'data-action': 'add-dependency' } }),
    ),
    read: (values) =>
      Object.keys(values)
        .filter((k) => k.startsWith('dep.pred.') && values[k])
        .map((k) => {
          const n = k.slice('dep.pred.'.length);
          return { taskId: values[k], type: values[`dep.type.${n}`], lagDays: Number(values[`dep.lag.${n}`] || 0) };
        }),
  };
}

const allNodes = (data) => [...data.tasks, ...data.milestones.map((m) => ({ ...m, isMilestone: true }))];
const num = (v) => (v === '' || v === undefined ? undefined : Number(v));

/** Création / modification d'une tâche. `onSubmit(input)` appelle le service ; ses erreurs s'affichent dans la fenêtre. */
export function openTaskForm({ task, data, onSubmit }) {
  const deps = dependencyRows({ selfId: task?.id, nodes: allNodes(data), initial: task?.dependencies });
  const phases = data.tasks.filter((t) => t.kind === 'phase' && !t.deletedAt);
  return formModal({
    title: task ? `Modifier « ${task.name} »` : 'Nouvelle tâche',
    submitLabel: task ? 'Enregistrer' : 'Créer',
    passwordNames: [],
    fields: [
      field({ label: 'Nom', name: 'name', value: task?.name ?? '', required: true, autocomplete: 'off' }),
      field({
        label: 'Durée (jours ouvrés)',
        name: 'durationDays',
        type: 'number',
        value: String(task?.durationDays ?? 1),
        required: true,
      }),
      select(
        'Phase',
        'parentId',
        phases.map((p) => ({ value: p.id, label: p.name })),
        task?.parentId,
        { empty: '—' },
      ),
      select(
        'Mode de planification',
        'mode',
        MODES.map((m) => ({ value: m.code, label: m.label })),
        task?.mode ?? 'auto',
      ),
      field({ label: 'Début (mode manuel)', name: 'start', type: 'date', value: task?.mode === 'manual' ? (task.start ?? '') : '' }),
      select(
        'Contrainte',
        'constraintType',
        CONSTRAINTS.map((c) => ({ value: c.code, label: c.label })),
        task?.constraint?.type ?? 'asap',
      ),
      field({ label: 'Date de la contrainte', name: 'constraintDate', type: 'date', value: task?.constraint?.date ?? '' }),
      select(
        'Responsable',
        'assigneeId',
        data.resources.map((r) => ({ value: r.id, label: r.displayName })),
        task?.assigneeId,
        { empty: '—' },
      ),
      select(
        'Statut',
        'status',
        data.workflow.map((s) => ({ value: s.code, label: s.label })),
        task?.status ?? data.workflow[0].code,
      ),
      select(
        'Priorité',
        'priority',
        PRIORITIES.map((p) => ({ value: p.code, label: p.label })),
        task?.priority ?? 'medium',
      ),
      field({ label: 'Avancement (%)', name: 'progress', type: 'number', value: String(task?.progress ?? 0) }),
      field({
        label: 'Étiquettes (séparées par des virgules)',
        name: 'labels',
        value: (task?.labels ?? []).join(', '),
        autocomplete: 'off',
      }),
      deps.element,
    ],
    onSubmit: (v) =>
      onSubmit({
        name: v.name,
        durationDays: num(v.durationDays),
        parentId: v.parentId,
        mode: v.mode,
        start: v.mode === 'manual' ? v.start : undefined,
        constraint: { type: v.constraintType, date: v.constraintDate || undefined },
        assigneeId: v.assigneeId,
        status: v.status,
        priority: v.priority,
        progress: num(v.progress) ?? 0,
        labels: v.labels
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean),
        dependencies: deps.read(v),
      }),
  });
}

export function openPhaseForm({ onSubmit }) {
  return formModal({
    title: 'Nouvelle phase',
    submitLabel: 'Créer',
    passwordNames: [],
    fields: [field({ label: 'Nom de la phase', name: 'name', required: true, autocomplete: 'off' })],
    onSubmit: ({ name }) => onSubmit({ name }),
  });
}

export function openMilestoneForm({ milestone, data, onSubmit }) {
  const deps = dependencyRows({ selfId: milestone?.id, nodes: allNodes(data), initial: milestone?.dependencies });
  const phases = data.tasks.filter((t) => t.kind === 'phase' && !t.deletedAt);
  return formModal({
    title: milestone ? `Modifier le jalon « ${milestone.name} »` : 'Nouveau jalon',
    submitLabel: milestone ? 'Enregistrer' : 'Créer',
    passwordNames: [],
    fields: [
      field({ label: 'Nom', name: 'name', value: milestone?.name ?? '', required: true, autocomplete: 'off' }),
      select(
        'Mode',
        'mode',
        MODES.map((m) => ({
          value: m.code,
          label: m.label.replace('Manuelle (dates fixes)', 'Manuel (date fixe)').replace('Automatique (calculée)', 'Automatique (calculé)'),
        })),
        milestone?.mode ?? 'manual',
      ),
      field({ label: 'Date (mode manuel)', name: 'date', type: 'date', value: milestone?.mode === 'auto' ? '' : (milestone?.date ?? '') }),
      select(
        'Phase',
        'phaseId',
        phases.map((p) => ({ value: p.id, label: p.name })),
        milestone?.phaseId,
        { empty: '—' },
      ),
      select(
        'Responsable',
        'ownerId',
        data.resources.map((r) => ({ value: r.id, label: r.displayName })),
        milestone?.ownerId,
        { empty: '—' },
      ),
      select(
        'Statut',
        'status',
        data.workflow.map((s) => ({ value: s.code, label: s.label })),
        milestone?.status ?? data.workflow[0].code,
      ),
      deps.element,
    ],
    onSubmit: (v) =>
      onSubmit({
        name: v.name,
        mode: v.mode,
        date: v.mode === 'manual' ? v.date : undefined,
        phaseId: v.phaseId,
        ownerId: v.ownerId,
        status: v.status,
        dependencies: deps.read(v),
      }),
  });
}

export function openBaselineForm({ onSubmit }) {
  return formModal({
    title: 'Définir une baseline',
    intro:
      'La baseline enregistre les dates actuelles de toutes les tâches et jalons pour les comparer plus tard au planning réel. Trois baselines au maximum sont conservées.',
    submitLabel: 'Enregistrer la baseline',
    passwordNames: [],
    fields: [field({ label: 'Nom de la baseline', name: 'name', required: true, autocomplete: 'off' })],
    onSubmit: ({ name }) => onSubmit({ name }),
  });
}
