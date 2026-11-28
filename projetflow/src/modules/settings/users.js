import { h } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { button } from '../../ui/components/button.js';
import { badge } from '../../ui/components/badge.js';
import { card } from '../../ui/components/card.js';
import { field } from '../../ui/components/field.js';
import { table } from '../../ui/components/table.js';
import { openTemporaryPasswordModal } from '../../ui/components/account-modals.js';
import { formModal } from '../../ui/components/login-modal.js';
import { ACCOUNT_ROLES, profileLabel } from '../../security/roles.js';

/**
 * Gestion des comptes et durée de session (réservée à l'Administrateur : `users.manage`,
 * `settings.global.update`). Chaque action est re-vérifiée par les services, pas par l'interface.
 */
export function createUsersView({ auth, accounts, session, notifier }) {
  const actor = () => ({ id: auth.state().user?.id ?? null, roleId: auth.state().profile });

  return function render() {
    const listHost = h('div', {}, 'Chargement…');
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Utilisateurs'), listHost);

    const run = async (task) => {
      try {
        await task();
      } catch (error) {
        notifier.notify({ level: 'error', message: toUserMessage(error) });
      }
    };

    const roleSelect = (account, self) => {
      const select = h(
        'select',
        {
          class: 'input',
          'aria-label': `Rôle de ${account.login}`,
          disabled: self,
          onChange: () =>
            run(async () => {
              await accounts.setRole(actor(), account.id, select.value);
              await refresh();
            }),
        },
        ...ACCOUNT_ROLES.map((r) => h('option', { value: r, selected: r === account.roleId }, profileLabel(r))),
      );
      return select;
    };

    async function refresh() {
      const me = auth.state().user?.id;
      const list = await accounts.listAccounts(actor());
      listHost.replaceChildren(
        table({
          caption: 'Comptes utilisateurs',
          emptyText: 'Aucun compte.',
          columns: [
            { key: 'login', label: 'Identifiant' },
            { key: 'displayName', label: 'Nom' },
            {
              key: 'roleId',
              label: 'Rôle',
              render: (a) => badge({ label: profileLabel(a.roleId), tone: a.roleId === 'admin' ? 'warning' : 'info' }),
            },
            {
              key: 'status',
              label: 'Statut',
              render: (a) =>
                badge({ label: a.status === 'active' ? 'Actif' : 'Désactivé', tone: a.status === 'active' ? 'success' : 'neutral' }),
            },
            {
              key: 'actions',
              label: 'Actions',
              render: (a) =>
                a.id === me
                  ? h('span', { class: 'field__hint' }, 'Vous')
                  : h(
                      'div',
                      { class: 'row-actions' },
                      roleSelect(a, false),
                      button({
                        label: 'Réinitialiser le mot de passe',
                        onClick: () =>
                          run(async () => {
                            const r = await accounts.resetPassword(actor(), a.id);
                            openTemporaryPasswordModal({ login: a.login, password: r.temporaryPassword });
                            await refresh();
                          }),
                        attrs: { 'aria-label': `Réinitialiser le mot de passe de ${a.login}` },
                      }),
                      button({
                        label: a.status === 'active' ? 'Désactiver' : 'Activer',
                        onClick: () =>
                          run(async () => {
                            await accounts.setStatus(actor(), a.id, a.status === 'active' ? 'disabled' : 'active');
                            await refresh();
                          }),
                        attrs: { 'aria-label': `${a.status === 'active' ? 'Désactiver' : 'Activer'} ${a.login}` },
                      }),
                    ),
            },
          ],
          rows: list,
        }),
      );
    }

    const openCreate = () =>
      formModal({
        title: 'Nouveau compte',
        submitLabel: 'Créer',
        passwordNames: [],
        fields: [
          field({ label: 'Identifiant', name: 'login', autocomplete: 'off', required: true }),
          field({ label: 'Nom affiché', name: 'displayName', autocomplete: 'off', required: true }),
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'field__label', for: 'new-role' }, 'Rôle'),
            h(
              'select',
              { class: 'input', id: 'new-role', name: 'roleId' },
              ...ACCOUNT_ROLES.map((r) => h('option', { value: r }, profileLabel(r))),
            ),
          ),
        ],
        onSubmit: async ({ login, displayName, roleId }) => {
          const { account, temporaryPassword } = await accounts.createAccount(actor(), { login, displayName, roleId });
          // La modale de création se ferme juste après ; on ouvre l'affichage du secret après coup.
          setTimeout(() => {
            openTemporaryPasswordModal({ login: account.login, password: temporaryPassword });
            refresh();
          }, 0);
        },
      });

    root.append(
      button({ label: 'Nouveau compte', variant: 'primary', icon: 'profil', onClick: openCreate, attrs: { 'data-action': 'new-account' } }),
    );

    if (auth.can('settings.global.update')) {
      const cfg = session.getConfig();
      const form = h(
        'form',
        {
          class: 'stack',
          'data-form': 'session-config',
          novalidate: true,
          onSubmit: (event) => {
            event.preventDefault();
            run(async () => {
              auth.assertCan('settings.global.update');
              await session.setConfig({
                idleTimeoutMs: Number(form.elements.idleMinutes.value) * 60_000,
                maxLifetimeMs: Number(form.elements.maxHours.value) * 3_600_000,
              });
              notifier.notify({ level: 'success', message: 'Durées de session enregistrées pour cet appareil.' });
            });
          },
        },
        field({
          label: 'Inactivité avant expiration (minutes)',
          name: 'idleMinutes',
          type: 'number',
          value: String(cfg.idleTimeoutMs / 60_000),
          hint: 'Entre 1 minute et 24 heures.',
        }),
        field({
          label: 'Durée maximale d’une session (heures)',
          name: 'maxHours',
          type: 'number',
          value: String(cfg.maxLifetimeMs / 3_600_000),
        }),
        button({ label: 'Enregistrer', type: 'submit' }),
      );
      root.append(card({ title: 'Expiration de session', children: [form] }));
    }

    listHost.ready = run(refresh);
    return root;
  };
}
