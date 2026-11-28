import { h, uniqueId } from '../../core/dom.js';
import { button } from './button.js';
import { kpiCard, kpiGrid } from './kpi-card.js';
import { barChart } from './portfolio-chart.js';
import { field, governanceForm } from './governance-fields.js';
import { table } from './table.js';
import { STATUSES } from '../../modules/projects/project-model.js';
import { displayCell } from '../../modules/reports/export-service.js';
import { formatDate } from '../pages/page-helpers.js';

const labelled = (text, node) => {
  const id = uniqueId('crit');
  node.id = id;
  return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, text), node);
};
const select = (name, options, value, empty = 'Tous') =>
  h(
    'select',
    { class: 'input', name },
    h('option', { value: '' }, empty),
    ...options.map((o) => h('option', { value: o.value, selected: String(o.value) === String(value ?? '') }, o.label)),
  );

/** Lit les critères d'un formulaire de filtres (valeurs vides ignorées). */
export function readCriteria(form) {
  const v = (name) => form.elements[name]?.value || undefined;
  const out = {
    text: v('text')?.trim() || undefined,
    portfolioId: v('portfolioId'),
    programId: v('programId'),
    directionId: v('directionId'),
    year: v('year') ? Number(v('year')) : undefined,
    managerId: v('managerId'),
    objectiveId: v('objectiveId'),
    statuses: [...form.querySelectorAll('input[name="statuses"]:checked')].map((i) => i.value),
    riskLevels: v('riskLevel') ? [v('riskLevel')] : [],
    unlinked: form.elements.unlinked?.checked || undefined,
  };
  return Object.fromEntries(Object.entries(out).filter(([, x]) => x !== undefined && !(Array.isArray(x) && !x.length)));
}

/**
 * Formulaire de filtres du portefeuille et des rapports : portefeuille, programme, direction, année, statut, responsable,
 * niveau de risque, objectif stratégique ; vues enregistrées (liste + enregistrement si autorisé).
 * @param {{ lists: object, criteria?: object, views?: object[], canSave?: boolean, onApply: (criteria: object) => void,
 *   onSaveView?: (input: { name: string, shared: boolean }) => Promise<void>, onPickView?: (view: object) => void, extra?: Node[] }} options
 */
