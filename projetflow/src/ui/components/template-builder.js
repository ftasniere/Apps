import { h } from '../../core/dom.js';
import { field, governanceForm, lines, optional, selectField, textareaField } from './governance-fields.js';
import { PHASES, PRIORITIES } from '../../modules/projects/project-model.js';
import * as text from '../../modules/settings/template-text.js';

const area = (label, name, value, hint, rows = 4) => textareaField({ label, name, value, rows, hint });

/** Création / modification d'un modèle de projet (saisie « une ligne par élément » : voir `template-text.js`). */
export function openTemplateBuilder({ template, onSubmit }) {
  return governanceForm({
    title: template ? `Modifier le modèle « ${template.name} »` : 'Nouveau modèle de projet',
    submitLabel: template ? 'Enregistrer' : 'Créer le modèle',
    intro: 'Un élément par ligne ; les colonnes sont séparées par « | ». Les durées sont en jours ouvrés.',
    fields: [
      field({ label: 'Nom du modèle', name: 'name', value: template?.name ?? '', required: true, autocomplete: 'off' }),
      textareaField({ label: 'Description', name: 'description', value: template?.description ?? '', rows: 2 }),
      h('h3', {}, 'Valeurs par défaut du projet'),
      selectField({
        label: 'Priorité',
        name: 'priority',
        value: template?.project?.priority,
        empty: '—',
        options: PRIORITIES.map((p) => ({ value: p.code, label: p.label })),
      }),
      selectField({
        label: 'Phase',
        name: 'phase',
        value: template?.project?.phase,
        empty: '—',
        options: PHASES.map((p) => ({ value: p.code, label: p.label })),
      }),
      area('Objectifs (un par ligne)', 'objectives', (template?.project?.objectives ?? []).join('\n'), undefined, 3),
      h('h3', {}, 'Contenu du modèle'),
      area('Phases', 'phases', text.formatPhases(template?.phases), 'clé | nom'),
      area(
        'Tâches',
        'tasks',
        text.formatTasks(template?.tasks),
        'clé | nom | clé de phase | durée | prédécesseurs (clé ou clé:FS:décalage, séparés par des virgules)',
        6,
      ),
      area(
        'Jalons',
        'milestones',
        text.formatMilestones(template?.milestones),
        'clé | nom | tâches précédentes (clés séparées par des virgules)',
        3,
      ),
      area(
        'Risques et opportunités',
        'risks',
        text.formatRisks(template?.risks),
        'clé | titre | risk ou opportunity | probabilité | impact | stratégie',
        4,
      ),
      area('Documents', 'documents', text.formatDocuments(template?.documents), 'clé | titre | type', 3),
    ],
    onSubmit: (v) => {
      const project = {};
      if (optional(v.priority)) project.priority = v.priority;
      if (optional(v.phase)) project.phase = v.phase;
      if (lines(v.objectives).length) project.objectives = lines(v.objectives);
      return onSubmit({
        name: v.name,
        description: v.description,
        project,
        phases: text.parsePhases(v.phases),
        tasks: text.parseTasks(v.tasks),
        milestones: text.parseMilestones(v.milestones),
        risks: text.parseRisks(v.risks),
        documents: text.parseDocuments(v.documents),
      });
    },
  });
}
