/** Fiche document : détails, versions, revue et validation, liens, commentaires, historique, actions selon l'état et le profil. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import {
  CONFIDENTIALITY_LEVELS,
  DOC_STATUSES,
  LANGUAGES,
  SOURCE_TYPES,
  isDeleted,
  labelOf,
} from '../../modules/documents/document-model.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { documentLinkPanel } from '../components/document-link-panel.js';
import { documentReviewPanel } from '../components/document-review-panel.js';
import { confidentialityBadge, formatBytes, peopleChecklist, readChecklist, sourceLink, statusBadge } from '../components/document-ui.js';
import { documentVersionHistory } from '../components/document-version-history.js';
import { selectField, textareaField, field } from '../components/governance-fields.js';
import { governanceForm } from '../components/governance-fields.js';
import { icon } from '../icons/icons.js';
import { tabs } from '../components/tabs.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, formatDate, formatDateTime, loadingBlock } from './page-helpers.js';
import { documentsNav } from './documents.js';

export function createDocumentDetailPage({ docs, prefs, auth, notifier, router, onDataChanged }) {
  return function render(ctx) {
    const { id } = ctx.params;
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, documentsNav('/documents'), host);
    const notify = (level, message) => notifier.notify({ level, message });
    let selectedTab = 'details';

    async function load() {
      try {
        const [doc, directory] = await Promise.all([docs.service.consult(id), docs.service.directory()]);
        await prefs.noteViewed(id);
        const [history, links, candidates, favorite] = await Promise.all([
          docs.versions.history(id),
          docs.links.describe(id),
          auth.can('documents.update') ? docs.links.candidates(doc.projectId) : [],
          prefs.isFavorite(id),
        ]);
        paint({ doc, directory, history, links, candidates, favorite });
      } catch (error) {
        replace(
          host,
          error?.code === 'E_NOT_FOUND'
            ? alert({ level: 'error', message: 'Ce document est introuvable ou vous n’y avez pas accès.' })
            : dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }),
        );
      }
    }
    const act = (task, success) => async () => {
      try {
        await task();
        if (success) notify('success', success);
        await load();
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    };

    function paint({ doc, directory, history, links, candidates, favorite }) {
      const people = Object.fromEntries(directory.people.map((p) => [p.id, p.displayName]));
      const project = directory.projects.find((p) => p.id === doc.projectId);
      const name = (pid) => (pid ? (people[pid] ?? '—') : '—');
      const names = (list) => (list?.length ? list.map(name).join(', ') : '—');
      const cfg = directory.settings;
      const deleted = isDeleted(doc);
      const locked = doc.lock && new Date(doc.lock.expiresAt) > new Date();
      const can = (permission) => auth.can(permission) && !deleted;

      const dl = (pairs) => h('dl', { class: 'facts' }, ...pairs.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v ?? '—')]));
      const details = h(
        'div',
        { class: 'stack' },
        doc.description ? h('p', {}, doc.description) : h('p', { class: 'empty' }, 'Aucune description.'),
        dl([
          ['Code', doc.code],
          ['Type', labelOf(cfg.types, doc.type)],
          ['Catégorie', doc.category ? labelOf(cfg.categories, doc.category) : '—'],
          ['Phase', doc.phase ?? '—'],
          ['Projet', project ? h('a', { href: `#/projets/${project.id}` }, `${project.code} — ${project.name}`) : '—'],
          ['Version', `v${doc.version}${doc.isLatest ? ' (dernière)' : ''}`],
          ['Langue', labelOf(LANGUAGES, doc.language)],
          ['Référence', doc.reference || '—'],
          ['Confidentialité', confidentialityBadge(doc.confidentiality)],
          ['Conservation', doc.retentionYears !== null && doc.retentionYears !== undefined ? `${doc.retentionYears} an(s)` : '—'],
        ]),
        h('h2', {}, 'Personnes'),
        dl([
          ['Auteur', name(doc.authorId)],
          ['Contributeurs', names(doc.contributors)],
          ['Relecteurs', names(doc.reviewers)],
          ['Validateur', name(doc.validatorId)],
          ['Propriétaire', name(doc.ownerId)],
          ['Diffuseur', name(doc.diffuserId)],
          ['Liste de diffusion', names(doc.distribution?.listIds)],
        ]),
        h('h2', {}, 'Dates'),
        dl([
          ['Créé le', formatDateTime(doc.createdAt)],
          ['Modifié le', formatDateTime(doc.updatedAt)],
          ['Revue le', formatDateTime(doc.reviewedAt)],
          ['Validé le', formatDateTime(doc.validatedAt)],
          ['Publié le', formatDateTime(doc.publishedAt)],
          ['Expire le', doc.expiresAt ? formatDate(doc.expiresAt) : '—'],
        ]),
        h('h2', {}, 'Source et fichier'),
        dl([
          ['Source', labelOf(SOURCE_TYPES, doc.sourceType)],
          ['Lien', sourceLink(doc)],
          ['Nom du fichier', doc.fileName ?? '—'],
          ['Emplacement (dossier de données)', doc.sourcePath ? h('code', {}, doc.sourcePath) : '—'],
          ['Modèle d’origine', doc.fromTemplate ? 'Généré depuis un modèle' : '—'],
          ['Taille', formatBytes(doc.fileSize)],
          ['Type MIME', doc.mimeType ?? '—'],
          ['Empreinte (SHA-256)', doc.checksum ? h('code', {}, doc.checksum) : '—'],
          ['Identifiant OneDrive', doc.oneDriveItemId ?? '—'],
        ]),
        h('h2', {}, 'Indexation'),
        dl([
          ['Tags', doc.tags?.length ? doc.tags.map((t) => badge({ label: t, tone: 'neutral' })) : '—'],
          ['Mots-clés', doc.keywords?.length ? doc.keywords.join(', ') : '—'],
        ]),
        directory.customFields.length
          ? h(
              'div',
              { class: 'stack' },
              h('h2', {}, 'Champs personnalisés'),
              dl(
                directory.customFields.map((d) => [
                  d.label,
                  doc.customFields?.[d.key] === undefined ? '—' : String(doc.customFields[d.key]),
                ]),
              ),
            )
          : null,
      );

      const comments = h(
        'section',
        { class: 'stack', 'aria-label': 'Commentaires et fil de discussion' },
        doc.comments.length
          ? h(
              'ol',
              { class: 'stack', 'aria-label': 'Commentaires' },
              ...doc.comments.map((c) =>
                h(
                  'li',
                  { class: c.parentId ? 'comment comment--reply' : 'comment' },
                  h(
                    'p',
                    {},
                    h('strong', {}, c.authorLabel ?? 'Auteur'),
                    ` ${formatDateTime(c.at)} · v${c.version}${c.parentId ? ' · réponse' : ''}`,
                  ),
                  h('p', {}, c.text),
                ),
              ),
            )
          : h('p', { class: 'empty' }, 'Aucun commentaire.'),
        can('documents.comment')
          ? h(
              'form',
              {
                class: 'stack',
                'aria-label': 'Ajouter un commentaire',
                onSubmit: async (e) => {
                  e.preventDefault();
                  const text = e.target.elements.text.value;
                  await act(
                    () =>
                      docs.service.addComment(id, {
                        text,
                        ...(e.target.elements.parentId.value ? { parentId: e.target.elements.parentId.value } : {}),
                      }),
                    'Commentaire ajouté.',
                  )();
                },
              },
              textareaField({ label: 'Votre commentaire', name: 'text', rows: 3 }),
              selectField({
                label: 'En réponse à',
                name: 'parentId',
                options: doc.comments.map((c, i) => ({ value: c.id, label: `Commentaire ${i + 1} — ${c.text.slice(0, 40)}` })),
                empty: 'Nouvelle discussion',
              }),
              button({ label: 'Publier le commentaire', type: 'submit', variant: 'primary', attrs: { 'data-action': 'comment' } }),
            )
          : null,
      );

      const reviewPanel = documentReviewPanel({
        doc,
        people,
        can: {
          requestReview: can('documents.review'),
          respond: can('documents.review'),
          validate: can('documents.validate'),
          publish: can('documents.publish'),
          waiver: cfg.allowPublishWithoutValidation,
        },
        actions: {
          requestReview: () => requestReviewForm(doc, directory),
          respond: () => respondForm(doc, directory),
          validate: () => validationForm(doc),
          publish: () => publishForm(doc, cfg),
        },
      });

      const historyTable = table({
        caption: 'Journal du document',
        emptyText: 'Aucune action enregistrée.',
        columns: [
          { key: 'at', label: 'Date', render: (a) => formatDateTime(a.at) },
          { key: 'action', label: 'Action', render: (a) => a.action },
          { key: 'reason', label: 'Motif', render: (a) => a.reason || '—' },
        ],
        rows: [...doc.audit].reverse(),
      });

      const lifecycle = h(
        'div',
        { class: 'toolbar', 'aria-label': 'Actions du document' },
        button({
          label: favorite ? 'Retirer des favoris' : 'Ajouter aux favoris',
          variant: 'ghost',
          icon: favorite ? 'etoile-pleine' : 'etoile',
          attrs: { 'data-action': 'favorite', 'aria-pressed': String(favorite) },
          onClick: act(async () => {
            await prefs.toggleFavorite(id);
          }),
        }),
        can('documents.update') && doc.status === 'draft'
          ? h('a', { class: 'btn btn--primary', href: `#/documents/${id}/modifier`, 'data-action': 'edit' }, 'Modifier')
          : null,
        can('documents.update') && ['validated', 'published', 'obsolete'].includes(doc.status)
          ? button({
              label: 'Nouvelle version',
              variant: 'primary',
              onClick: () => newVersionDialog(),
              attrs: { 'data-action': 'new-version-top' },
            })
          : null,
        can('documents.publish') && doc.status === 'published'
          ? button({
              label: 'Rendre obsolète',
              onClick: () =>
                reasonDialog(
                  'Rendre obsolète',
                  `Rendre « ${doc.title} » obsolète ?`,
                  'Rendre obsolète',
                  (reason) => docs.service.markObsolete(id, reason),
                  'Document rendu obsolète.',
                ),
              attrs: { 'data-action': 'obsolete' },
            })
          : null,
        can('documents.update') && !['archived', 'deleted'].includes(doc.status)
          ? button({
              label: 'Archiver',
              onClick: () =>
                reasonDialog(
                  'Archiver le document',
                  `Archiver « ${doc.title} » ?`,
                  'Archiver',
                  (reason) => docs.service.archive(id, reason),
                  'Document archivé.',
                ),
              attrs: { 'data-action': 'archive' },
            })
          : null,
        can('documents.update') && doc.status === 'archived'
          ? button({
              label: 'Désarchiver',
              onClick: act(() => docs.service.unarchive(id), 'Document désarchivé.'),
              attrs: { 'data-action': 'unarchive' },
            })
          : null,
        can('documents.confidentiality')
          ? button({
              label: 'Confidentialité',
              icon: 'cadenas',
              onClick: () => confidentialityForm(doc),
              attrs: { 'data-action': 'confidentiality' },
            })
          : null,
        auth.can('documents.delete') && !deleted
          ? button({
              label: 'Supprimer',
              variant: 'danger',
              onClick: () =>
                reasonDialog(
                  'Supprimer le document',
                  `Supprimer « ${doc.title} » ? Suppression logique : l’historique est conservé.`,
                  'Supprimer',
                  (reason) => docs.service.remove(id, reason),
                  'Document supprimé.',
                  true,
                ),
              attrs: { 'data-action': 'delete' },
            })
          : null,
        auth.can('documents.delete') && deleted
          ? button({
              label: 'Restaurer le document',
              onClick: act(() => docs.service.restoreDeleted(id), 'Document restauré.'),
              attrs: { 'data-action': 'undelete' },
            })
          : null,
        locked && doc.lock.byId === directory.me.id
          ? button({
              label: 'Lever mon verrou',
              onClick: act(() => docs.service.unlock(id), 'Verrou levé.'),
              attrs: { 'data-action': 'unlock' },
            })
          : null,
        locked && doc.lock.byId !== directory.me.id && directory.me.role === 'admin'
          ? button({
              label: 'Forcer le déverrouillage',
              variant: 'danger',
              onClick: act(() => docs.service.unlock(id, { force: true }), 'Verrou levé.'),
              attrs: { 'data-action': 'force-unlock' },
            })
          : null,
      );

      function reasonDialog(title, message, confirmLabel, task, success, danger = false) {
        confirmDialog({
          title,
          message,
          confirmLabel,
          danger,
          reasonLabel: 'Motif (obligatoire)',
          onConfirm: async (reason) => {
            await task(reason);
            notify('success', success);
            await load();
          },
        });
      }
      function newVersionDialog() {
        confirmDialog({
          title: 'Nouvelle version',
          message: `Créer une nouvelle version de « ${doc.title} » (v${doc.version} → brouillon). La version actuelle est conservée.`,
          confirmLabel: 'Créer la version',
          reasonLabel: 'Motif de modification (obligatoire)',
          onConfirm: async (reason) => {
            await docs.versions.createVersion(id, { reason });
            notify('success', 'Nouvelle version créée.');
            await load();
          },
        });
      }
      function confidentialityForm(d) {
        governanceForm({
          title: 'Confidentialité',
          submitLabel: 'Enregistrer',
          intro:
            'Contrôle d’interface : le dossier OneDrive reste lisible par ses utilisateurs. Réservez le partage du dossier en conséquence.',
          fields: [
            selectField({
              label: 'Niveau',
              name: 'level',
              value: d.confidentiality,
              options: CONFIDENTIALITY_LEVELS.map((l) => ({ value: l.code, label: l.label })),
            }),
            field({ label: 'Motif (obligatoire)', name: 'reason', required: true, autocomplete: 'off' }),
          ],
          onSubmit: async (v) => {
            await docs.service.setConfidentiality(id, v.level, v.reason);
            notify('success', 'Confidentialité modifiée.');
            await load();
          },
        });
      }
      function requestReviewForm(d, dir) {
        governanceForm({
          title: 'Demander une revue',
          submitLabel: 'Envoyer la demande',
          fields: [
            peopleChecklist({ legend: 'Relecteurs', prefix: 'reviewer', people: dir.people, selected: d.reviewers }),
            textareaField({ label: 'Message aux relecteurs', name: 'message', rows: 2 }),
          ],
          onSubmit: async (v) => {
            await docs.reviews.requestReview(id, { reviewerIds: readChecklist(v, 'reviewer'), message: v.message });
            notify('success', 'Revue demandée.');
            await load();
          },
        });
      }
      function respondForm(d, dir) {
        const pending = d.reviews.filter((r) => r.version === d.version && r.status === 'pending');
        governanceForm({
          title: 'Répondre à la revue',
          submitLabel: 'Enregistrer ma réponse',
          fields: [
            selectField({
              label: 'Pour le relecteur',
              name: 'reviewerId',
              options: pending.map((r) => ({
                value: r.reviewerId,
                label: dir.people.find((p) => p.id === r.reviewerId)?.displayName ?? r.reviewerId,
              })),
            }),
            selectField({
              label: 'Réponse',
              name: 'decision',
              options: [
                { value: 'accepted', label: 'Acceptée' },
                { value: 'refused', label: 'Refusée' },
                { value: 'needs_changes', label: 'À compléter' },
              ],
            }),
            textareaField({ label: 'Commentaire (obligatoire sauf acceptation)', name: 'comment', rows: 3 }),
          ],
          onSubmit: async (v) => {
            await docs.reviews.respond(id, v);
            notify('success', 'Réponse enregistrée.');
            await load();
          },
        });
      }
      function validationForm() {
        governanceForm({
          title: 'Décision de validation',
          submitLabel: 'Enregistrer la décision',
          intro: 'Une approbation vaut signature : validateur, date, commentaire et empreinte du document.',
          fields: [
            selectField({
              label: 'Décision',
              name: 'decision',
              options: [
                { value: 'approved', label: 'Approuvé' },
                { value: 'rejected', label: 'Refusé' },
                { value: 'needs_changes', label: 'À compléter' },
              ],
            }),
            textareaField({ label: 'Commentaire (obligatoire sauf approbation)', name: 'comment', rows: 3 }),
          ],
          onSubmit: async (v) => {
            await docs.reviews.validate(id, v);
            notify('success', 'Décision enregistrée.');
            await load();
          },
        });
      }
      function publishForm(d, settings) {
        const waiver = d.status !== 'validated' && settings.allowPublishWithoutValidation;
        governanceForm({
          title: waiver ? 'Publier par dérogation' : 'Publier le document',
          submitLabel: 'Publier',
          intro: waiver
            ? 'Ce document n’est pas validé : la dérogation est journalisée avec son motif.'
            : 'La liste de diffusion sera notifiée.',
          fields: [
            waiver
              ? field({ label: 'Motif de dérogation (obligatoire)', name: 'waiverReason', required: true, autocomplete: 'off' })
              : textareaField({ label: 'Note de publication', name: 'note', rows: 2 }),
          ],
          onSubmit: async (v) => {
            await docs.reviews.publish(id, v);
            notify('success', 'Document publié.');
            await load();
          },
        });
      }

      const view = tabs({
        label: 'Sections du document',
        selected: selectedTab,
        items: [
          { id: 'details', label: 'Détails', content: details },
          {
            id: 'versions',
            label: 'Versions',
            content: documentVersionHistory({
              history,
              canWrite: can('documents.update'),
              onCompare: (a, b) => docs.versions.compare(id, a, b),
              onRestore: (version) => restoreDialog(version),
              onNewVersion:
                can('documents.update') && ['validated', 'published', 'obsolete'].includes(doc.status) ? newVersionDialog : undefined,
            }),
          },
          { id: 'revue', label: 'Revue et validation', content: reviewPanel },
          {
            id: 'liens',
            label: 'Documents liés',
            content: documentLinkPanel({
              links,
              candidates,
              canWrite: can('documents.update'),
              onLink: async (l) => act(() => docs.links.link(id, l), 'Lien ajouté.')(),
              onUnlink: async (l) => act(() => docs.links.unlink(id, l), 'Lien retiré.')(),
            }),
          },
          { id: 'commentaires', label: `Commentaires (${doc.comments.length})`, content: comments },
          { id: 'historique', label: 'Historique', content: historyTable },
        ],
      });
      view.addEventListener('click', (e) => {
        const tab = e.target.closest?.('[role="tab"]');
        if (tab) selectedTab = tab.id.split('-tab-')[1] ?? selectedTab;
      });
      function restoreDialog(version) {
        confirmDialog({
          title: 'Restaurer une version',
          message: `Restaurer les métadonnées de la version ${version} sous forme de nouvelle version ? Rien n’est écrasé.`,
          confirmLabel: 'Restaurer',
          reasonLabel: 'Motif (obligatoire)',
          onConfirm: async (reason) => {
            await docs.versions.restore(id, version, { reason });
            notify('success', 'Version restaurée.');
            await load();
          },
        });
      }

      replace(
        host,
        h(
          'div',
          { class: 'stack' },
          h(
            'div',
            { class: 'stack' },
            h('h1', {}, icon('documents'), ' ', doc.title),
            h(
              'p',
              { class: 'document-header' },
              statusBadge(doc),
              ' ',
              badge({ label: `v${doc.version}`, tone: 'info' }),
              ' ',
              confidentialityBadge(doc.confidentiality),
              doc.code ? ` · ${doc.code}` : '',
              ' · ',
              labelOf(DOC_STATUSES, doc.status) === labelOf(DOC_STATUSES, doc.displayStatus) ? '' : 'La date d’expiration est dépassée.',
            ),
          ),
          deleted
            ? alert({
                level: 'warning',
                message: `Ce document a été supprimé logiquement${doc.deletionReason ? ` : ${doc.deletionReason}` : ''}. Son historique est conservé.`,
              })
            : null,
          locked
            ? alert({ level: 'info', message: `En cours d’édition par ${doc.lock.byLabel} jusqu’à ${formatDateTime(doc.lock.expiresAt)}.` })
            : null,
          lifecycle,
          view,
        ),
      );
    }
    const off = onDataChanged?.((domain) => {
      if (!root.isConnected) return off();
      if (['documents', 'projects', 'resources'].includes(domain)) load();
    });
    load();
    return root;
  };
}