export function criteriaForm({ lists, criteria = {}, views = [], canSave = false, onApply, onSaveView, onPickView, extra = [] }) {
  const years = [...new Set(lists.years)].sort();
  const form = h(
    'form',
    { class: 'filters stack', role: 'search', 'aria-label': 'Filtres', onSubmit: (e) => (e.preventDefault(), onApply(readCriteria(form))) },
    h(
      'div',
      { class: 'filters__main' },
      labelled('Rechercher', h('input', { class: 'input', name: 'text', type: 'search', value: criteria.text ?? '', autocomplete: 'off' })),
      labelled(
        'Portefeuille',
        select(
          'portfolioId',
          lists.portfolios.map((p) => ({ value: p.id, label: p.name })),
          criteria.portfolioId,
        ),
      ),
      labelled(
        'Programme',
        select(
          'programId',
          lists.programs.map((p) => ({ value: p.id, label: p.name })),
          criteria.programId,
        ),
      ),
      labelled(
        'Direction',
        select(
          'directionId',
          lists.directions.map((d) => ({ value: d.id, label: d.name })),
          criteria.directionId,
        ),
      ),
      labelled(
        'Année',
        select(
          'year',
          years.map((y) => ({ value: y, label: String(y) })),
          criteria.year,
        ),
      ),
      labelled(
        'Responsable',
        select(
          'managerId',
          lists.resources.map((r) => ({ value: r.id, label: r.displayName })),
          criteria.managerId,
        ),
      ),
      labelled(
        'Niveau de risque',
        select('riskLevel', [...lists.riskLevels, { value: 'none', label: 'Aucun risque' }], criteria.riskLevels?.[0]),
      ),
      labelled(
        'Objectif stratégique',
        select(
          'objectiveId',
          lists.objectives.map((o) => ({ value: o.id, label: o.label })),
          criteria.objectiveId,
        ),
      ),
    ),
    h(
      'details',
      { class: 'filters__more' },
      h('summary', {}, 'Statuts'),
      h(
        'div',
        { class: 'toolbar' },
        ...STATUSES.map((s) =>
          h(
            'label',
            { class: 'checkbox' },
            h('input', { type: 'checkbox', name: 'statuses', value: s.code, checked: (criteria.statuses ?? []).includes(s.code) }),
            ` ${s.label}`,
          ),
        ),
      ),
      h(
        'label',
        { class: 'checkbox' },
        h('input', { type: 'checkbox', name: 'unlinked', checked: Boolean(criteria.unlinked) }),
        ' Projets non rattachés seulement',
      ),
    ),
    ...extra,
    h(
      'div',
      { class: 'toolbar' },
      button({ label: 'Appliquer les filtres', variant: 'primary', type: 'submit', attrs: { 'data-action': 'apply-filters' } }),
      button({ label: 'Réinitialiser', variant: 'ghost', onClick: () => onApply({}), attrs: { 'data-action': 'reset-filters' } }),
      views.length
        ? h(
            'label',
            {},
            'Vues enregistrées : ',
            h(
              'select',
              {
                class: 'input',
                'aria-label': 'Vues enregistrées',
                name: 'view',
                onChange: (e) => {
                  const view = views.find((x) => x.id === e.target.value);
                  if (view) onPickView?.(view);
                },
              },
              h('option', { value: '' }, '—'),
              ...views.map((v) => h('option', { value: v.id }, `${v.name}${v.shared ? ' (partagée)' : ''}`)),
            ),
          )
        : null,
      canSave
        ? button({
            label: 'Enregistrer ce filtre',
            onClick: () =>
              governanceForm({
                title: 'Enregistrer le filtre',
                submitLabel: 'Enregistrer',
                fields: [
                  field({ label: 'Nom', name: 'name', required: true, autocomplete: 'off' }),
                  h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name: 'shared' }), ' Partager avec les autres profils'),
                ],
                onSubmit: (v) => onSaveView({ name: v.name, shared: Boolean(v.shared) }, readCriteria(form)),
              }),
            attrs: { 'data-action': 'save-view' },
          })
        : null,
    ),
  );
  return form;
}

/** Affichage d'un rapport généré : en-tête, indicateurs, graphiques SVG accessibles, tableaux. */
export function reportView(report) {
  const filters = Object.entries(report.filters ?? {}).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length));
  return h(
    'article',
    { class: 'report stack', 'aria-label': report.title, 'data-report': report.type },
    h(
      'header',
      { class: 'stack' },
      h('h2', {}, report.title),
      h(
        'p',
        { class: 'field__hint' },
        `${report.scopeLabel || 'Tous les projets visibles'} — ${report.projectCount} projet(s) — généré le ${formatDate(report.generatedAt.slice(0, 10))}${filters.length ? ` — filtres : ${filters.map(([k, v]) => `${k} = ${Array.isArray(v) ? v.join(', ') : v}`).join(' ; ')}` : ''}`,
      ),
    ),
    kpiGrid(
      report.kpis.map((k) => kpiCard({ id: k.id, label: k.label, value: k.value, tone: k.tone })),
      'Indicateurs du rapport',
    ),
    ...(report.charts ?? []).map((c) => barChart({ title: c.title, description: c.description, series: c.series, max: c.max })),
    ...report.tables.map((t) =>
      table({
        caption: t.title,
        emptyText: 'Aucune ligne.',
        rows: t.rows,
        columns: t.columns.map((c) => ({ key: c.key, label: c.label, render: (r) => displayCell(c, r) })),
      }),
    ),
  );
}
