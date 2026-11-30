/**
 * Sections « autres modules » des tableaux de bord projet et portefeuille : météo, documents, communications, réunions, décisions,
 * risques, méthodes. Valeurs calculées par les services de tableau de bord (jamais stockées) ; chaque entrée ouvre directement
 * l'objet. États vides explicites, statuts toujours avec un libellé, aucun HTML interprété.
 */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { DOC_STATUSES } from '../../modules/documents/document-model.js';
import { alert } from './alert.js';
import { card } from './card.js';
import { statusChip } from './weather-card.js';
import { loadingBlock, formatDate } from '../pages/page-helpers.js';

const hrefOf = (route) => `#${route.path}${route.focus ? `?focus=${encodeURIComponent(route.focus)}` : ''}`;
const link = (route, text) => h('a', { href: hrefOf(route) }, text);
const empty = (text) => h('p', { class: 'empty' }, text);
const list = (items, render, emptyText) =>
  items?.length ? h('ul', { class: 'list' }, ...items.map((i) => h('li', {}, ...render(i)))) : empty(emptyText);
const panel = (title, ...children) => card({ title, children, headingLevel: 3 });
const docStatus = (code) => DOC_STATUSES.find((s) => s.code === code)?.label ?? code;

/** Vue d'ensemble d'un projet (volet des autres modules de l'onglet « Synthèse »). */
export function projectOverviewPanel({ dashboard, projectId }) {
  const host = h(
    'section',
    { class: 'stack', 'aria-label': 'Vue d’ensemble des modules', 'data-role': 'project-overview' },
    loadingBlock(),
  );
  (async () => {
    try {
      const d = await dashboard.forProject(projectId);
      const cards = [];
      if (d.weather)
        cards.push(
          panel(
            'Météo actuelle',
            d.weather.id
              ? h(
                  'div',
                  { class: 'stack' },
                  h('p', {}, statusChip(d.weather.globalStatus), ` ${d.weather.period.label}`),
                  d.weather.keyMessage ? h('p', {}, d.weather.keyMessage) : null,
                  d.weather.stale ? alert({ level: 'warning', message: 'Cette météo date de plus de 35 jours : mettez-la à jour.' }) : null,
                  link(d.weather.route, 'Ouvrir la météo'),
                )
              : h('div', { class: 'stack' }, empty('Aucune météo pour ce projet.'), link(d.weather.route, 'Ouvrir la météo')),
          ),
        );
      if (d.documents)
        cards.push(
          panel(
            `Documents en attente de validation (${d.documents.awaitingCount})`,
            list(
              d.documents.awaiting,
              (x) => [link(x.route, x.label), ` — ${docStatus(x.status)}, ${formatDate(x.date)}`],
              'Aucun document en attente de validation.',
            ),
            d.documents.lateCount ? h('p', { class: 'muted' }, `${d.documents.lateCount} document(s) en retard.`) : null,
          ),
        );
      if (d.communications)
        cards.push(
          panel(
            'Communications programmées',
            list(
              d.communications.scheduled,
              (x) => [link(x.route, x.label), ` — ${formatDate(x.date)}`],
              'Aucune communication programmée.',
            ),
            h('p', { class: 'muted' }, `${d.communications.awaitingValidation} à valider, ${d.communications.lateCount} en retard.`),
          ),
        );
      if (d.meetings)
        cards.push(
          panel(
            'Réunions à venir',
            list(d.meetings, (x) => [link(x.route, x.label), ` — ${formatDate(x.date)}`], 'Aucune réunion à venir.'),
          ),
        );
      if (d.decisions)
        cards.push(
          panel(
            `Décisions en attente (${d.decisions.count})`,
            list(d.decisions.items, (x) => [link(x.route, x.label), ` — depuis ${x.ageDays} jour(s)`], 'Aucune décision en attente.'),
          ),
        );
      if (d.risks)
        cards.push(
          panel(
            `Risques critiques (${d.risks.count})`,
            list(d.risks.items, (x) => [link(x.route, x.label), ` — criticité ${x.criticality}`], 'Aucun risque critique.'),
          ),
        );
      if (d.recommended)
        cards.push(
          panel(
            'Méthodes recommandées',
            list(
              d.recommended,
              (x) => [link(x.route, x.label), x.reason ? ` — ${x.reason}` : ''],
              'Aucune méthode recommandée pour le moment.',
            ),
          ),
        );
      replace(
        host,
        h('h2', {}, 'Vue d’ensemble des modules'),
        d.unavailable.length ? alert({ level: 'warning', message: `Sections indisponibles : ${d.unavailable.join(', ')}.` }) : null,
        h('div', { class: 'grid-2' }, ...cards),
      );
    } catch (error) {
      replace(host, alert({ level: 'error', message: toUserMessage(error) }));
    }
  })();
  return host;
}

/** Volet « autres modules » du tableau de bord du portefeuille (suit les projets du périmètre filtré). */
export function portfolioOverviewPanel({ dashboard, projectIds }) {
  const host = h('section', { class: 'stack', 'aria-label': 'Autres modules', 'data-role': 'portfolio-overview' }, loadingBlock());
  (async () => {
    try {
      const o = await dashboard.overview({ projectIds });
      const cards = [];
      if (o.weather) {
        const c = o.weather.counts;
        cards.push(
          panel(
            'Météo consolidée',
            h('p', {}, `Vert : ${c.green} · Orange : ${c.amber} · Rouge : ${c.red} · Sans météo : ${c.none}`),
            h('h4', {}, `Projets rouges et orange (${o.weather.attentionCount})`),
            list(
              o.weather.attention,
              (x) => [statusChip(x.status), ' ', link(x.route, x.label), x.stale ? ' — à mettre à jour' : ''],
              'Aucun projet orange ou rouge.',
            ),
          ),
        );
      }
      if (o.risks)
        cards.push(
          panel(
            `Risques critiques (${o.risks.count})`,
            list(
              o.risks.items,
              (x) => [link(x.route, x.label), ` — ${x.projectLabel}, criticité ${x.criticality}`],
              'Aucun risque critique.',
            ),
          ),
        );
      if (o.decisions)
        cards.push(
          panel(
            `Décisions en attente (${o.decisions.count})`,
            list(
              o.decisions.items,
              (x) => [link(x.route, x.label), ` — ${x.projectLabel}, depuis ${x.ageDays} jour(s)`],
              'Aucune décision en attente.',
            ),
          ),
        );
      if (o.documents)
        cards.push(
          panel(
            `Documents en retard (${o.documents.count})`,
            list(o.documents.items, (x) => [link(x.route, x.label), ` — ${x.projectLabel}`], 'Aucun document en retard.'),
          ),
        );
      if (o.communications)
        cards.push(
          panel(
            `Communications en retard (${o.communications.count})`,
            list(
              o.communications.items,
              (x) => [link(x.route, x.label), ` — ${x.projectLabel}, prévue le ${formatDate(x.date)}`],
              'Aucune communication en retard.',
            ),
          ),
        );
      replace(
        host,
        h('h2', {}, 'Vue d’ensemble des modules'),
        o.unavailable.length ? alert({ level: 'warning', message: `Sections indisponibles : ${o.unavailable.join(', ')}.` }) : null,
        h('div', { class: 'grid-2' }, ...cards),
      );
    } catch (error) {
      replace(host, alert({ level: 'error', message: toUserMessage(error) }));
    }
  })();
  return host;
}
