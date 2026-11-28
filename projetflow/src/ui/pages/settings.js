import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { field } from '../components/field.js';
import { previewDialog, readForm, settingsForm } from '../components/settings-form.js';
import { selectField } from '../components/governance-fields.js';
import { tabs } from '../components/tabs.js';
import { table } from '../components/table.js';
import { DATE_FORMATS, MODULES, WEEKDAY_LABELS, MAX_LOGO_BYTES } from '../../modules/settings/config.js';
import { EVENTS } from '../../modules/settings/notifications-service.js';
import { RESETTABLE, RESET_CONFIRMATION } from '../../modules/settings/settings-service.js';
import { dataError, formatDateTime, loadingBlock } from './page-helpers.js';

const SECTION_LABEL = {
  orgSettings: 'Paramètres généraux',
  modules: 'Modules',
  thresholds: 'Seuils d’alerte',
  valueLists: 'Listes de valeurs',
  lifecycles: 'Cycles de vie',
  notificationRules: 'Notifications',
  projectTemplates: 'Modèles de projet',
  customFields: 'Champs personnalisés (archivés, jamais supprimés)',
};
const check = (label, name, checked, extra = {}) =>
  h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name, checked: Boolean(checked), ...extra }), ` ${label}`);
const num = (label, name, value) => field({ label, name, type: 'number', value: String(value) });

