/** Réglages « Documents » (Administrateur) : types, catégories, dérogation de publication, verrou, journal de consultation, alerte d’expiration. */
import { h, replace, uniqueId } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { field, textareaField } from '../components/governance-fields.js';
import { table } from '../components/table.js';
import { dataError, loadingBlock } from './page-helpers.js';

const toLines = (items) => items.map((i) => `${i.code} | ${i.label}`).join('\n');
/** « code | libellé » par ligne → liste ; une ligne mal formée donne un code vide (refusé par le service avec un message clair). */
const fromLines = (text) =>
  String(text ?? '')
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const [code, ...label] = line.split('|');
      return { code: code.trim(), label: label.join('|').trim() };
    });

export function createDocumentSettingsView({ docs, notifier, router, linkAccount }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });

    const checkbox = (label, name, checked, hint) => {
      const id = uniqueId('ds');
      return h(
        'div',
        { class: 'field' },
        h(
          'label',
          { class: 'checkbox', for: id },
          h('input', { type: 'checkbox', id, name, checked, 'aria-describedby': hint ? `${id}-hint` : null }),
          ` ${label}`,
        ),
        hint ? h('p', { class: 'field__hint', id: `${id}-hint` }, hint) : null,
      );
    };

    async function load() {
      try {
        const [cfg, directory] = await Promise.all([docs.service.getSettings(), docs.service.directory()]);
        paint(cfg, directory.people);
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    /** Association personne ↔ compte : les notifications et revues ciblées s'appuient sur ce lien (sinon repli sur les rôles). */
    function accountsSection(people) {
      if (!linkAccount) return null;
      return h(
        'section',
        { class: 'stack' },
        h('h2', {}, 'Personnes et comptes'),
        h(
          'p',
          { class: 'muted' },
          'Associez chaque personne à l’identifiant de son compte : les revues et notifications lui sont alors adressées directement.',
        ),
        table({
          caption: 'Association des personnes aux comptes',
          emptyText: 'Aucune personne.',
          columns: [
            { key: 'displayName', label: 'Personne', render: (p) => p.displayName },
            {
              key: 'account',
              label: 'Identifiant du compte',
              render: (p) => {
                const input = h('input', {
                  class: 'input',
                  value: p.accountLogin ?? '',
                  'aria-label': `Identifiant du compte de ${p.displayName}`,
                  name: `account.${p.id}`,
                  autocomplete: 'off',
                });
                const save = button({
                  label: 'Enregistrer',
                  variant: 'ghost',
                  attrs: { 'data-action': 'link-account', 'aria-label': `Enregistrer le compte de ${p.displayName}` },
                  onClick: async () => {
                    try {
                      await linkAccount(p.id, input.value);
                      notify('success', 'Association enregistrée.');
                      await load();
                    } catch (e) {
                      notify('error', toUserMessage(e));
                    }
                  },
                });
                return h('div', { class: 'row-actions' }, input, save);
              },
            },
          ],
          rows: people,
        }),
      );
    }

    function paint(cfg, people = []) {
      const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const form = h(
        'form',
        {
          class: 'stack',
          novalidate: true,
          onSubmit: async (event) => {
            event.preventDefault();
            error.hidden = true;
            const el = form.elements;
            try {
              await docs.service.saveSettings({
                types: fromLines(el.types.value),
                categories: fromLines(el.categories.value),
                allowPublishWithoutValidation: el.allowPublishWithoutValidation.checked,
                consultationLog: el.consultationLog.checked,
                lockMinutes: Number(el.lockMinutes.value),
                expiryWarningDays: Number(el.expiryWarningDays.value),
              });
              notify('success', 'Réglages des documents enregistrés.');
              await load();
            } catch (e) {
              error.textContent = toUserMessage(e);
              error.hidden = false;
            }
          },
        },
        textareaField({
          label: 'Types de documents (un par ligne : code | libellé)',
          name: 'types',
          value: toLines(cfg.types),
          rows: 8,
          hint: 'Code : lettres minuscules, chiffres et « _ ».',
        }),
        textareaField({ label: 'Catégories (un par ligne : code | libellé)', name: 'categories', value: toLines(cfg.categories), rows: 5 }),
        checkbox(
          'Autoriser la publication sans validation préalable',
          'allowPublishWithoutValidation',
          cfg.allowPublishWithoutValidation,
          'Un motif de dérogation reste alors obligatoire et est journalisé.',
        ),
        checkbox(
          'Enregistrer un journal de consultation sur ce poste',
          'consultationLog',
          cfg.consultationLog,
          'Local au poste : rien n’est écrit dans OneDrive.',
        ),
        field({ label: 'Durée du verrou d’édition (minutes)', name: 'lockMinutes', type: 'number', value: String(cfg.lockMinutes) }),
        field({
          label: 'Alerte avant expiration (jours)',
          name: 'expiryWarningDays',
          type: 'number',
          value: String(cfg.expiryWarningDays),
        }),
        error,
        h(
          'div',
          { class: 'toolbar' },
          button({ label: 'Enregistrer', variant: 'primary', type: 'submit', attrs: { 'data-action': 'save-settings' } }),
        ),
      );
      replace(
        host,
        alert({
          level: 'info',
          message: 'Retirer un type ou une catégorie n’efface pas les documents existants : ils conservent leur code.',
        }),
        form,
        accountsSection(people),
      );
    }

    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Réglages des documents'), host);
  };
}
