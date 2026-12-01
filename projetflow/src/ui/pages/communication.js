/** Écrans « communications » : tableau de bord, liste, fiche, formulaire et historique des diffusions. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { safeHref } from '../../core/safe-link.js';
import { parseBlocks } from '../../modules/documents/document-template-engine.js';
import {
  AUDIENCES,
  CHANNELS,
  COMM_STATUSES,
  COMM_TYPES,
  FREQUENCIES,
  LINK_TYPES,
  MEETING_TYPES,
  labelOf,
} from '../../modules/communication/communication-model.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { communicationTemplatePicker } from '../components/communication-template-picker.js';
import { commStatusBadge, communicationNav, optionsOf, projectSelect, toLocalInput, toStored } from '../components/communication-ui.js';
import { documentPreview } from '../components/document-preview.js';
import { peopleChecklist, readChecklist } from '../components/document-ui.js';
import { field, governanceForm, selectField, textareaField } from '../components/governance-fields.js';
import { kpiCard, kpiGrid } from '../components/kpi-card.js';
import { tabs } from '../components/tabs.js';
import { table } from '../components/table.js';
import { dataError, formatDate, formatDateTime, loadingBlock } from './page-helpers.js';

const lines = (text) =>
  String(text ?? '')
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean);
const commLink = (c) => h('a', { href: `#/communication/${c.id}` }, c.title);
const section = (title, ...content) => h('section', { class: 'stack' }, h('h2', {}, title), ...content);

/** Page asynchrone : charge, peint, affiche une erreur de données explicite (jamais un message technique). */
function asyncPage({ title, current, router }, load) {
  return function render(ctx = { params: {} }) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const run = async () => {
      try {
        await load({ host, ctx, rerun: run });
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    };
    run();
    return h('div', { class: 'stack' }, h('h1', {}, title), current ? communicationNav(current) : null, host);
  };
}

