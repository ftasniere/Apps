/** Onglet « Communication » de la fiche projet : récentes, à venir, à valider, réunions, décisions à communiquer, parties prenantes clés. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { COMM_TYPES, MEETING_TYPES, labelOf } from '../../modules/communication/communication-model.js';
import { alert } from './alert.js';
import { commStatusBadge, supportBadge } from './communication-ui.js';
import { table } from './table.js';
import { formatDate, formatDateTime, loadingBlock } from '../pages/page-helpers.js';

const section = (title, content) => h('section', { class: 'stack', 'aria-label': title }, h('h2', {}, title), content);

export function communicationProjectTab({ comm, auth, projectId }) {
  const host = h('div', { class: 'stack' }, loadingBlock());
  (async () => {
    try {
      const [list, meetings, decisions, keys] = await Promise.all([
        comm.communications.list(
          { filters: { projectIds: [projectId] }, sort: { key: 'updatedAt', direction: 'desc' } },
          { page: 1, size: 1000 },
        ),
        comm.meetings.upcoming(projectId, 5),
        comm.communications.decisionsToCommunicate(projectId),
        comm.stakeholders.mostImpacted(projectId, 5),
      ]);
      const link = (c) => h('a', { href: `#/communication/${c.id}` }, c.title);
      const rows = (items, caption, text) =>
        table({
          caption,
          emptyText: text,
          columns: [
            { key: 'title', label: 'Objet', render: link },
            { key: 'type', label: 'Type', render: (c) => labelOf(COMM_TYPES, c.type) },
            { key: 'scheduledAt', label: 'Date prévue', render: (c) => (c.scheduledAt ? formatDate(c.scheduledAt.slice(0, 10)) : '—') },
            { key: 'status', label: 'Statut', render: commStatusBadge },
          ],
          rows: items,
        });
      replace(
        host,
        h(
          'div',
          { class: 'toolbar' },
          auth.can('communication.create')
            ? h(
                'a',
                { class: 'btn btn--primary', href: `#/projets/${projectId}/communication/nouvelle`, 'data-action': 'new-communication' },
                'Nouvelle communication',
              )
            : null,
          auth.can('communication.meetings')
            ? h(
                'a',
                { class: 'btn btn--secondary', href: `#/projets/${projectId}/reunions/nouvelle`, 'data-action': 'new-meeting' },
                'Nouvelle réunion',
              )
            : null,
          h('a', { class: 'btn btn--secondary', href: `#/communication/plan/${projectId}` }, 'Plan de communication'),
        ),
        section(
          'Communications récentes',
          rows(list.items.filter((c) => c.status === 'sent').slice(0, 5), 'Communications récentes', 'Aucune communication envoyée.'),
        ),
        section(
          'Communications à venir',
          rows(
            list.items.filter((c) => ['validated', 'scheduled'].includes(c.status)),
            'Communications à venir',
            'Aucune communication à venir.',
          ),
        ),
        section(
          'En attente de validation',
          rows(
            list.items.filter((c) => c.status === 'in_review'),
            'Communications en attente de validation',
            'Aucune communication en attente de validation.',
          ),
        ),
        section(
          'Réunions à venir',
          table({
            caption: 'Réunions à venir',
            emptyText: 'Aucune réunion planifiée.',
            columns: [
              { key: 'title', label: 'Réunion', render: (m) => h('a', { href: `#/communication/reunions/${m.id}` }, m.title) },
              { key: 'type', label: 'Type', render: (m) => labelOf(MEETING_TYPES, m.type) },
              { key: 'scheduledAt', label: 'Date', render: (m) => formatDateTime(m.scheduledAt) },
            ],
            rows: meetings,
          }),
        ),
        section(
          'Décisions à communiquer',
          table({
            caption: 'Décisions à communiquer',
            emptyText: 'Aucune décision en attente de communication.',
            columns: [{ key: 'subject', label: 'Décision' }],
            rows: decisions,
          }),
        ),
        section(
          'Parties prenantes clés',
          table({
            caption: 'Parties prenantes clés',
            emptyText: 'Aucune partie prenante.',
            columns: [
              { key: 'name', label: 'Nom' },
              { key: 'impact', label: 'Impact' },
              { key: 'support', label: 'Soutien', render: (s) => supportBadge(s.supportLevel) },
            ],
            rows: keys,
          }),
        ),
      );
    } catch (error) {
      replace(host, alert({ level: 'error', message: toUserMessage(error) }));
    }
  })();
  return host;
}
