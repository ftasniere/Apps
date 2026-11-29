/** Utilisation de la boîte à outils : répartition, fiches les plus utilisées, jamais utilisées, à revoir, récentes. Consultations = locales au poste. */
import { h, replace } from '../../core/dom.js';
import { STATUSES } from '../../modules/methodology/methodology-model.js';
import { kpiCard, kpiGrid } from '../components/kpi-card.js';
import { labelIn, methodsNav } from '../components/methodology-ui.js';
import { table } from '../components/table.js';
import { dataError, formatDate, loadingBlock } from './page-helpers.js';

export function createMethodologyDashboardPage({ methods, prefs, auth }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    (async () => {
      try {
        const [dir, views] = await Promise.all([methods.cards.directory(), prefs.views()]);
        const d = await methods.usage.dashboard({ localViews: views });
        const lists = dir.taxonomy.lists;
        const link = (c) => h('a', { href: `#/methodes/${c.id}` }, `${c.code} — ${c.title}`);
        const counts = (record, items) => Object.entries(record).map(([code, n]) => ({ label: labelIn(items, code), n }));
        replace(
          host,
          methodsNav('/methodes/tableau-de-bord', auth),
          h('h1', {}, 'Utilisation de la boîte à outils'),
          kpiGrid(
            [
              kpiCard({ id: 'cards', label: 'Fiches', value: d.totals.cards }),
              kpiCard({ id: 'published', label: 'Publiées', value: d.totals.published }),
              kpiCard({ id: 'drafts', label: 'Brouillons', value: d.totals.drafts }),
              kpiCard({ id: 'review', label: 'En revue ou validation', value: d.totals.inReview }),
              kpiCard({ id: 'obsolete', label: 'Obsolètes', value: d.totals.obsolete }),
            ],
            'Indicateurs de la bibliothèque',
          ),
          h(
            'p',
            {},
            `Créations depuis les fiches — tâches : ${d.usage.tasks}, risques : ${d.usage.risks}, décisions : ${d.usage.decisions}, documents : ${d.usage.documents}, duplications : ${d.usage.duplications}.`,
          ),
          table({
            caption: 'Fiches par statut',
            columns: [
              { key: 'label', label: 'Statut' },
              { key: 'n', label: 'Fiches' },
            ],
            rows: counts(
              d.byStatus,
              STATUSES.map((s) => ({ code: s.code, label: s.label })),
            ),
          }),
          table({
            caption: 'Fiches par catégorie',
            columns: [
              { key: 'label', label: 'Catégorie' },
              { key: 'n', label: 'Fiches' },
            ],
            rows: counts(d.byCategory, lists.categories),
          }),
          table({
            caption: 'Fiches les plus utilisées',
            emptyText: 'Aucune utilisation enregistrée.',
            columns: [
              { key: 'title', label: 'Fiche', render: link },
              { key: 'uses', label: 'Utilisations' },
              { key: 'views', label: 'Vos consultations' },
            ],
            rows: d.mostUsed,
          }),
          table({
            caption: 'Fiches publiées jamais utilisées',
            emptyText: 'Toutes les fiches publiées ont été utilisées ou consultées.',
            columns: [{ key: 'title', label: 'Fiche', render: link }],
            rows: d.neverUsed,
          }),
          table({
            caption: 'Fiches à revoir',
            emptyText: 'Aucune fiche à revoir.',
            columns: [
              { key: 'title', label: 'Fiche', render: link },
              { key: 'reviewDueAt', label: 'Revue prévue le', render: (c) => formatDate(c.reviewDueAt) },
            ],
            rows: d.reviewDue,
          }),
          table({
            caption: 'Dernières modifications',
            columns: [
              { key: 'title', label: 'Fiche', render: link },
              { key: 'updatedAt', label: 'Date', render: (c) => formatDate(c.updatedAt) },
            ],
            rows: d.recent,
          }),
        );
      } catch (error) {
        replace(host, dataError(error));
      }
    })();
    return host;
  };
}
