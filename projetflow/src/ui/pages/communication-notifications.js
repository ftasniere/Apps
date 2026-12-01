/** Centre de notifications de communication : notifications, historique, règles de déclenchement et réglages (Administrateur). */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { NOTIFICATION_CHANNELS } from '../../modules/communication/communication-model.js';
import { DELIVERY_FREQUENCIES } from '../../modules/communication/notification-service.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { communicationNav, optionsOf } from '../components/communication-ui.js';
import { peopleChecklist, readChecklist } from '../components/document-ui.js';
import { field, governanceForm, selectField } from '../components/governance-fields.js';
import { notificationCenter } from '../components/notification-center.js';
import { tabs } from '../components/tabs.js';
import { table } from '../components/table.js';
import { dataError, loadingBlock } from './page-helpers.js';

const ROLE_OPTIONS = [
  { id: 'manager', displayName: 'Gestionnaires' },
  { id: 'admin', displayName: 'Administrateurs' },
  { id: 'user', displayName: 'Utilisateurs' },
];
const ROLE_LABELS = Object.fromEntries(ROLE_OPTIONS.map((r) => [r.id, r.displayName]));

export function createCommunicationNotificationsPage({ comm, prefs, auth, notifier, router, onDataChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });
    const canRun = auth.can('communication.update');
    const guard =
      (task, success) =>
      async (...args) => {
        try {
          await task(...args);
          if (success) notify('success', success);
          onDataChanged?.();
          await load();
        } catch (error) {
          notify('error', toUserMessage(error));
        }
      };

    async function load() {
      try {
        // Un Gestionnaire ou un Administrateur qui ouvre le centre déclenche l'évaluation (pas de tâche planifiée sans serveur).
        let fresh = null;
        if (canRun) fresh = await comm.notificationCenter.evaluate().catch(() => null);
        const [mine, all, configs, directory, readIds] = await Promise.all([
          comm.notificationCenter.list({}),
          canRun ? comm.notificationCenter.list({ scope: 'all' }) : [],
          comm.notificationCenter.configs(),
          comm.communications.directory(),
          prefs.readIds(),
        ]);
        const center = (items, caption, emptyText) =>
          notificationCenter({
            items,
            readIds,
            caption,
            emptyText,
            can: { dismiss: canRun, send: auth.can('communication.send') },
            onRead: guard((ids) => prefs.markRead(ids)),
            onDismiss: guard((id) => comm.notificationCenter.dismiss(id), 'Notification écartée.'),
            onSend: (n) => sendForm(n),
          });
        const items = [
          {
            id: 'mine',
            label: `Mes notifications (${mine.length})`,
            content: center(mine, 'Mes notifications', 'Aucune notification pour le moment.'),
          },
        ];
        if (canRun)
          items.push({
            id: 'all',
            label: `Historique (${all.length})`,
            content: center(all, 'Historique des notifications', 'Aucune notification enregistrée.'),
          });
        items.push({
          id: 'rules',
          label: 'Règles de déclenchement',
          content: table({
            caption: 'Règles de déclenchement',
            emptyText: 'Aucune règle.',
            columns: [
              { key: 'label', label: 'Déclencheur' },
              { key: 'enabled', label: 'État', render: (c) => (c.enabled ? 'Activée' : 'Désactivée') },
              {
                key: 'channels',
                label: 'Canaux',
                render: (c) => c.channels.map((x) => NOTIFICATION_CHANNELS.find((n) => n.code === x)?.label ?? x).join(', '),
              },
              {
                key: 'recipients',
                label: 'Destinataires',
                render: (c) =>
                  [
                    ...c.recipientRoles.map((r) => ROLE_LABELS[r]),
                    ...c.recipientIds.map((id) => directory.people.find((p) => p.id === id)?.displayName ?? '—'),
                  ].join(', '),
              },
              {
                key: 'frequency',
                label: 'Fréquence',
                render: (c) => DELIVERY_FREQUENCIES.find((f) => f.code === c.frequency)?.label ?? c.frequency,
              },
              {
                key: 'actions',
                label: 'Actions',
                render: (c) =>
                  auth.can('communication.notifications')
                    ? button({
                        label: 'Modifier',
                        variant: 'ghost',
                        onClick: () => ruleForm(c, directory),
                        attrs: { 'data-action': 'edit-rule', 'aria-label': `Modifier la règle : ${c.label}` },
                      })
                    : null,
              },
            ],
            rows: configs,
          }),
        });
        if (auth.can('communication.settings'))
          items.push({
            id: 'settings',
            label: 'Réglages',
            content: h(
              'div',
              { class: 'stack' },
              h(
                'p',
                {},
                `Seuil « fort » de la matrice : ${directory.settings.stakeholderThreshold} · Délai d’alerte de retard : ${directory.settings.lateAlertDays} jour(s).`,
              ),
              button({
                label: 'Modifier les réglages',
                onClick: () => settingsForm(directory.settings),
                attrs: { 'data-action': 'edit-settings' },
              }),
            ),
          });
        replace(
          host,
          fresh?.created ? alert({ level: 'info', message: `${fresh.created} nouvelle(s) notification(s) enregistrée(s).` }) : null,
          alert({
            level: 'info',
            message:
              'Seule la notification dans l’application est automatique. E-mail et Teams sont préparés puis envoyés par vous après confirmation ; le canal webhook n’est pas disponible.',
          }),
          tabs({ label: 'Sections des notifications', items }),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    function sendForm(n) {
      governanceForm({
        title: 'Préparer l’envoi',
        submitLabel: 'Confirmer et enregistrer l’envoi',
        intro: 'ProjetFlow n’envoie rien : confirmez pour enregistrer l’envoi et obtenir le lien de messagerie ou le texte à copier.',
        fields: [
          h('p', {}, n.message),
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name: 'confirm' }), ' Je confirme cet envoi'),
          ),
        ],
        onSubmit: async (v) => {
          const { delivery } = await comm.notificationCenter.confirmSend(n.id, { confirm: Boolean(v.confirm) });
          notify('success', 'Envoi enregistré (aucun envoi automatique).');
          await load();
          const panel = host.querySelector('[data-role="notification-center"]');
          panel?.prepend(
            delivery.mailto
              ? h('p', {}, h('a', { class: 'btn btn--primary', href: delivery.mailto }, 'Ouvrir dans la messagerie'))
              : h('pre', {}, delivery.text),
          );
        },
      });
    }
    function ruleForm(c, directory) {
      governanceForm({
        title: `Règle : ${c.label}`,
        submitLabel: 'Enregistrer',
        fields: [
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name: 'enabled', checked: c.enabled }), ' Règle activée'),
          ),
          peopleChecklist({
            legend: 'Canaux',
            prefix: 'channel',
            people: NOTIFICATION_CHANNELS.filter((n) => n.code !== 'webhook').map((n) => ({ id: n.code, displayName: n.label })),
            selected: c.channels,
          }),
          peopleChecklist({ legend: 'Rôles destinataires', prefix: 'role', people: ROLE_OPTIONS, selected: c.recipientRoles }),
          peopleChecklist({ legend: 'Personnes destinataires', prefix: 'person', people: directory.people, selected: c.recipientIds }),
          selectField({ label: 'Fréquence', name: 'frequency', options: optionsOf(DELIVERY_FREQUENCIES), value: c.frequency }),
        ],
        onSubmit: async (v) => {
          await comm.notificationCenter.saveConfig(c.trigger, {
            enabled: Boolean(v.enabled),
            channels: readChecklist(v, 'channel'),
            recipientRoles: readChecklist(v, 'role'),
            recipientIds: readChecklist(v, 'person'),
            frequency: v.frequency,
          });
          notify('success', 'Règle enregistrée.');
          await load();
        },
      });
    }
    function settingsForm(settings) {
      governanceForm({
        title: 'Réglages de la communication',
        submitLabel: 'Enregistrer',
        fields: [
          field({
            label: 'Seuil « fort » de la matrice (2 à 5)',
            name: 'threshold',
            type: 'number',
            value: String(settings.stakeholderThreshold),
          }),
          field({ label: 'Délai d’alerte de retard (jours)', name: 'late', type: 'number', value: String(settings.lateAlertDays) }),
          h(
            'div',
            { class: 'field' },
            h(
              'label',
              { class: 'checkbox' },
              h('input', { type: 'checkbox', name: 'selfReason', checked: settings.selfValidationReasonRequired }),
              ' Motif obligatoire quand un Administrateur valide sa propre communication',
            ),
          ),
        ],
        onSubmit: async (v) => {
          await comm.communications.saveSettings({
            stakeholderThreshold: Number(v.threshold),
            lateAlertDays: Number(v.late),
            selfValidationReasonRequired: Boolean(v.selfReason),
          });
          notify('success', 'Réglages enregistrés.');
          await load();
        },
      });
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Centre de notifications'), communicationNav('/communication/notifications'), host);
  };
}
