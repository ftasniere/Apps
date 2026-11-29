/** Taxonomie, correspondances, règles de recommandation, réglages et import / export de la bibliothèque (Administrateur). */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { RESTRICTABLE_ACTIONS, DEFAULT_SETTINGS, TAXONOMY_LABELS } from '../../modules/methodology/methodology-model.js';
import { PHASES } from '../../modules/projects/project-model.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { field, selectField, textareaField } from '../components/governance-fields.js';
import { csv, lines } from '../components/methodology-form-codec.js';
import { methodsNav } from '../components/methodology-ui.js';
import { table } from '../components/table.js';
import { dataError, loadingBlock } from './page-helpers.js';

const ACTION_LABELS = {
  create: 'Créer',
  update: 'Modifier',
  review: 'Demander et faire une revue',
  validate: 'Valider',
  publish: 'Publier',
  delete: 'Supprimer',
};
const ROLE_LABELS = { manager: 'Gestionnaire', admin: 'Administrateur', user: 'Utilisateur' };

export function createMethodologySettingsPage({ methods, auth, notifier, download, onDataChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });
    const guard = (task, success, reload) => async (event) => {
      event?.preventDefault?.();
      try {
        await task();
        if (success) notify('success', success);
        if (reload) await load();
      } catch (error) {
        notify('error', toUserMessage(error));
      }
    };

    async function load() {
      try {
        const [tax, rules, dir] = await Promise.all([methods.taxonomy.get(), methods.taxonomy.rules(), methods.cards.directory()]);
        const cfg = dir.settings;
        const names = Object.keys(tax.lists);
        let current = names[0];
        const listBox = textareaField({ label: 'Éléments (un par ligne : code | libellé | actif ou inactif)', name: 'items', rows: 10 });
        const listArea = listBox.querySelector('textarea');
        const fill = () => {
          listArea.value = tax.lists[current].map((i) => `${i.code} | ${i.label} | ${i.active === false ? 'inactif' : 'actif'}`).join('\n');
        };
        const listSelect = selectField({
          label: 'Liste',
          name: 'list',
          options: names.map((n) => ({ value: n, label: TAXONOMY_LABELS[n] ?? n })),
          value: current,
        });
        listSelect.querySelector('select').addEventListener('change', (e) => {
          current = e.target.value;
          fill();
        });
        fill();
        const taxonomyForm = h(
          'form',
          {
            class: 'stack',
            'aria-label': 'Taxonomie',
            onSubmit: guard(
              () =>
                methods.taxonomy.saveList(
                  current,
                  lines(listArea.value).map((l) => {
                    const [code, label = code, state = 'actif'] = l.split('|').map((p) => p.trim());
                    return { code, label, active: state !== 'inactif' };
                  }),
                ),
              'Liste enregistrée.',
              true,
            ),
          },
          listSelect,
          listBox,
          h('p', { class: 'field__hint' }, 'Un code utilisé par une fiche ne peut pas être supprimé : passez-le en « inactif ».'),
          button({ label: 'Enregistrer la liste', variant: 'primary', type: 'submit', attrs: { 'data-action': 'save-list' } }),
        );

        const mapForm = (kind, title, hint) => {
          const form = h(
            'form',
            {
              class: 'stack',
              'aria-label': title,
              onSubmit: guard(
                () => methods.taxonomy.saveMap(kind, Object.fromEntries(PHASES.map((p) => [p.code, csv(form.elements[p.code].value)]))),
                `${title} enregistrée.`,
                true,
              ),
            },
            h('h2', {}, title),
            h('p', { class: 'field__hint' }, hint),
            ...PHASES.map((p) => field({ label: `${p.label}`, name: p.code, value: (tax[kind][p.code] ?? []).join(', ') })),
            button({ label: `Enregistrer : ${title}`, type: 'submit', attrs: { 'data-action': `save-${kind}` } }),
          );
          return form;
        };

        const ruleRows = rules.map((r) => ({ ...r }));
        const rulesForm = h(
          'form',
          {
            class: 'stack',
            'aria-label': 'Règles de recommandation',
            onSubmit: guard(
              () =>
                methods.taxonomy.saveRules(
                  ruleRows.map((r, i) => {
                    const el = rulesForm.elements;
                    return {
                      ...r,
                      enabled: el[`enabled.${i}`].checked,
                      boost: Number(el[`boost.${i}`].value),
                      phases: csv(el[`phases.${i}`].value),
                      categories: csv(el[`categories.${i}`].value),
                      types: csv(el[`types.${i}`].value),
                      tags: csv(el[`tags.${i}`].value),
                      keywords: csv(el[`keywords.${i}`].value),
                    };
                  }),
                ),
              'Règles enregistrées.',
              true,
            ),
          },
          h('h2', {}, 'Règles de recommandation'),
          ...ruleRows.map((r, i) =>
            h(
              'fieldset',
              { class: 'field' },
              h('legend', { class: 'field__label' }, `${r.name} (contexte : ${r.context})`),
              h(
                'label',
                { class: 'checkbox' },
                h('input', { type: 'checkbox', name: `enabled.${i}`, checked: r.enabled }),
                ' Règle active',
              ),
              field({ label: 'Poids (1 à 100)', name: `boost.${i}`, type: 'number', value: String(r.boost) }),
              field({ label: 'Phases (codes, séparés par des virgules)', name: `phases.${i}`, value: r.phases.join(', ') }),
              field({ label: 'Catégories', name: `categories.${i}`, value: r.categories.join(', ') }),
              field({ label: 'Types', name: `types.${i}`, value: r.types.join(', ') }),
              field({ label: 'Étiquettes', name: `tags.${i}`, value: r.tags.join(', ') }),
              field({ label: 'Mots-clés', name: `keywords.${i}`, value: r.keywords.join(', ') }),
            ),
          ),
          button({ label: 'Enregistrer les règles', variant: 'primary', type: 'submit', attrs: { 'data-action': 'save-rules' } }),
        );

        const settingsForm = h(
          'form',
          {
            class: 'stack',
            'aria-label': 'Réglages',
            onSubmit: guard(
              () => {
                const el = settingsForm.elements;
                return methods.cards.saveSettings({
                  allowPublishWithoutValidation: el.allowPublishWithoutValidation.checked,
                  minReviewers: Number(el.minReviewers.value),
                  lockMinutes: Number(el.lockMinutes.value),
                  reviewIntervalMonths: Number(el.reviewIntervalMonths.value),
                  allowedRoles: Object.fromEntries(
                    RESTRICTABLE_ACTIONS.map((a) => [
                      a,
                      DEFAULT_SETTINGS.allowedRoles[a].filter((role) => el[`role.${a}.${role}`].checked),
                    ]),
                  ),
                });
              },
              'Réglages enregistrés.',
              true,
            ),
          },
          h('h2', {}, 'Réglages'),
          h(
            'label',
            { class: 'checkbox' },
            h('input', { type: 'checkbox', name: 'allowPublishWithoutValidation', checked: cfg.allowPublishWithoutValidation }),
            ' Autoriser la publication sans validation (dérogation motivée)',
          ),
          field({ label: 'Relecteurs minimum (1 à 10)', name: 'minReviewers', type: 'number', value: String(cfg.minReviewers) }),
          field({ label: 'Durée du verrou d’édition (minutes)', name: 'lockMinutes', type: 'number', value: String(cfg.lockMinutes) }),
          field({
            label: 'Intervalle de revue (mois)',
            name: 'reviewIntervalMonths',
            type: 'number',
            value: String(cfg.reviewIntervalMonths),
          }),
          h(
            'p',
            { class: 'field__hint' },
            'Les droits ne peuvent qu’être restreints : un profil absent de la matrice standard ne peut pas être ajouté, et l’Administrateur conserve chaque droit.',
          ),
          ...RESTRICTABLE_ACTIONS.map((a) =>
            h(
              'fieldset',
              { class: 'field' },
              h('legend', { class: 'field__label' }, ACTION_LABELS[a]),
              ...DEFAULT_SETTINGS.allowedRoles[a].map((role) =>
                h(
                  'label',
                  { class: 'checkbox' },
                  h('input', {
                    type: 'checkbox',
                    name: `role.${a}.${role}`,
                    checked: cfg.allowedRoles[a].includes(role),
                    disabled: role === 'admin',
                  }),
                  ` ${ROLE_LABELS[role]}`,
                ),
              ),
            ),
          ),
          button({ label: 'Enregistrer les réglages', variant: 'primary', type: 'submit', attrs: { 'data-action': 'save-settings' } }),
        );

        const report = h('div', { 'data-role': 'import-report', role: 'status' });
        const fileInput = h('input', {
          type: 'file',
          accept: 'application/json,.json',
          'aria-label': 'Fichier de bibliothèque à importer',
        });
        let raw = null;
        fileInput.addEventListener('change', async () => {
          raw = fileInput.files?.[0] ? await fileInput.files[0].text() : null;
        });
        const doImport = (dryRun) =>
          guard(async () => {
            if (!raw) throw new Error('Choisissez d’abord un fichier JSON.');
            const r = await methods.cards.importLibrary(raw, { dryRun });
            replace(
              report,
              alert({
                level: r.invalid.length ? 'warning' : 'info',
                message: dryRun
                  ? `Contrôle : ${r.valid.length} fiche(s) valide(s), ${r.invalid.length} rejetée(s). Rien n’est écrit.`
                  : `${r.imported} fiche(s) importée(s) en brouillon.`,
              }),
              r.invalid.length
                ? table({
                    caption: 'Fiches rejetées',
                    columns: [
                      { key: 'title', label: 'Fiche' },
                      { key: 'errors', label: 'Erreurs', render: (x) => Object.values(x.errors).join(' ') },
                    ],
                    rows: r.invalid,
                  })
                : null,
            );
            if (!dryRun) onDataChanged?.();
          });
        const exchange = h(
          'section',
          { class: 'stack', 'aria-label': 'Import et export' },
          h('h2', {}, 'Import et export de la bibliothèque'),
          h(
            'p',
            { class: 'field__hint' },
            'L’import crée toujours des brouillons avec de nouveaux identifiants ; l’export ne contient que le contenu des fiches (ni journal, ni commentaires, ni verrous).',
          ),
          h(
            'div',
            { class: 'toolbar' },
            button({
              label: 'Exporter la bibliothèque',
              icon: 'export',
              onClick: guard(async () => {
                const file = await methods.cards.exportLibrary();
                download(file);
              }, 'Bibliothèque exportée.'),
              attrs: { 'data-action': 'export-all' },
            }),
            fileInput,
            button({ label: 'Contrôler le fichier', onClick: doImport(true), attrs: { 'data-action': 'import-check' } }),
            button({
              label: 'Importer en brouillon',
              variant: 'primary',
              onClick: doImport(false),
              attrs: { 'data-action': 'import-run' },
            }),
          ),
          report,
        );

        replace(
          host,
          methodsNav('/parametres/methodes', auth),
          h('h1', {}, 'Taxonomie et réglages de la boîte à outils'),
          taxonomyForm,
          mapForm(
            'phaseMapping',
            'Phases méthodologiques par phase de projet',
            'Codes de phases séparés par des virgules ; utilisé pour recommander des fiches selon la phase du projet.',
          ),
          mapForm(
            'expectedDocuments',
            'Documents attendus par phase de projet',
            'Types de documents (codes) séparés par des virgules ; un document absent déclenche une recommandation.',
          ),
          rulesForm,
          settingsForm,
          exchange,
        );
      } catch (error) {
        replace(host, dataError(error));
      }
    }
    load();
    return host;
  };
}
