/** Fiche méthode : contenu structuré, modèles, revue et validation, versions, utilisation, commentaires ; actions selon le statut et les droits. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { field, governanceForm, optional, selectField, textareaField } from '../components/governance-fields.js';
import { bullets, externalLink, labelIn, labelsIn, methodsNav, renderBlocks, statusBadge } from '../components/methodology-ui.js';
import { methodologyReviewPanel } from '../components/methodology-review-panel.js';
import { methodologyVersionHistory } from '../components/methodology-version-history.js';
import { peopleChecklist, readChecklist } from '../components/document-ui.js';
import { tabs } from '../components/tabs.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, formatDate, formatDateTime, loadingBlock } from './page-helpers.js';
import { OBJECT_KINDS } from '../../modules/methodology/methodology-model.js';

export function createMethodologyDetailPage({ methods, prefs, auth, notifier, router, onDataChanged }) {
  return function render(ctx = { params: {} }) {
    const id = ctx.params.id;
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });

    async function load(selectedTab) {
      try {
        const [card, dir, templates] = await Promise.all([
          methods.cards.get(id),
          methods.cards.directory(),
          methods.templates.list().catch(() => []),
        ]);
        await prefs.noteViewed(id).catch(() => {});
        view(card, dir, templates, selectedTab);
      } catch (error) {
        replace(host, dataError(error));
      }
    }
    const run = (task, success) => async () => {
      try {
        await task();
        if (success) notify('success', success);
        await load();
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    };
    const reasonDialog = (title, message, confirmLabel, task, success, danger = false) =>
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

    function view(card, dir, templates, selectedTab) {
      const lists = dir.taxonomy.lists;
      const nameOf = (pid) => dir.people.find((p) => p.id === pid)?.displayName ?? '—';
      const can = (p) => auth.can(p);
      const mineLock = card.lock && card.lock.byId === dir.me.id;
      const locked = card.lock && card.lock.expiresAt > new Date().toISOString() && !mineLock;
      const draft = card.status === 'draft';
      const buttons = [];
      const add = (label, action, onClick, variant = 'secondary') =>
        buttons.push(button({ label, variant, onClick, attrs: { 'data-action': action } }));
      if (can('methodology.update') && draft && !locked)
        buttons.push(h('a', { class: 'btn btn--secondary', href: `#/methodes/${id}/modifier`, 'data-action': 'edit-card' }, 'Modifier'));
      if (can('methodology.update') && draft && !card.lock)
        add(
          'Verrouiller',
          'lock',
          run(() => methods.cards.lock(id), 'Fiche verrouillée.'),
        );
      if (can('methodology.update') && mineLock)
        add(
          'Déverrouiller',
          'unlock',
          run(() => methods.cards.unlock(id), 'Fiche déverrouillée.'),
        );
      if (can('methodology.review') && draft) add('Demander une revue', 'request-review', () => openReviewRequest(card, dir), 'primary');
      if (can('methodology.publish') && card.status === 'validated') add('Publier', 'publish', () => reasonlessPublish(card), 'primary');
      if (can('methodology.update') && ['validated', 'published', 'obsolete'].includes(card.status))
        add('Nouvelle version', 'new-version', () =>
          reasonDialog(
            'Nouvelle version',
            'La fiche redeviendra un brouillon : la version actuelle est conservée.',
            'Créer la version',
            (r) => methods.versions.createVersion(id, { reason: r }),
            'Nouvelle version créée.',
          ),
        );
      if (can('methodology.publish') && card.status === 'published')
        add('Dépublier', 'unpublish', () =>
          reasonDialog(
            'Dépublier la fiche',
            'La fiche redevient un brouillon (nouvelle version) et disparaît de la bibliothèque des utilisateurs.',
            'Dépublier',
            (r) => methods.reviews.unpublish(id, { reason: r }),
            'Fiche dépubliée.',
            true,
          ),
        );
      if (can('methodology.publish') && card.status === 'published')
        add('Rendre obsolète', 'obsolete', () =>
          reasonDialog(
            'Rendre la fiche obsolète',
            'Elle reste consultable, signalée comme obsolète.',
            'Rendre obsolète',
            (r) => methods.cards.markObsolete(id, { reason: r }),
            'Fiche obsolète.',
          ),
        );
      if (can('methodology.create'))
        add('Dupliquer', 'duplicate', async () => {
          try {
            const c = await methods.cards.duplicate(id);
            notify('success', 'Fiche dupliquée en brouillon.');
            router.navigate(`/methodes/${c.id}`);
          } catch (error) {
            notify('error', toUserMessage(error));
          }
        });
      if (can('methodology.update') && ['obsolete', 'draft'].includes(card.status))
        add('Archiver', 'archive', () =>
          reasonDialog(
            'Archiver la fiche',
            'Elle sort de la bibliothèque courante (récupérable).',
            'Archiver',
            (r) => methods.cards.archive(id, r),
            'Fiche archivée.',
          ),
        );
      if (can('methodology.update') && card.status === 'archived')
        add(
          'Désarchiver',
          'unarchive',
          run(() => methods.cards.unarchive(id), 'Fiche désarchivée.'),
        );
      if (can('methodology.delete') && card.status !== 'deleted')
        add('Supprimer', 'delete', () =>
          reasonDialog(
            'Supprimer la fiche',
            'Suppression logique : la fiche reste récupérable par un Administrateur.',
            'Supprimer',
            (r) => methods.cards.remove(id, r),
            'Fiche supprimée.',
            true,
          ),
        );
      if (can('methodology.delete') && card.status === 'deleted')
        add(
          'Restaurer',
          'restore-deleted',
          run(() => methods.cards.restoreDeleted(id), 'Fiche restaurée.'),
        );
      buttons.push(
        button({
          label: 'Ajouter aux favoris',
          variant: 'ghost',
          onClick: async () => {
            const on = await prefs.toggleFavorite(id);
            notify('info', on ? 'Ajoutée aux favoris.' : 'Retirée des favoris.');
          },
          attrs: { 'data-action': 'favorite' },
        }),
      );

      function reasonlessPublish(c) {
        confirmDialog({
          title: 'Publier la fiche',
          message: `La version ${c.version} deviendra visible de tous les profils.`,
          confirmLabel: 'Publier',
          onConfirm: async () => {
            await methods.reviews.publish(id);
            notify('success', 'Fiche publiée.');
            await load();
          },
        });
      }
      function openReviewRequest(c, d) {
        governanceForm({
          title: 'Demander une revue',
          submitLabel: 'Envoyer en revue',
          intro: `Désignez au moins ${d.settings.minReviewers} relecteur(s) et un validateur.`,
          fields: [
            peopleChecklist({ legend: 'Relecteurs', prefix: 'rev', people: d.people }),
            selectField({
              label: 'Validateur',
              name: 'validatorId',
              options: d.people.map((p) => ({ value: p.id, label: p.displayName })),
              empty: 'Choisir…',
              required: true,
            }),
            textareaField({ label: 'Message aux relecteurs', name: 'message' }),
          ],
          onSubmit: async (v) => {
            await methods.reviews.requestReview(c.id, {
              reviewerIds: readChecklist(v, 'rev'),
              validatorId: optional(v.validatorId),
              message: v.message,
            });
            notify('success', 'Revue demandée.');
            await load();
          },
        });
      }

      const createFlow = (kind) => {
        const project = selectField({
          label: 'Projet',
          name: 'projectId',
          options: dir.projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
          empty: 'Choisir…',
          required: true,
        });
        const extra =
          kind === 'task'
            ? [
                selectField({
                  label: 'Étape (facultatif)',
                  name: 'stepId',
                  options: card.steps.map((s) => ({ value: s.id, label: s.title })),
                  empty: 'Toute la fiche',
                }),
              ]
            : kind === 'risk'
              ? [
                  field({ label: 'Probabilité (1 à 5)', name: 'probability', type: 'number', value: '3', required: true }),
                  field({ label: 'Impact (1 à 5)', name: 'impact', type: 'number', value: '3', required: true }),
                ]
              : kind === 'decision'
                ? [textareaField({ label: 'Options (une par ligne)', name: 'options' })]
                : [
                    selectField({
                      label: 'Modèle',
                      name: 'templateId',
                      options: templates
                        .filter((t) => t.kind === 'document' && (!card.linkedTemplates.length || card.linkedTemplates.includes(t.id)))
                        .map((t) => ({ value: t.id, label: t.name })),
                      empty: 'Choisir…',
                      required: true,
                    }),
                    selectField({
                      label: 'Format',
                      name: 'format',
                      options: [
                        { value: 'markdown', label: 'Markdown' },
                        { value: 'html', label: 'HTML' },
                      ],
                      value: 'markdown',
                    }),
                  ];
        const titles = {
          task: 'Créer une tâche depuis une méthode',
          risk: 'Créer un risque depuis une méthode',
          decision: 'Créer une décision depuis une méthode',
          document: 'Créer un document depuis un modèle',
        };
        governanceForm({
          title: titles[kind],
          submitLabel: 'Créer',
          fields: [project, ...extra],
          onSubmit: async (v) => {
            if (!v.projectId) throw new Error('Choisissez un projet.');
            if (kind === 'task') await methods.actions.createTask(id, v.projectId, { stepId: optional(v.stepId) });
            else if (kind === 'risk')
              await methods.actions.createRisk(id, v.projectId, { probability: Number(v.probability), impact: Number(v.impact) });
            else if (kind === 'decision')
              await methods.actions.createDecision(id, v.projectId, {
                options: String(v.options ?? '')
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean),
              });
            else await methods.templates.createDocument(v.templateId, { projectId: v.projectId, cardId: id, format: v.format });
            notify('success', `${OBJECT_KINDS.find((o) => o.code === kind).label} créé(e) depuis la fiche.`);
            onDataChanged?.();
            await load('usage');
          },
        });
      };

      const attachedTemplates = templates.filter((t) => card.linkedTemplates.includes(t.id));
      const content = h(
        'div',
        { class: 'stack' },
        h('p', {}, card.shortDescription),
        renderBlocks(card.longDescription),
        h('h2', {}, 'Objectifs'),
        bullets(card.objectives),
        h('h2', {}, 'Quand l’utiliser'),
        bullets(card.whenToUse),
        h('h2', {}, 'Étapes'),
        card.steps.length
          ? h(
              'ol',
              { class: 'list' },
              ...card.steps.map((s) =>
                h('li', { 'data-step-id': s.id }, h('strong', {}, s.title), s.description ? h('p', {}, s.description) : null),
              ),
            )
          : h('p', { class: 'muted' }, 'Aucune étape.'),
        h('h2', {}, 'Entrées'),
        bullets(card.inputs),
        h('h2', {}, 'Sorties'),
        bullets(card.outputs),
        h('h2', {}, 'Rôles et responsabilités'),
        card.roles.length
          ? bullets(card.roles.map((r) => `${r.role}${r.responsibility ? ` : ${r.responsibility}` : ''}`))
          : h('p', { class: 'muted' }, 'Non renseigné.'),
        h('h2', {}, 'Règles'),
        bullets(card.rules),
        h('h2', {}, 'Pièges à éviter'),
        bullets(card.pitfalls),
        h('h2', {}, 'Critères de succès'),
        bullets(card.successCriteria),
        h('h2', {}, 'Références'),
        card.references.length
          ? h(
              'ul',
              { class: 'list' },
              ...card.references.map((r) =>
                h('li', {}, `${labelIn(lists.standards, r.standard)} — ${r.reference} `, r.url ? externalLink(r.url, 'Lien') : null),
              ),
            )
          : h('p', { class: 'muted' }, 'Aucune référence.'),
        h('h2', {}, 'Liens utiles'),
        card.linkedDocuments.length
          ? h('ul', { class: 'list' }, ...card.linkedDocuments.map((l) => h('li', {}, externalLink(l.url, l.title))))
          : h('p', { class: 'muted' }, 'Aucun lien.'),
      );
      const info = h(
        'dl',
        { class: 'meta' },
        ...[
          ['Code', card.code],
          ['Version', card.version],
          ['Phase', labelIn(lists.phases, card.phase)],
          ['Phases liées', labelsIn(lists.phases, card.relatedPhases)],
          ['Catégorie', labelIn(lists.categories, card.category)],
          ['Type', labelIn(lists.types, card.type)],
          ['Maturité', labelIn(lists.maturityLevels, card.maturityLevel)],
          ['Rôles cibles', labelsIn(lists.roles, card.targetRoles)],
          ['Normes', labelsIn(lists.standards, card.standards)],
          ['Outils', labelsIn(lists.tools, card.tools)],
          ['Livrables', labelsIn(lists.deliverables, card.deliverables)],
          ['Mots-clés', card.keywords.join(', ') || '—'],
          ['Étiquettes', card.tags.join(', ') || '—'],
          ['Auteur', nameOf(card.authorId)],
          ['Validateur', nameOf(card.validatorId)],
          ['Publiée le', formatDate(card.publishedAt)],
          ['Mise à jour', formatDateTime(card.updatedAt)],
          ['Prochaine revue', formatDate(card.reviewDueAt)],
        ].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v ?? '—'))]),
      );
      const templatesPanel = h(
        'div',
        { class: 'stack' },
        attachedTemplates.length
          ? table({
              caption: 'Modèles associés',
              columns: [
                { key: 'name', label: 'Modèle' },
                { key: 'kind', label: 'Type', render: (t) => labelIn(methods.templates.kinds, t.kind) },
                { key: 'url', label: 'Lien', render: (t) => (t.kind === 'link' ? externalLink(t.url, t.name) : '—') },
              ],
              rows: attachedTemplates,
            })
          : h('p', { class: 'muted' }, 'Aucun modèle associé.'),
        can('methodology.use') && attachedTemplates.some((t) => t.kind === 'document')
          ? button({
              label: 'Créer un document depuis un modèle',
              onClick: () => createFlow('document'),
              attrs: { 'data-action': 'create-document' },
            })
          : null,
      );
      const usage = h(
        'div',
        { class: 'stack' },
        can('methodology.use') && card.status !== 'deleted'
          ? h(
              'div',
              { class: 'toolbar' },
              button({
                label: 'Créer une tâche depuis une méthode',
                onClick: () => createFlow('task'),
                attrs: { 'data-action': 'create-task' },
              }),
              button({ label: 'Créer un risque', onClick: () => createFlow('risk'), attrs: { 'data-action': 'create-risk' } }),
              button({ label: 'Créer une décision', onClick: () => createFlow('decision'), attrs: { 'data-action': 'create-decision' } }),
            )
          : null,
        h(
          'p',
          {},
          `Tâches : ${card.usageStats.tasks} · Risques : ${card.usageStats.risks} · Décisions : ${card.usageStats.decisions} · Documents : ${card.usageStats.documents} · Duplications : ${card.usageStats.duplications}`,
        ),
        card.linkedObjects.length
          ? table({
              caption: 'Objets créés depuis cette fiche',
              columns: [
                { key: 'kind', label: 'Type', render: (o) => labelIn(OBJECT_KINDS, o.kind) },
                { key: 'label', label: 'Libellé' },
                { key: 'projectId', label: 'Projet', render: (o) => dir.projects.find((p) => p.id === o.projectId)?.code ?? '—' },
                { key: 'at', label: 'Date', render: (o) => formatDate(o.at) },
              ],
              rows: card.linkedObjects,
            })
          : h('p', { class: 'muted' }, 'Aucun objet créé depuis cette fiche.'),
      );
      const text = h('textarea', { class: 'input', rows: 3, 'aria-label': 'Nouveau commentaire', maxlength: 2000 });
      const comments = h(
        'div',
        { class: 'stack' },
        card.comments.length
          ? h(
              'ul',
              { class: 'list' },
              ...card.comments.map((c) =>
                h('li', {}, h('strong', {}, `${c.authorLabel ?? nameOf(c.authorId)} — ${formatDateTime(c.at)} : `), c.text),
              ),
            )
          : h('p', { class: 'muted' }, 'Aucun commentaire.'),
        can('methodology.update') && card.status !== 'deleted'
          ? h(
              'div',
              { class: 'stack' },
              text,
              button({
                label: 'Commenter',
                onClick: async () => {
                  try {
                    await methods.cards.addComment(id, { text: text.value });
                    notify('success', 'Commentaire ajouté.');
                    await load('comments');
                  } catch (error) {
                    notify('error', toUserMessage(error));
                  }
                },
                attrs: { 'data-action': 'add-comment' },
              }),
            )
          : null,
      );
      const items = [
        { id: 'content', label: 'Contenu', content: content },
        { id: 'info', label: 'Informations', content: info },
        { id: 'templates', label: 'Modèles', content: templatesPanel },
        ...(can('methodology.review')
          ? [
              {
                id: 'review',
                label: 'Revue et validation',
                content: methodologyReviewPanel({ card, dir, methods, auth, notify, reload: load }),
              },
            ]
          : []),
        ...(can('methodology.review')
          ? [{ id: 'versions', label: 'Versions', content: methodologyVersionHistory({ card, methods, auth, notify, reload: load }) }]
          : []),
        { id: 'usage', label: 'Utilisation', content: usage },
        { id: 'comments', label: 'Commentaires', content: comments },
      ];
      replace(
        host,
        methodsNav('/methodes', auth),
        h('p', {}, h('a', { href: '#/methodes' }, '← Bibliothèque')),
        h('h1', {}, card.title, ' ', statusBadge(card)),
        card.status === 'obsolete'
          ? alert({ level: 'warning', message: 'Cette fiche est obsolète : consultez une version plus récente si elle existe.' })
          : null,
        card.status === 'deleted' ? alert({ level: 'error', message: 'Cette fiche est supprimée (suppression logique).' }) : null,
        locked ? alert({ level: 'info', message: `Cette fiche est en cours d’édition par ${card.lock.byLabel}.` }) : null,
        card.reviewDue ? alert({ level: 'warning', message: 'La date de revue de cette fiche est dépassée : relisez-la.' }) : null,
        h(
          'div',
          { class: 'toolbar', role: 'group', 'aria-label': 'Actions sur la fiche' },
          ...buttons,
          badge({ label: `v${card.version}` }),
        ),
        tabs({ label: 'Sections de la fiche', items, selected: selectedTab ?? 'content' }),
      );
    }
    load();
    return host;
  };
}