/** Paramétrage de l'application (Administrateur) : général, modules, seuils, versions, import/export, réinitialisation, notifications. */
export function createSettingsPage({ settings, notifications, notifier, router, download, onConfigChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Paramétrage'), host);
    const notify = (level, message) => notifier.notify({ level, message });
    let selected = 'general';

    async function refresh() {
      try {
        const [org, orgIssues, modules, thresholds, versions, rules] = await Promise.all([
          settings.getOrg(),
          settings.getOrgIssues(),
          settings.getModules(),
          settings.getThresholds(),
          settings.listVersions(),
          notifications.listRules(),
        ]);
        const applied = async () => {
          await onConfigChanged?.();
          await refresh();
        };
        const ctx = { notify, onApplied: applied };

        // ---- Général ----
        let newLogo;
        const logoPreview = h(
          'div',
          { class: 'logo-preview' },
          org.logo ? h('img', { src: org.logo, alt: 'Logo actuel', height: 48 }) : h('span', {}, 'Aucun logo'),
        );
        const logoInput = h('input', {
          type: 'file',
          class: 'input',
          accept: 'image/png,image/jpeg,image/svg+xml',
          'aria-label': 'Logo (PNG, JPEG ou SVG, 256 Ko maximum)',
          onChange: async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > MAX_LOGO_BYTES) {
              e.target.value = '';
              return notify('error', 'Le logo ne doit pas dépasser 256 Ko.');
            }
            newLogo = await new Promise((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.readAsDataURL(file);
            });
            replace(logoPreview, h('img', { src: newLogo, alt: 'Nouveau logo', height: 48 }));
          },
        });
        const general = settingsForm({
          label: 'Paramètres généraux',
          success: 'Paramètres généraux enregistrés.',
          fields: [
            field({ label: 'Nom de l’organisation', name: 'name', value: org.name, required: true, autocomplete: 'organization' }),
            h(
              'div',
              { class: 'field' },
              h('span', { class: 'field__label' }, 'Logo'),
              logoPreview,
              logoInput,
              check('Retirer le logo', 'removeLogo', false),
            ),
            h(
              'div',
              { class: 'field-row' },
              field({
                label: 'Couleur principale',
                name: 'primary',
                type: 'color',
                value: org.colors.primary,
                hint: 'Contraste minimal 4,5 : 1 avec le texte blanc.',
              }),
              field({ label: 'Couleur d’accent', name: 'accent', type: 'color', value: org.colors.accent }),
            ),
            selectField({ label: 'Langue', name: 'language', value: org.language, options: [{ value: 'fr', label: 'Français' }] }),
            field({ label: 'Fuseau horaire', name: 'timezone', value: org.timezone, hint: 'Exemple : Europe/Paris', autocomplete: 'off' }),
            field({
              label: 'Devise par défaut',
              name: 'currency',
              value: org.currency,
              hint: 'Code ISO à 3 lettres, exemple : EUR',
              autocomplete: 'off',
            }),
            selectField({
              label: 'Format de date',
              name: 'dateFormat',
              value: org.dateFormat,
              options: DATE_FORMATS.map((f) => ({ value: f, label: f })),
            }),
            h(
              'fieldset',
              { class: 'field' },
              h('legend', { class: 'field__label' }, 'Jours ouvrés (calendrier du planning)'),
              h(
                'div',
                { class: 'toolbar' },
                ...[1, 2, 3, 4, 5, 6, 0].map((d) => check(WEEKDAY_LABELS[d], `day${d}`, org.weekdays.includes(d))),
              ),
            ),
            h('p', { class: 'field__hint' }, h('a', { href: '#/parametres/planning' }, 'Jours fériés et colonnes du Kanban →')),
            h(
              'fieldset',
              { class: 'field' },
              h('legend', { class: 'field__label' }, 'Droits limités des Gestionnaires'),
              check('Gérer les modèles de projet', 'rightTemplates', org.managerRights.templates),
              check('Gérer les listes de valeurs', 'rightValueLists', org.managerRights.valueLists),
            ),
          ],
          collect: (form) => {
            const v = readForm(form);
            return {
              name: v.name,
              colors: { primary: v.primary, accent: v.accent },
              language: v.language,
              timezone: v.timezone.trim(),
              currency: v.currency.trim().toUpperCase(),
              dateFormat: v.dateFormat,
              weekdays: [1, 2, 3, 4, 5, 6, 0].filter((d) => v[`day${d}`]),
              managerRights: { templates: v.rightTemplates, valueLists: v.rightValueLists },
              ...(v.removeLogo ? { logo: null } : newLogo ? { logo: newLogo } : {}),
            };
          },
          run: (input, options) => settings.saveOrg(input, options),
          ...ctx,
        });

        // ---- Modules ----
        const toggleModule = (m, enabled) =>
          previewDialog({
            title: `${enabled ? 'Activer' : 'Désactiver'} le module « ${m.label} »`,
            load: () => settings.setModule(m.code, enabled, { dryRun: true }),
            apply: () => settings.setModule(m.code, enabled),
            ...ctx,
            success: `Module ${enabled ? 'activé' : 'désactivé'}.`,
          });
        const modulesPanel = table({
          caption: 'Modules de l’application',
          rows: MODULES,
          columns: [
            { key: 'label', label: 'Module' },
            {
              key: 'state',
              label: 'État',
              render: (m) => badge({ label: modules[m.code] ? 'Activé' : 'Désactivé', tone: modules[m.code] ? 'success' : 'neutral' }),
            },
            {
              key: 'actions',
              label: 'Action',
              render: (m) =>
                m.core
                  ? h('span', { class: 'field__hint' }, 'Noyau : toujours actif')
                  : button({
                      label: modules[m.code] ? 'Désactiver' : 'Activer',
                      onClick: () => toggleModule(m, !modules[m.code]),
                      attrs: {
                        'aria-label': `${modules[m.code] ? 'Désactiver' : 'Activer'} le module ${m.label}`,
                        'data-action': `toggle-${m.code}`,
                      },
                    }),
            },
          ],
        });

        // ---- Seuils ----
        const thresholdsPanel = h(
          'div',
          { class: 'stack' },
          settingsForm({
            label: 'Seuils d’alerte',
            success: 'Seuils d’alerte enregistrés.',
            fields: [
              h(
                'fieldset',
                { class: 'field' },
                h('legend', { class: 'field__label' }, 'Budget (part du budget prévu consommée)'),
                num('Avertissement à partir de (%)', 'budgetWarning', thresholds.budget.warningPercent),
                num('Critique au-delà de (%)', 'budgetCritical', thresholds.budget.criticalPercent),
              ),
              h(
                'fieldset',
                { class: 'field' },
                h('legend', { class: 'field__label' }, 'Planning'),
                num('Retard toléré (jours après la fin prévue)', 'lateDays', thresholds.schedule.lateDays),
                num('Échéance proche : prévenir à (jours, 0 = jamais)', 'warningDays', thresholds.schedule.warningDays),
              ),
              h(
                'fieldset',
                { class: 'field' },
                h('legend', { class: 'field__label' }, 'Avancement'),
                num('Écart toléré avec l’avancement attendu (points)', 'gapPoints', thresholds.progress.gapPoints),
              ),
            ],
            collect: (form) => {
              const v = readForm(form);
              return {
                budget: { warningPercent: Number(v.budgetWarning), criticalPercent: Number(v.budgetCritical) },
                schedule: { lateDays: Number(v.lateDays), warningDays: Number(v.warningDays) },
                progress: { gapPoints: Number(v.gapPoints) },
              };
            },
            run: (input, options) => settings.saveThresholds(input, options),
            ...ctx,
          }),
          h(
            'p',
            { class: 'field__hint' },
            'La criticité des risques (matrice, niveau d’alerte) se règle dans ',
            h('a', { href: '#/parametres/gouvernance' }, 'Réglages de la gouvernance'),
            '.',
          ),
        );

        // ---- Versions ----
        const versionsPanel = h(
          'div',
          { class: 'stack' },
          h(
            'p',
            {},
            'Chaque modification conserve l’état précédent de la configuration (20 versions). La restauration est elle-même réversible.',
          ),
          button({
            label: 'Restaurer la version précédente',
            attrs: { 'data-action': 'restore-previous' },
            disabled: !versions.length,
            onClick: () =>
              previewDialog({
                title: 'Restaurer la version précédente',
                load: () => settings.restorePrevious({ dryRun: true }),
                apply: () => settings.restorePrevious(),
                ...ctx,
                success: 'Version précédente restaurée.',
              }),
          }),
          table({
            caption: 'Versions de configuration',
            emptyText: 'Aucune version conservée.',
            rows: versions,
            columns: [
              { key: 'at', label: 'Enregistrée le', render: (v) => formatDateTime(v.at) },
              { key: 'label', label: 'Avant la modification' },
              { key: 'by', label: 'Par', render: (v) => v.by ?? '—' },
              {
                key: 'actions',
                label: 'Action',
                render: (v) =>
                  button({
                    label: 'Restaurer',
                    onClick: () =>
                      previewDialog({
                        title: 'Restaurer cette version',
                        load: () => settings.restore(v.id, { dryRun: true }),
                        apply: () => settings.restore(v.id),
                        ...ctx,
                        success: 'Version restaurée.',
                      }),
                    attrs: { 'aria-label': `Restaurer la version du ${formatDateTime(v.at)}` },
                  }),
              },
            ],
          }),
        );

        // ---- Import / export / réinitialisation ----
        const importInput = h('input', {
          type: 'file',
          class: 'input',
          accept: 'application/json,.json',
          'aria-label': 'Fichier de configuration à importer',
          onChange: async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const text = await file.text();
            e.target.value = '';
            previewDialog({
              title: 'Importer une configuration',
              load: () => settings.importConfig(text, { dryRun: true }),
              apply: () => settings.importConfig(text),
              ...ctx,
              success: 'Configuration importée.',
            });
          },
        });
        const transferPanel = h(
          'div',
          { class: 'stack' },
          h('h2', {}, 'Export'),
          h('p', {}, 'Exporte uniquement la configuration (jamais les projets, comptes ni journaux).'),
          button({
            label: 'Exporter la configuration',
            icon: 'export',
            attrs: { 'data-action': 'export-config' },
            onClick: async () => {
              try {
                download(await settings.exportConfig());
                notify('success', 'Configuration exportée.');
              } catch (e) {
                notify('error', toUserMessage(e));
              }
            },
          }),
          h('h2', {}, 'Import'),
          h('label', {}, h('span', { class: 'field__label' }, 'Fichier de configuration (.json)'), importInput),
          h(
            'p',
            { class: 'field__hint' },
            'L’import affiche un aperçu des écarts avant toute application et conserve la version actuelle.',
          ),
        );
        const resetPanel = h(
          'div',
          { class: 'stack' },
          h(
            'p',
            {},
            'Remet des sections à leur état d’origine. Aucune donnée de projet n’est supprimée ; les champs personnalisés sont archivés. Un instantané est conservé : la réinitialisation est annulable.',
          ),
          settingsForm({
            label: 'Réinitialisation contrôlée',
            success: 'Configuration réinitialisée.',
            submitLabel: 'Prévisualiser la réinitialisation',
            fields: [
              h(
                'fieldset',
                { class: 'field' },
                h('legend', { class: 'field__label' }, 'Sections à réinitialiser'),
                ...RESETTABLE.map((s) => check(SECTION_LABEL[s], `reset.${s}`, false)),
              ),
              field({ label: `Confirmation : saisissez « ${RESET_CONFIRMATION} »`, name: 'confirmation', autocomplete: 'off' }),
            ],
            collect: (form) => {
              const v = readForm(form);
              return { sections: RESETTABLE.filter((s) => v[`reset.${s}`]), confirmation: v.confirmation };
            },
            run: (input, options) => settings.reset(input, options),
            ...ctx,
          }),
        );

        // ---- Notifications ----
        const notificationsPanel = settingsForm({
          label: 'Règles de notification',
          success: 'Règles de notification enregistrées.',
          fields: [
            table({
              caption: 'Règles de notification',
              rows: rules,
              columns: [
                { key: 'event', label: 'Événement', render: (r) => EVENTS.find((e) => e.code === r.event)?.label ?? r.event },
                {
                  key: 'enabled',
                  label: 'Active',
                  render: (r) => check('Active', `${r.id}.enabled`, r.enabled, { 'aria-label': `Règle active : ${r.event}` }),
                },
                {
                  key: 'to',
                  label: 'Destinataires',
                  render: (r) =>
                    h(
                      'span',
                      { class: 'toolbar' },
                      check('Gestionnaires', `${r.id}.manager`, (r.roles ?? []).includes('manager')),
                      check('Administrateurs', `${r.id}.admin`, (r.roles ?? []).includes('admin')),
                      r.event === 'approval.requested' ? check('Approbateurs', `${r.id}.toApprovers`, r.toApprovers) : null,
                      r.event === 'approval.decided' ? check('Demandeur', `${r.id}.toRequester`, r.toRequester) : null,
                    ),
                },
              ],
            }),
          ],
          collect: (form) => {
            const v = readForm(form);
            return rules.map((r) => ({
              id: r.id,
              event: r.event,
              enabled: v[`${r.id}.enabled`],
              roles: ['manager', 'admin'].filter((role) => v[`${r.id}.${role}`]),
              ...(r.event === 'approval.requested' ? { toApprovers: v[`${r.id}.toApprovers`] } : {}),
              ...(r.event === 'approval.decided' ? { toRequester: v[`${r.id}.toRequester`] } : {}),
            }));
          },
          run: (input, options) => notifications.saveRules(input, options),
          ...ctx,
        });

        const view = tabs({
          label: 'Sections du paramétrage',
          selected,
          items: [
            {
              id: 'general',
              label: 'Général',
              content: h(
                'div',
                { class: 'stack' },
                orgIssues.length
                  ? alert({
                      level: 'warning',
                      title: 'Valeurs ignorées dans le fichier de configuration',
                      message: `Valeurs invalides remplacées par les valeurs par défaut : ${orgIssues.join(', ')}. Le fichier a peut-être été modifié hors de l’application. Enregistrez les paramètres généraux pour les corriger.`,
                    })
                  : null,
                general,
              ),
            },
            { id: 'modules', label: 'Modules', content: modulesPanel },
            { id: 'seuils', label: 'Seuils d’alerte', content: thresholdsPanel },
            { id: 'notifications', label: 'Notifications', content: notificationsPanel },
            { id: 'versions', label: 'Versions', content: versionsPanel },
            { id: 'transfert', label: 'Import / export', content: transferPanel },
            { id: 'reinit', label: 'Réinitialisation', content: resetPanel },
          ],
        });
        view.addEventListener('click', (e) => {
          const tab = e.target.closest?.('[role="tab"]');
          if (tab) selected = tab.id.split('-tab-')[1] ?? selected;
        });
        replace(host, view);
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    refresh();
    return root;
  };
}