// --- Tableau de bord -----------------------------------------------------------------------------------------------------------------
export function createCommunicationDashboardPage({ comm, docs, router }) {
  return asyncPage({ title: 'Tableau de bord de la communication', current: '/communication', router }, async ({ host, rerun }) => {
    const directory = await comm.communications.directory();
    const projectId = host.dataset.projectId || null;
    const [indicators, coverage, list, meetings, overdue, decisions, impacted] = await Promise.all([
      comm.communications.indicators(projectId),
      comm.communications.coverage(projectId),
      comm.communications.list(
        {
          filters: { projectIds: projectId ? [projectId] : [], statuses: ['draft', 'in_review', 'validated', 'scheduled'] },
          sort: { key: 'scheduledAt', direction: 'asc' },
        },
        { page: 1, size: 8 },
      ),
      comm.meetings.upcoming(projectId, 5),
      comm.meetings.overdueActions(projectId),
      comm.communications.decisionsToCommunicate(projectId),
      comm.stakeholders.mostImpacted(projectId, 5),
    ]);
    const docItems = docs
      ? (
          await docs.service.list(
            { filters: { statuses: ['in_review', 'to_validate', 'validated'], ...(projectId ? { projectIds: [projectId] } : {}) } },
            { page: 1, size: 5 },
          )
        ).items
      : [];
    const projectName = (id) => directory.projects.find((p) => p.id === id)?.code ?? '';
    const filter = h(
      'div',
      { class: 'field' },
      h('label', { class: 'field__label', for: 'dash-project' }, 'Projet'),
      h(
        'select',
        {
          class: 'input',
          id: 'dash-project',
          onChange: (e) => {
            host.dataset.projectId = e.target.value;
            rerun();
          },
        },
        h('option', { value: '' }, 'Tous les projets'),
        ...directory.projects.map((p) => h('option', { value: p.id, selected: p.id === projectId }, `${p.code} — ${p.name}`)),
      ),
    );
    replace(
      host,
      filter,
      kpiGrid(
        [
          kpiCard({ id: 'planned', label: 'Communications prévues', value: indicators.planned }),
          kpiCard({ id: 'done', label: 'Réalisées', value: indicators.done, tone: 'success' }),
          kpiCard({ id: 'late', label: 'En retard', value: indicators.late, tone: indicators.late ? 'danger' : 'neutral' }),
          kpiCard({
            id: 'awaiting',
            label: 'En attente de validation',
            value: indicators.awaitingValidation,
            tone: indicators.awaitingValidation ? 'warning' : 'neutral',
          }),
          kpiCard({
            id: 'coverage',
            label: 'Couverture de la communication',
            value: coverage.rate === null ? '—' : `${coverage.rate} %`,
            hint: coverage.total
              ? `${coverage.covered} partie(s) prenante(s) sur ${coverage.total} informée(s) dans leur fréquence`
              : 'Aucune partie prenante',
          }),
        ],
        'Indicateurs de communication',
      ),
      section(
        'Communications à venir ou en cours',
        table({
          caption: 'Communications à venir ou en cours',
          emptyText: 'Aucune communication à venir.',
          columns: [
            { key: 'title', label: 'Objet', render: commLink },
            { key: 'project', label: 'Projet', render: (c) => projectName(c.projectId) },
            { key: 'scheduledAt', label: 'Date prévue', render: (c) => (c.scheduledAt ? formatDate(c.scheduledAt.slice(0, 10)) : '—') },
            { key: 'status', label: 'Statut', render: commStatusBadge },
          ],
          rows: list.items,
        }),
      ),
      section(
        'Réunions à venir',
        table({
          caption: 'Réunions à venir',
          emptyText: 'Aucune réunion planifiée.',
          columns: [
            { key: 'title', label: 'Réunion', render: (m) => h('a', { href: `#/communication/reunions/${m.id}` }, m.title) },
            { key: 'scheduledAt', label: 'Date', render: (m) => formatDateTime(m.scheduledAt) },
            { key: 'type', label: 'Type', render: (m) => labelOf(MEETING_TYPES, m.type) },
          ],
          rows: meetings,
        }),
      ),
      section(
        'Décisions à communiquer',
        table({
          caption: 'Décisions à communiquer',
          emptyText: 'Aucune décision en attente de communication.',
          columns: [
            { key: 'subject', label: 'Décision', render: (d) => d.subject },
            { key: 'project', label: 'Projet', render: (d) => projectName(d.projectId) },
            {
              key: 'new',
              label: 'Action',
              render: (d) => h('a', { href: `#/projets/${d.projectId}/communication/nouvelle` }, `Communiquer « ${d.subject} »`),
            },
          ],
          rows: decisions,
        }),
      ),
      section(
        'Documents à valider ou publier',
        table({
          caption: 'Documents à valider ou publier',
          emptyText: 'Aucun document en attente.',
          columns: [
            { key: 'title', label: 'Document', render: (d) => h('a', { href: `#/documents/${d.id}` }, d.title) },
            {
              key: 'status',
              label: 'Statut',
              render: (d) =>
                labelOf(
                  [
                    { code: 'in_review', label: 'En revue' },
                    { code: 'to_validate', label: 'À valider' },
                    { code: 'validated', label: 'Validé (à publier)' },
                  ],
                  d.status,
                ),
            },
          ],
          rows: docItems,
        }),
      ),
      section(
        'Actions de réunion en retard',
        table({
          caption: 'Actions de réunion en retard',
          emptyText: 'Aucune action en retard.',
          columns: [
            { key: 'title', label: 'Action' },
            {
              key: 'meetingTitle',
              label: 'Réunion',
              render: (a) => h('a', { href: `#/communication/reunions/${a.meetingId}` }, a.meetingTitle),
            },
            { key: 'dueDate', label: 'Échéance', render: (a) => formatDate(a.dueDate) },
          ],
          rows: overdue,
        }),
      ),
      section(
        'Parties prenantes les plus impactées',
        table({
          caption: 'Parties prenantes les plus impactées',
          emptyText: 'Aucune partie prenante.',
          columns: [
            { key: 'name', label: 'Nom' },
            { key: 'impact', label: 'Impact (influence × intérêt)' },
          ],
          rows: impacted,
        }),
      ),
    );
  });
}

