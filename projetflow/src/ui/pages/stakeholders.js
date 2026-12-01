/** Annuaire des parties prenantes et matrice influence × intérêt : saisie, engagement, interactions, suppression logique. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { CHANNELS, FREQUENCIES, SUPPORT_LEVELS, labelOf, QUADRANTS } from '../../modules/communication/communication-model.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { communicationNav, optionsOf, projectSelect, supportBadge } from '../components/communication-ui.js';
import { field, governanceForm, selectField, textareaField } from '../components/governance-fields.js';
import { modal } from '../components/modal.js';
import { stakeholderMatrix } from '../components/stakeholder-matrix.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, formatDate, loadingBlock } from './page-helpers.js';

const lines = (text) =>
  String(text ?? '')
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean);

function createBase({ comm, auth, notifier, router, onDataChanged }, { current, title, paint }) {
  return function render(ctx = { params: {} }) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });
    const state = { projectId: ctx.params?.projectId ?? null, directory: null, query: '' };

    const guard = (task) => async () => {
      try {
        await task();
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    };
    const reload = async () => {
      await load();
      onDataChanged?.();
    };
    async function load() {
      try {
        state.directory ??= await comm.communications.directory();
        const { projects } = state.directory;
        if (!projects.length) return replace(host, alert({ level: 'info', message: 'Aucun projet visible : créez d’abord un projet.' }));
        state.projectId = projects.some((p) => p.id === state.projectId) ? state.projectId : projects[0].id;
        await paint({ host, state, notify, guard, reload, comm, auth, router, repaint: load });
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, title), communicationNav(current), host);
  };
}

function stakeholderForm({ comm, state, notify, reload }, stakeholder = null) {
  governanceForm({
    title: stakeholder ? 'Modifier la partie prenante' : 'Nouvelle partie prenante',
    submitLabel: 'Enregistrer',
    intro: 'La référence de contact (adresse ou identifiant d’annuaire) est lisible par toute personne qui accède au dossier OneDrive.',
    fields: [
      field({ label: 'Nom', name: 'name', value: stakeholder?.name ?? '', required: true, autocomplete: 'off' }),
      field({ label: 'Rôle', name: 'role', value: stakeholder?.role ?? '', autocomplete: 'off' }),
      field({ label: 'Organisation', name: 'organization', value: stakeholder?.organization ?? '', autocomplete: 'off' }),
      selectField({
        label: 'Influence (1 à 5)',
        name: 'influence',
        options: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) })),
        value: stakeholder?.influence ?? 3,
      }),
      selectField({
        label: 'Intérêt (1 à 5)',
        name: 'interest',
        options: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) })),
        value: stakeholder?.interest ?? 3,
      }),
      selectField({
        label: 'Niveau de soutien',
        name: 'supportLevel',
        options: optionsOf(SUPPORT_LEVELS),
        value: stakeholder?.supportLevel ?? 'neutral',
      }),
      selectField({
        label: 'Canal préféré',
        name: 'preferredChannel',
        options: optionsOf(CHANNELS),
        value: stakeholder?.preferredChannel ?? 'email',
      }),
      selectField({
        label: 'Fréquence de communication',
        name: 'communicationFrequency',
        options: optionsOf(FREQUENCIES),
        value: stakeholder?.communicationFrequency ?? 'monthly',
      }),
      field({ label: 'Référence de contact', name: 'contactReference', value: stakeholder?.contactReference ?? '', autocomplete: 'off' }),
      textareaField({ label: 'Notes', name: 'notes', value: stakeholder?.notes ?? '', rows: 3 }),
      h(
        'div',
        { class: 'field' },
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: 'confidential', checked: Boolean(stakeholder?.confidential) }),
          ' Fiche confidentielle (masquée aux Utilisateurs)',
        ),
      ),
      h(
        'div',
        { class: 'field' },
        h(
          'label',
          { class: 'checkbox' },
          h('input', { type: 'checkbox', name: 'consentGiven', checked: Boolean(stakeholder?.consent?.given) }),
          ' Consentement obtenu pour la conservation de ces données',
        ),
      ),
      field({ label: 'Date du consentement', name: 'consentDate', type: 'date', value: stakeholder?.consent?.date ?? '' }),
      field({ label: 'Base du consentement', name: 'consentBasis', value: stakeholder?.consent?.basis ?? '', autocomplete: 'off' }),
    ],
    onSubmit: async (v) => {
      const input = {
        name: v.name,
        role: v.role,
        organization: v.organization,
        influence: Number(v.influence),
        interest: Number(v.interest),
        supportLevel: v.supportLevel,
        preferredChannel: v.preferredChannel,
        communicationFrequency: v.communicationFrequency,
        contactReference: v.contactReference,
        notes: v.notes,
        confidential: Boolean(v.confidential),
        consent:
          v.consentGiven || v.consentDate || v.consentBasis
            ? { given: Boolean(v.consentGiven), date: v.consentDate || null, basis: v.consentBasis }
            : null,
      };
      if (stakeholder) await comm.stakeholders.update(stakeholder.id, input);
      else await comm.stakeholders.create({ ...input, projectId: state.projectId });
      notify('success', 'Partie prenante enregistrée.');
      await reload();
    },
  });
}

function engagementForm({ comm, state, notify, reload }, s) {
  const people = state.directory.people;
  governanceForm({
    title: `Plan d’engagement : ${s.name}`,
    submitLabel: 'Enregistrer',
    intro: 'Une action par ligne, au format « titre | AAAA-MM-JJ » (échéance facultative).',
    fields: [
      textareaField({ label: 'Objectif d’engagement', name: 'objective', value: s.engagement?.objective ?? '', rows: 2 }),
      textareaField({
        label: 'Actions d’engagement',
        name: 'actions',
        rows: 5,
        value: (s.engagement?.actions ?? []).map((a) => `${a.title}${a.dueDate ? ` | ${a.dueDate}` : ''}`).join('\n'),
      }),
      selectField({
        label: 'Responsable des nouvelles actions',
        name: 'ownerId',
        empty: '—',
        options: people.map((p) => ({ value: p.id, label: p.displayName })),
        value: state.directory.me.resourceId ?? '',
      }),
    ],
    onSubmit: async (v) => {
      const previous = s.engagement?.actions ?? [];
      const actions = lines(v.actions).map((line, i) => {
        const [title, due] = line.split('|').map((x) => x.trim());
        const old = previous.find((a) => a.title === title);
        return {
          id: old?.id ?? `eng_${Date.now().toString(36)}${i}`,
          title,
          ownerId: old?.ownerId ?? (v.ownerId || null),
          dueDate: due || null,
          done: old?.done ?? false,
        };
      });
      await comm.stakeholders.update(s.id, { engagement: { objective: v.objective, actions } });
      notify('success', 'Plan d’engagement enregistré.');
      await reload();
    },
  });
}

function interactionForm({ comm, notify, reload }, s) {
  governanceForm({
    title: `Nouvelle interaction : ${s.name}`,
    submitLabel: 'Ajouter',
    fields: [
      field({ label: 'Date', name: 'date', type: 'date', value: new Date().toISOString().slice(0, 10), required: true }),
      field({ label: 'Nature (réunion, appel, e-mail…)', name: 'type', value: 'meeting', autocomplete: 'off' }),
      textareaField({ label: 'Résumé', name: 'summary', rows: 3 }),
    ],
    onSubmit: async (v) => {
      await comm.stakeholders.addInteraction(s.id, { date: v.date, type: v.type, summary: v.summary });
      notify('success', 'Interaction ajoutée.');
      await reload();
    },
  });
}

function detailDialog(deps, s) {
  const people = Object.fromEntries(deps.state.directory.people.map((p) => [p.id, p.displayName]));
  const dialog = modal({
    title: s.name,
    children: [
      h(
        'div',
        { class: 'stack' },
        h(
          'dl',
          { class: 'facts' },
          ...[
            ['Rôle', s.role || '—'],
            ['Organisation', s.organization || '—'],
            ['Influence / intérêt', `${s.influence} / ${s.interest}`],
            ['Soutien', labelOf(SUPPORT_LEVELS, s.supportLevel)],
            ['Canal préféré', labelOf(CHANNELS, s.preferredChannel)],
            ['Fréquence', labelOf(FREQUENCIES, s.communicationFrequency)],
            ['Contact', s.contactReference || '—'],
            [
              'Consentement',
              s.consent
                ? `${s.consent.given ? 'Oui' : 'Non'}${s.consent.date ? ` le ${formatDate(s.consent.date)}` : ''}${s.consent.basis ? ` (${s.consent.basis})` : ''}`
                : 'Non renseigné',
            ],
            ['Notes', s.notes || '—'],
          ].flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]),
        ),
        h('h3', {}, 'Plan d’engagement'),
        h('p', {}, s.engagement?.objective || 'Aucun objectif défini.'),
        h(
          'ul',
          {},
          ...(s.engagement?.actions ?? []).map((a) =>
            h(
              'li',
              {},
              `${a.title}${a.dueDate ? ` — avant le ${formatDate(a.dueDate)}` : ''}${a.ownerId ? ` — ${people[a.ownerId] ?? '—'}` : ''}`,
            ),
          ),
        ),
        h('h3', {}, 'Historique des interactions'),
        table({
          caption: 'Interactions',
          emptyText: 'Aucune interaction enregistrée.',
          columns: [
            { key: 'date', label: 'Date', render: (i) => formatDate(i.date) },
            { key: 'type', label: 'Nature' },
            { key: 'summary', label: 'Résumé' },
            { key: 'byId', label: 'Par', render: (i) => people[i.byId] ?? '—' },
          ],
          rows: [...(s.interactions ?? [])].reverse(),
        }),
      ),
    ],
  });
  dialog.open();
}

export function createStakeholdersPage(deps) {
  const { comm, auth } = deps;
  return createBase(deps, {
    current: '/communication/parties-prenantes',
    title: 'Parties prenantes',
    async paint(env) {
      const { host, state, repaint } = env;
      const canManage = auth.can('communication.stakeholders');
      const list = await comm.stakeholders.list(state.projectId, { text: state.query });
      const show = async (s) => detailDialog(env, await comm.stakeholders.get(s.id));
      const search = h('input', {
        class: 'input',
        type: 'search',
        'aria-label': 'Rechercher une partie prenante',
        value: state.query,
        placeholder: 'Rechercher…',
      });
      search.addEventListener('change', () => {
        state.query = search.value;
        repaint();
      });
      replace(
        host,
        projectSelect({
          projects: state.directory.projects,
          value: state.projectId,
          onChange: (id) => ((state.projectId = id), repaint()),
        }),
        h(
          'div',
          { class: 'toolbar' },
          search,
          canManage
            ? button({
                label: 'Nouvelle partie prenante',
                variant: 'primary',
                onClick: () => stakeholderForm(env),
                attrs: { 'data-action': 'new-stakeholder' },
              })
            : null,
        ),
        alert({
          level: 'info',
          message: 'Les coordonnées sont des références : toute personne qui accède au dossier OneDrive peut les lire.',
        }),
        table({
          caption: `Parties prenantes (${list.length})`,
          emptyText: 'Aucune partie prenante pour ce projet.',
          columns: [
            {
              key: 'name',
              label: 'Nom',
              render: (s) =>
                h('button', { type: 'button', class: 'btn btn--link', onClick: () => show(s), 'data-action': 'open-stakeholder' }, s.name),
            },
            { key: 'role', label: 'Rôle', render: (s) => [s.role, s.organization].filter(Boolean).join(' — ') || '—' },
            { key: 'influence', label: 'Influence / intérêt', render: (s) => `${s.influence} / ${s.interest}` },
            { key: 'quadrant', label: 'Quadrant', render: (s) => QUADRANTS.find((q) => q.code === s.quadrant)?.label },
            { key: 'support', label: 'Soutien', render: (s) => supportBadge(s.supportLevel) },
            {
              key: 'channel',
              label: 'Canal et fréquence',
              render: (s) => `${labelOf(CHANNELS, s.preferredChannel)} · ${labelOf(FREQUENCIES, s.communicationFrequency)}`,
            },
            {
              key: 'actions',
              label: 'Actions',
              render: (s) =>
                canManage
                  ? h(
                      'div',
                      { class: 'row-actions' },
                      button({
                        label: 'Modifier',
                        variant: 'ghost',
                        onClick: () => stakeholderForm(env, s),
                        attrs: { 'data-action': 'edit-stakeholder', 'aria-label': `Modifier ${s.name}` },
                      }),
                      button({
                        label: 'Engagement',
                        variant: 'ghost',
                        onClick: () => engagementForm(env, s),
                        attrs: { 'data-action': 'engagement', 'aria-label': `Plan d’engagement de ${s.name}` },
                      }),
                      button({
                        label: 'Interaction',
                        variant: 'ghost',
                        onClick: () => interactionForm(env, s),
                        attrs: { 'data-action': 'interaction', 'aria-label': `Ajouter une interaction avec ${s.name}` },
                      }),
                      button({
                        label: 'Supprimer',
                        variant: 'ghost',
                        attrs: { 'data-action': 'delete-stakeholder', 'aria-label': `Supprimer ${s.name}` },
                        onClick: () =>
                          confirmDialog({
                            title: 'Supprimer la partie prenante',
                            message: `Supprimer « ${s.name} » ? La fiche et son historique sont conservés (suppression logique).`,
                            confirmLabel: 'Supprimer',
                            danger: true,
                            reasonLabel: 'Motif (obligatoire)',
                            onConfirm: async (reason) => {
                              await comm.stakeholders.remove(s.id, reason);
                              env.notify('success', 'Partie prenante supprimée.');
                              await env.reload();
                            },
                          }),
                      }),
                    )
                  : null,
            },
          ],
          rows: list,
        }),
      );
    },
  });
}

export function createStakeholderMatrixPage(deps) {
  const { comm } = deps;
  return createBase(deps, {
    current: '/communication/matrice',
    title: 'Matrice des parties prenantes',
    async paint({ host, state, repaint }) {
      const matrix = await comm.stakeholders.matrix(state.projectId);
      const impacted = await comm.stakeholders.mostImpacted(state.projectId, 5);
      replace(
        host,
        projectSelect({
          projects: state.directory.projects,
          value: state.projectId,
          onChange: (id) => ((state.projectId = id), repaint()),
        }),
        h('p', { class: 'muted' }, `Seuil « fort » : ${matrix.threshold} (réglage de l’Administrateur).`),
        stakeholderMatrix({ matrix, onOpen: () => deps.router.navigate('/communication/parties-prenantes') }),
        h('h2', {}, 'Parties prenantes les plus impactées'),
        table({
          caption: 'Classement par impact (influence × intérêt)',
          emptyText: 'Aucune partie prenante.',
          columns: [
            { key: 'name', label: 'Nom' },
            { key: 'impact', label: 'Impact' },
            { key: 'support', label: 'Soutien', render: (s) => supportBadge(s.supportLevel) },
          ],
          rows: impacted,
        }),
      );
    },
  });
}
