import { h } from '../../core/dom.js';
import { formatMoney } from '../../modules/projects/project-model.js';
import { isLate } from '../../modules/projects/project-filters.js';
import { healthBadge, priorityBadge, statusBadge } from './project-badges.js';

const dateFr = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR') : '—');

/** Carte projet (vue « Cartes » et mobile). */
export function projectCard({ project, managerName, today }) {
  const late = isLate(project, today);
  return h(
    'article',
    { class: 'project-card', 'data-project-id': project.id },
    h('h3', { class: 'project-card__title' }, h('a', { href: `#/projets/${project.id}` }, project.name)),
    h('p', { class: 'project-card__code' }, project.code),
    h(
      'p',
      { class: 'project-card__badges' },
      statusBadge(project.status),
      priorityBadge(project.priority),
      project.health ? healthBadge(project.health) : null,
    ),
    h(
      'dl',
      { class: 'project-card__facts' },
      h('dt', {}, 'Chef de projet'),
      h('dd', {}, managerName || '—'),
      h('dt', {}, 'Échéance'),
      h('dd', {}, dateFr(project.plannedEnd), late ? ' ' : null, late ? h('strong', { class: 'late' }, '(en retard)') : null),
      h('dt', {}, 'Budget prévu'),
      h('dd', {}, formatMoney(project.budget?.planned)),
    ),
    h(
      'label',
      { class: 'project-card__progress' },
      `Avancement : ${project.progress ?? 0} %`,
      h('progress', { max: 100, value: project.progress ?? 0 }, `${project.progress ?? 0} %`),
    ),
  );
}