// --- Liste ---------------------------------------------------------------------------------------------------------------------------
export function createCommunicationListPage({ comm, auth, router }) {
  return asyncPage({ title: 'Communications', current: '/communication/liste', router }, async ({ host, rerun }) => {
    const criteria = (host.criteria ??= { text: '', filters: {} });
    const [result, directory] = await Promise.all([
      comm.communications.list(criteria, { page: host.page ?? 1, size: 20 }),
      comm.communications.directory(),
    ]);
    const set = (patch) => {
      host.criteria = { ...criteria, ...patch };
      host.page = 1;
      rerun();
    };
    const filters = (key, label, options) =>
      selectField({ label, name: key, options, empty: 'Tous', value: criteria.filters[key]?.[0] ?? '' });
    const form = h(
      'form',
      {
        class: 'stack',
        role: 'search',
        'aria-label': 'Filtrer les communications',
        onSubmit: (e) => {
          e.preventDefault();
          const el = e.target.elements;
          const one = (name) => (el[name].value ? [el[name].value] : undefined);
          set({
            text: el.text.value,
            filters: {
              ...criteria.filters,
              statuses: one('statuses'),
              types: one('types'),
              channels: one('channels'),
              projectIds: one('projectIds'),
              late: el.late.checked || undefined,
            },
          });
        },
      },
      h(
        'div',
        { class: 'toolbar' },
        field({ label: 'Rechercher', name: 'text', value: criteria.text }),
        filters('statuses', 'Statut', optionsOf(COMM_STATUSES)),
        filters('types', 'Type', optionsOf(COMM_TYPES)),
        filters('channels', 'Canal', optionsOf(CHANNELS)),
        selectField({
          label: 'Projet',
          name: 'projectIds',
          options: directory.projects.map((p) => ({ value: p.id, label: p.code })),
          empty: 'Tous',
          value: criteria.filters.projectIds?.[0] ?? '',
        }),
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: 'late', checked: Boolean(criteria.filters.late) }),
          ' En retard seulement',
        ),
      ),
      h(
        'div',
        { class: 'toolbar' },
        button({ label: 'Appliquer les filtres', variant: 'primary', type: 'submit', attrs: { 'data-action': 'apply-filters' } }),
        button({ label: 'Réinitialiser', onClick: () => set({ text: '', filters: {} }), attrs: { 'data-action': 'reset-filters' } }),
      ),
    );
    replace(
      host,
      h(
        'div',
        { class: 'toolbar' },
        auth.can('communication.create')
          ? h(
              'a',
              { class: 'btn btn--primary', href: '#/communication/nouveau', 'data-action': 'new-communication' },
              'Nouvelle communication',
            )
          : null,
      ),
      form,
      h('p', { 'data-role': 'result-count', role: 'status' }, `${result.total} communication(s)`),
      table({
        caption: 'Liste des communications',
        emptyText: 'Aucune communication.',
        columns: [
          { key: 'title', label: 'Objet', render: commLink },
          { key: 'type', label: 'Type', render: (c) => labelOf(COMM_TYPES, c.type) },
          { key: 'audience', label: 'Audience', render: (c) => labelOf(AUDIENCES, c.audience) },
          { key: 'channel', label: 'Canal', render: (c) => labelOf(CHANNELS, c.channel) },
          { key: 'project', label: 'Projet', render: (c) => result.projects[c.projectId]?.code ?? '' },
          { key: 'scheduledAt', label: 'Date', render: (c) => (c.scheduledAt ? formatDate(c.scheduledAt.slice(0, 10)) : '—') },
          { key: 'status', label: 'Statut', render: commStatusBadge },
        ],
        rows: result.items,
      }),
      result.hasMore
        ? button({
            label: `Afficher la suite (${result.remaining})`,
            onClick: () => ((host.page = (host.page ?? 1) + 1), rerun()),
            attrs: { 'data-action': 'next-page' },
          })
        : null,
    );
  });
}