/** Notifications internes de la personne connectée (approbations demandées / décidées, etc.). */
export function createNotificationsPage({ notifications, notifier }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Notifications'), host);
    async function refresh() {
      try {
        const list = await notifications.listForCurrentUser();
        replace(
          host,
          table({
            caption: 'Notifications',
            emptyText: 'Aucune notification.',
            rows: list,
            columns: [
              { key: 'at', label: 'Date', render: (n) => formatDateTime(n.at) },
              {
                key: 'message',
                label: 'Message',
                render: (n) => (n.projectId ? h('a', { href: `#/projets/${n.projectId}` }, n.message) : n.message),
              },
              {
                key: 'state',
                label: 'État',
                render: (n) => badge({ label: n.read ? 'Lue' : 'Non lue', tone: n.read ? 'neutral' : 'info' }),
              },
              {
                key: 'actions',
                label: 'Action',
                render: (n) =>
                  n.read
                    ? '—'
                    : button({
                        label: 'Marquer comme lue',
                        onClick: async () => (await notifications.markRead(n.id), refresh()),
                        attrs: { 'aria-label': `Marquer comme lue : ${n.message}` },
                      }),
              },
            ],
          }),
        );
      } catch (error) {
        notifier.notify({ level: 'error', message: toUserMessage(error) });
      }
    }
    refresh();
    return root;
  };
}
