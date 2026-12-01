/** Diffusion et notifications : revues à traiter, validations, publications récentes (rediffusion), alertes, journal de consultation local. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { labelOf } from '../../modules/documents/document-model.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { peopleChecklist, readChecklist, statusBadge } from '../components/document-ui.js';
import { governanceForm, textareaField } from '../components/governance-fields.js';
import { table } from '../components/table.js';
import { dataError, formatDate, formatDateTime, loadingBlock } from './page-helpers.js';
import { documentsNav } from './documents.js';

const link = (d) => h('a', { href: `#/documents/${d.id}` }, d.title);

export function createDocumentDiffusionPage({ docs, auth, notifier, router, prefs, onDataChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });

    async function recentDocuments() {
      const ids = prefs ? await prefs.recent() : [];
      if (!ids.length) return [];
      const { items } = await docs.service.list({ filters: { ids } }, { page: 1, size: ids.length });
      return ids.map((id) => items.find((d) => d.id === id)).filter(Boolean);
    }

    async function load() {
      try {
        const [directory, pending, recent, expiring, orphans, consulted] = await Promise.all([
          docs.service.directory(),
          docs.reviews.pendingForMe(),
          docs.service.list({ filters: { statuses: ['published'] }, sort: { key: 'updatedAt', direction: 'desc' } }, { page: 1, size: 10 }),
          docs.service.expiring(),
          docs.links.orphans(),
          recentDocuments(),
        ]);
        paint({ directory, pending, recent: recent.items, expiring, orphans, consulted });
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    function distributeForm(doc, directory) {
      governanceForm({
        title: `Diffuser « ${doc.title} »`,
        submitLabel: 'Diffuser',
        fields: [
          peopleChecklist({
            legend: 'Destinataires',
            prefix: 'recipient',
            people: directory.people,
            selected: doc.distribution?.listIds ?? [],
          }),
          textareaField({ label: 'Message (facultatif)', name: 'note', rows: 2 }),
        ],
        onSubmit: async (v) => {
          await docs.reviews.distribute(doc.id, { recipientIds: readChecklist(v, 'recipient'), note: v.note });
          notify('success', 'Document diffusé.');
          onDataChanged?.();
          await load();
        },
      });
    }

    function paint({ directory, pending, recent, expiring, orphans, consulted }) {
      const section = (title, ...children) => h('section', { class: 'stack' }, h('h2', {}, title), ...children);
      const canPublish = auth.can('documents.publish');
      const person = (id) => directory.people.find((p) => p.id === id)?.displayName ?? '—';
      const mine = directory.me.resourceId;
      replace(
        host,
        mine
          ? null
          : alert({
              level: 'info',
              message:
                'Votre compte n’est pas associé à une personne : vos revues en attente ne peuvent pas être listées. Demandez à un Administrateur de faire le lien.',
            }),
        section(
          'À traiter',
          table({
            caption: 'Revues et validations en attente',
            emptyText: 'Rien à traiter pour le moment.',
            columns: [
              { key: 'title', label: 'Document', render: link },
              { key: 'status', label: 'Statut', render: (d) => statusBadge(d) },
              { key: 'action', label: 'Action attendue', render: (d) => (d.status === 'to_validate' ? 'Validation' : 'Revue') },
              { key: 'updatedAt', label: 'Depuis le', render: (d) => formatDate(d.updatedAt) },
            ],
            rows: pending,
          }),
        ),
        section(
          'Publications récentes',
          table({
            caption: 'Documents publiés',
            emptyText: 'Aucun document publié.',
            columns: [
              { key: 'title', label: 'Document', render: link },
              { key: 'version', label: 'Version', render: (d) => `v${d.version}` },
              { key: 'publishedAt', label: 'Publié le', render: (d) => formatDate(d.publishedAt) },
              {
                key: 'diffusion',
                label: 'Diffusé à',
                render: (d) => (d.distribution?.listIds?.length ? d.distribution.listIds.map(person).join(', ') : '—'),
              },
              {
                key: 'actions',
                label: 'Actions',
                render: (d) =>
                  canPublish
                    ? button({
                        label: 'Diffuser',
                        variant: 'ghost',
                        onClick: () => distributeForm(d, directory),
                        attrs: { 'data-action': 'distribute', 'aria-label': `Diffuser ${d.title}` },
                      })
                    : null,
              },
            ],
            rows: recent,
          }),
        ),
        section(
          'Expiration proche',
          table({
            caption: 'Documents qui expirent bientôt',
            emptyText: 'Aucun document n’expire prochainement.',
            columns: [
              { key: 'title', label: 'Document', render: link },
              { key: 'expiresAt', label: 'Expire le', render: (d) => formatDate(d.expiresAt) },
              { key: 'type', label: 'Type', render: (d) => labelOf(directory.settings.types, d.type) },
            ],
            rows: expiring,
          }),
        ),
        section(
          'Documents orphelins',
          h('p', { class: 'muted' }, 'Documents qui ne sont liés à aucun objet du projet (hors le projet lui-même).'),
          table({
            caption: 'Documents orphelins',
            emptyText: 'Aucun document orphelin.',
            columns: [
              { key: 'title', label: 'Document', render: link },
              { key: 'updatedAt', label: 'Mis à jour', render: (d) => formatDateTime(d.updatedAt) },
            ],
            rows: orphans,
          }),
        ),
        section(
          'Consultés récemment (sur ce poste)',
          h('p', { class: 'muted' }, 'Ces informations restent sur votre poste et ne sont pas écrites dans OneDrive.'),
          table({
            caption: 'Documents consultés récemment',
            emptyText: 'Aucune consultation enregistrée.',
            columns: [{ key: 'title', label: 'Document', render: (d) => h('a', { href: `#/documents/${d.id}` }, d.title ?? d.id) }],
            rows: consulted,
          }),
        ),
      );
    }

    load().catch((error) => replace(host, alert({ level: 'error', message: toUserMessage(error) })));
    return h('div', { class: 'stack' }, h('h1', {}, 'Diffusion et notifications'), documentsNav('/documents/diffusion'), host);
  };
}