// --- Fiche ---------------------------------------------------------------------------------------------------------------------------
export function createCommunicationDetailPage({ comm, auth, notifier, router, onDataChanged }) {
  return asyncPage({ title: 'Communication', current: null, router }, async ({ host, ctx, rerun }) => {
    const id = ctx.params.id;
    const [c, directory, history] = await Promise.all([
      comm.communications.get(id),
      comm.communications.directory(),
      comm.communications.history(id),
    ]);
    const notify = (level, message) => notifier.notify({ level, message });
    const people = Object.fromEntries(directory.people.map((p) => [p.id, p.displayName]));
    const stakeholders = Object.fromEntries(directory.stakeholders.map((s) => [s.id, s.name]));
    const project = directory.projects.find((p) => p.id === c.projectId);
    const act = (task, success) => async () => {
      try {
        await task();
        notify('success', success);
        onDataChanged?.();
        await rerun();
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    };
    const can = (p) => auth.can(p);
    const editable = ['draft', 'in_review', 'validated', 'scheduled'].includes(c.status);
    const facts = h(
      'dl',
      { class: 'facts' },
      ...[
        ['Projet', project ? `${project.code} — ${project.name}` : '—'],
        ['Type', labelOf(COMM_TYPES, c.type)],
        ['Audience', labelOf(AUDIENCES, c.audience)],
        ['Canal', labelOf(CHANNELS, c.channel)],
        ['Date prévue', c.scheduledAt ? formatDateTime(c.scheduledAt) : '—'],
        ['Envoyée le', c.sentAt ? formatDateTime(c.sentAt) : '—'],
        ['Responsable', people[c.ownerId] ?? '—'],
        ['Validateur', people[c.approverId] ?? '—'],
        [
          'Récurrence',
          c.recurrence
            ? `${labelOf(FREQUENCIES, c.recurrence.frequency)}${c.recurrence.until ? ` jusqu’au ${formatDate(c.recurrence.until)}` : ''}`
            : '—',
        ],
        ['Destinataires', c.stakeholders.length ? c.stakeholders.map((s) => stakeholders[s] ?? '—').join(', ') : '—'],
      ].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
    );
    const attachments = h(
      'ul',
      {},
      ...(c.attachments ?? []).map((a) => {
        const href = safeHref(a.link);
        return h(
          'li',
          {},
          href
            ? h(
                'a',
                { href, target: '_blank', rel: 'noopener noreferrer' },
                a.name,
                h('span', { class: 'visually-hidden' }, ' (s’ouvre dans un nouvel onglet)'),
              )
            : `${a.name} (lien non autorisé)`,
        );
      }),
    );
    const buttons = [];
    if (editable && can('communication.update'))
      buttons.push(h('a', { class: 'btn btn--secondary', href: `#/communication/${id}/modifier`, 'data-action': 'edit' }, 'Modifier'));
    if (c.status === 'draft' && can('communication.update'))
      buttons.push(
        button({
          label: 'Soumettre à validation',
          variant: 'primary',
          onClick: act(() => comm.communications.submit(id), 'Communication soumise à validation.'),
          attrs: { 'data-action': 'submit' },
        }),
      );
    if (c.status === 'in_review' && can('communication.validate')) {
      buttons.push(
        button({ label: 'Valider', variant: 'primary', onClick: () => decisionForm('approved'), attrs: { 'data-action': 'approve' } }),
      );
      buttons.push(
        button({
          label: 'Refuser ou demander des compléments',
          onClick: () => decisionForm('rejected'),
          attrs: { 'data-action': 'reject' },
        }),
      );
    }
    if (c.status === 'validated' && can('communication.update'))
      buttons.push(button({ label: 'Programmer', onClick: () => scheduleForm(), attrs: { 'data-action': 'schedule' } }));
    if (c.status === 'scheduled' && can('communication.update'))
      buttons.push(
        button({
          label: 'Déprogrammer',
          onClick: act(() => comm.communications.unschedule(id), 'Communication déprogrammée.'),
          attrs: { 'data-action': 'unschedule' },
        }),
      );
    if (['validated', 'scheduled'].includes(c.status) && can('communication.send'))
      buttons.push(
        button({ label: 'Préparer la diffusion', variant: 'primary', onClick: () => sendDialog(), attrs: { 'data-action': 'send' } }),
      );
    if (c.status === 'sent' && can('communication.update'))
      buttons.push(
        button({
          label: 'Archiver',
          onClick: act(() => comm.communications.archive(id), 'Communication archivée.'),
          attrs: { 'data-action': 'archive' },
        }),
      );

    function decisionForm(decision) {
      governanceForm({
        title: decision === 'approved' ? 'Valider la communication' : 'Refuser ou demander des compléments',
        submitLabel: decision === 'approved' ? 'Valider' : 'Renvoyer en brouillon',
        intro:
          decision === 'approved'
            ? 'La validation porte sur le contenu actuel (empreinte enregistrée) : toute modification ultérieure l’annule.'
            : undefined,
        fields: [
          textareaField({
            label: decision === 'approved' ? 'Commentaire (obligatoire si vous êtes l’auteur)' : 'Commentaire (obligatoire)',
            name: 'comment',
            rows: 3,
          }),
        ],
        onSubmit: async (v) => {
          await comm.communications.validate(id, { decision, comment: v.comment });
          notify('success', decision === 'approved' ? 'Communication validée.' : 'Communication renvoyée en brouillon.');
          onDataChanged?.();
          await rerun();
        },
      });
    }
    function scheduleForm() {
      governanceForm({
        title: 'Programmer la diffusion',
        submitLabel: 'Programmer',
        fields: [
          field({
            label: 'Date et heure de diffusion',
            name: 'scheduledAt',
            type: 'datetime-local',
            value: toLocalInput(c.scheduledAt),
            required: true,
          }),
        ],
        onSubmit: async (v) => {
          await comm.communications.schedule(id, { scheduledAt: toStored(v.scheduledAt) });
          notify('success', 'Communication programmée.');
          await rerun();
        },
      });
    }
    function sendDialog() {
      governanceForm({
        title: 'Préparer la diffusion',
        submitLabel: 'Confirmer et enregistrer la diffusion',
        intro:
          'ProjetFlow n’envoie rien : la diffusion est préparée (lien de messagerie ou texte à copier) et enregistrée dans le journal après votre confirmation.',
        fields: [
          h('p', {}, h('strong', {}, `${labelOf(CHANNELS, c.channel)} — `), `${c.stakeholders.length} destinataire(s) enregistré(s).`),
          textareaField({ label: 'Note de diffusion (facultative)', name: 'note', rows: 2 }),
          h(
            'div',
            { class: 'field' },
            h(
              'label',
              { class: 'checkbox' },
              h('input', { type: 'checkbox', name: 'confirm' }),
              ' Je confirme que ce contenu validé peut être diffusé',
            ),
          ),
        ],
        onSubmit: async (v) => {
          const { delivery } = await comm.communications.send(id, { confirm: Boolean(v.confirm), note: v.note });
          notify('success', 'Diffusion enregistrée (aucun envoi automatique).');
          onDataChanged?.();
          await rerun();
          showDelivery(delivery);
        },
      });
    }
    function showDelivery(delivery) {
      const panel = host.querySelector('[data-role="delivery"]');
      if (!panel) return;
      replace(
        panel,
        h('h2', {}, 'Diffusion préparée'),
        delivery.mailto
          ? h(
              'p',
              {},
              h('a', { class: 'btn btn--primary', href: delivery.mailto, 'data-action': 'open-mail' }, 'Ouvrir dans la messagerie'),
            )
          : null,
        h('label', { class: 'field__label', for: 'delivery-text' }, 'Texte à copier'),
        h('textarea', { class: 'input', id: 'delivery-text', readonly: true, rows: 6 }, delivery.text),
      );
    }

    const content = c.content
      ? documentPreview(parseBlocks(c.content), { label: 'Contenu du message' })
      : h('p', { class: 'muted' }, 'Aucun contenu.');
    replace(
      host,
      h('h2', {}, c.title),
      h(
        'p',
        {},
        commStatusBadge(c),
        ' ',
        c.validation
          ? h(
              'span',
              { class: 'muted' },
              `Validation du ${formatDateTime(c.validation.at)} (empreinte ${c.validation.fingerprint.slice(0, 15)}…)`,
            )
          : null,
      ),
      c.diffusion
        ? alert({
            level: 'info',
            message: `Diffusion enregistrée le ${formatDateTime(c.diffusion.at)} (diffusion simulée : aucun envoi automatique).`,
          })
        : null,
      h('div', { class: 'toolbar' }, ...buttons),
      h('div', { 'data-role': 'delivery', class: 'stack', 'aria-live': 'polite' }),
      tabs({
        label: 'Sections de la communication',
        items: [
          {
            id: 'content',
            label: 'Message',
            content: h(
              'div',
              { class: 'stack' },
              content,
              c.attachments?.length ? h('div', {}, h('h3', {}, 'Pièces jointes'), attachments) : null,
            ),
          },
          { id: 'details', label: 'Détails', content: facts },
          {
            id: 'links',
            label: `Objets liés (${c.linkedEntities.length})`,
            content: h(
              'div',
              { class: 'stack' },
              table({
                caption: 'Objets liés',
                emptyText: 'Aucun objet lié.',
                columns: [
                  { key: 'type', label: 'Type', render: (l) => labelOf(LINK_TYPES, l.type) },
                  { key: 'id', label: 'Identifiant' },
                ],
                rows: c.linkedEntities,
              }),
              editable && can('communication.update')
                ? button({ label: 'Lier un objet', onClick: () => linkForm(), attrs: { 'data-action': 'link' } })
                : null,
            ),
          },
          {
            id: 'history',
            label: 'Historique',
            content: table({
              caption: 'Historique des modifications',
              emptyText: 'Aucun événement.',
              columns: [
                { key: 'at', label: 'Date', render: (a) => formatDateTime(a.at) },
                { key: 'action', label: 'Action' },
                { key: 'actorId', label: 'Par', render: (a) => a.actorId ?? '—' },
                { key: 'reason', label: 'Motif', render: (a) => a.reason ?? '—' },
              ],
              rows: [...history].reverse(),
            }),
          },
        ],
      }),
    );
    async function linkForm() {
      const options = (await comm.communications.candidates(c.projectId)).map((o) => ({
        value: `${o.type}:${o.id}`,
        label: `${labelOf(LINK_TYPES, o.type)} — ${o.label}`,
      }));
      governanceForm({
        title: 'Lier un objet',
        submitLabel: 'Lier',
        fields: [selectField({ label: 'Objet', name: 'target', options, empty: 'Choisir…', required: true })],
        onSubmit: async (v) => {
          const [type, ...rest] = String(v.target).split(':');
          await comm.communications.link(id, { type, id: rest.join(':') });
          notify('success', 'Objet lié.');
          await rerun();
        },
      });
    }
  });
}

// --- Formulaire de création et de modification ---------------------------------------------------------------------------------------
export function createCommunicationFormPage({ comm, auth, notifier, router, onDataChanged, mode }) {
  return function render(ctx = { params: {} }) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const editing = mode === 'edit';
    const id = ctx.params?.id;
    const notify = (level, message) => notifier.notify({ level, message });
    (async () => {
      try {
        const [directory, current] = await Promise.all([comm.communications.directory(), editing ? comm.communications.get(id) : null]);
        if (!directory.projects.length)
          return replace(host, alert({ level: 'info', message: 'Aucun projet visible : créez d’abord un projet.' }));
        const requested = directory.projects.find((p) => p.id === ctx.params?.id)?.id;
        const projectId = editing ? current.projectId : (requested ?? directory.projects[0].id);
        paint(directory, current, projectId);
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    })();

    function paint(directory, current, projectId) {
      const people = directory.people;
      const stakeholders = directory.stakeholders.filter((s) => s.projectId === projectId).map((s) => ({ id: s.id, displayName: s.name }));
      const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const v = (key, fallback = '') => current?.[key] ?? fallback;
      const picker = communicationTemplatePicker({
        comm,
        auth,
        getContext: () => ({ projectId, type: form.elements.type.value, communicationId: current?.id }),
        onApply: ({ subject, text }) => {
          form.elements.content.value = text;
          if (subject && !form.elements.title.value.trim()) form.elements.title.value = subject;
        },
      });
      const form = h(
        'form',
        {
          class: 'stack',
          novalidate: true,
          'aria-label': editing ? 'Modifier la communication' : 'Nouvelle communication',
          onSubmit: async (event) => {
            event.preventDefault();
            error.hidden = true;
            const el = form.elements;
            const values = Object.fromEntries(
              [...el].filter((e) => e.name).map((e) => [e.name, e.type === 'checkbox' ? e.checked : e.value]),
            );
            const input = {
              type: values.type,
              title: values.title,
              description: values.description,
              audience: values.audience,
              channel: values.channel,
              scheduledAt: toStored(values.scheduledAt),
              ownerId: values.ownerId || null,
              approverId: values.approverId || null,
              content: values.content,
              stakeholders: readChecklist(values, 'recipient'),
              recurrence: values.recurrence ? { frequency: values.recurrence, until: values.recurrenceUntil || null } : null,
              attachments: lines(values.attachments).map((line) => {
                const [name, link] = line.split('|').map((x) => x.trim());
                return { name, link: link ?? '' };
              }),
            };
            try {
              const saved = editing
                ? await comm.communications.update(id, input)
                : await comm.communications.create({ ...input, projectId: values.projectId });
              notify('success', 'Communication enregistrée.');
              onDataChanged?.();
              router.navigate(`/communication/${saved.id}`);
            } catch (e) {
              error.textContent = toUserMessage(e);
              error.hidden = false;
            }
          },
        },
        editing
          ? h('input', { type: 'hidden', name: 'projectId', value: projectId })
          : projectSelect({
              projects: directory.projects,
              value: projectId,
              name: 'projectId',
              onChange: (pid) => router.navigate(`/projets/${pid}/communication/nouvelle`),
            }),
        selectField({
          label: 'Type de communication',
          name: 'type',
          options: optionsOf(COMM_TYPES),
          value: v('type', 'info_note'),
          required: true,
        }),
        field({ label: 'Objet', name: 'title', value: v('title'), required: true, autocomplete: 'off' }),
        selectField({
          label: 'Audience',
          name: 'audience',
          options: optionsOf(AUDIENCES),
          value: v('audience', 'project_team'),
          required: true,
        }),
        selectField({ label: 'Canal', name: 'channel', options: optionsOf(CHANNELS), value: v('channel', 'email'), required: true }),
        field({ label: 'Date et heure prévues', name: 'scheduledAt', type: 'datetime-local', value: toLocalInput(v('scheduledAt', null)) }),
        selectField({
          label: 'Récurrence',
          name: 'recurrence',
          options: optionsOf(FREQUENCIES.filter((f) => f.code !== 'once')),
          empty: 'Aucune',
          value: current?.recurrence?.frequency ?? '',
        }),
        field({ label: 'Fin de la récurrence', name: 'recurrenceUntil', type: 'date', value: current?.recurrence?.until ?? '' }),
        selectField({
          label: 'Responsable',
          name: 'ownerId',
          options: people.map((p) => ({ value: p.id, label: p.displayName })),
          empty: '—',
          value: current?.ownerId ?? directory.me.resourceId ?? '',
        }),
        selectField({
          label: 'Validateur',
          name: 'approverId',
          options: people.map((p) => ({ value: p.id, label: p.displayName })),
          empty: '—',
          value: v('approverId', ''),
        }),
        textareaField({ label: 'Description interne', name: 'description', value: v('description'), rows: 2 }),
        picker,
        textareaField({
          label: 'Message',
          name: 'content',
          value: v('content'),
          rows: 10,
          hint: 'Texte brut (titres « # », listes « - ») : aucun HTML n’est interprété.',
        }),
        peopleChecklist({
          legend: 'Destinataires (parties prenantes)',
          prefix: 'recipient',
          people: stakeholders,
          selected: v('stakeholders', []),
        }),
        textareaField({
          label: 'Pièces jointes (une par ligne : nom | lien https)',
          name: 'attachments',
          value: (current?.attachments ?? []).map((a) => `${a.name} | ${a.link ?? ''}`).join('\n'),
          rows: 3,
          hint: 'Les fichiers restent dans OneDrive, SharePoint ou Teams : seule la référence est enregistrée.',
        }),
        error,
        h(
          'div',
          { class: 'toolbar' },
          button({
            label: editing ? 'Enregistrer' : 'Créer la communication',
            variant: 'primary',
            type: 'submit',
            attrs: { 'data-action': 'save-communication' },
          }),
          button({
            label: 'Annuler',
            variant: 'ghost',
            onClick: () => router.navigate(editing ? `/communication/${id}` : '/communication/liste'),
            attrs: { 'data-action': 'cancel' },
          }),
        ),
      );
      replace(
        host,
        editing && ['validated', 'scheduled', 'in_review'].includes(current.status)
          ? alert({ level: 'warning', message: 'Modifier le contenu annule la validation : la communication repassera en brouillon.' })
          : null,
        form,
      );
    }
    return h(
      'div',
      { class: 'stack' },
      h('h1', {}, editing ? 'Modifier la communication' : 'Nouvelle communication'),
      communicationNav('/communication/liste'),
      host,
    );
  };
}

// --- Historique des diffusions -------------------------------------------------------------------------------------------------------
export function createDeliveryHistoryPage({ comm, router }) {
  return asyncPage({ title: 'Historique des diffusions', current: '/communication/diffusions', router }, async ({ host }) => {
    const [sent, directory] = await Promise.all([
      comm.communications.list(
        { filters: { statuses: ['sent', 'archived'], includeArchived: true }, sort: { key: 'sentAt', direction: 'desc' } },
        { page: 1, size: 200 },
      ),
      comm.communications.directory(),
    ]);
    const people = Object.fromEntries(directory.people.map((p) => [p.id, p.displayName]));
    replace(
      host,
      alert({
        level: 'info',
        message:
          'ProjetFlow n’envoie rien : une diffusion enregistrée atteste d’une diffusion préparée et confirmée par la personne indiquée.',
      }),
      table({
        caption: 'Diffusions enregistrées',
        emptyText: 'Aucune diffusion enregistrée.',
        columns: [
          { key: 'title', label: 'Communication', render: commLink },
          { key: 'sentAt', label: 'Enregistrée le', render: (c) => formatDateTime(c.sentAt) },
          {
            key: 'mode',
            label: 'Mode',
            render: (c) =>
              ({ mailto: 'Lien de messagerie', copy: 'Texte à copier', manual: 'Diffusion manuelle' })[c.diffusion?.mode] ?? '—',
          },
          { key: 'channel', label: 'Canal', render: (c) => labelOf(CHANNELS, c.channel) },
          { key: 'recipients', label: 'Destinataires', render: (c) => String(c.diffusion?.recipients?.length ?? 0) },
          { key: 'by', label: 'Par', render: (c) => people[c.diffusion?.byId] ?? c.diffusion?.byId ?? '—' },
          { key: 'status', label: 'Statut', render: commStatusBadge },
        ],
        rows: sent.items,
      }),
    );
  });
}
