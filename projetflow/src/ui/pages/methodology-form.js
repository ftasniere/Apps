/** Création et modification d'une fiche méthode (brouillon seulement). Éditeurs de blocs en texte structuré : aucun HTML saisi ni rendu. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { LANGUAGES } from '../../modules/methodology/methodology-model.js';
import { button } from '../components/button.js';
import { field, selectField, textareaField } from '../components/governance-fields.js';
import { peopleChecklist, readChecklist } from '../components/document-ui.js';
import {
  blocksToEditable,
  csv,
  lines,
  linksToEditable,
  parseBlocks,
  parseLinks,
  parseReferences,
  parseRoles,
  parseSteps,
  referencesToEditable,
  rolesToEditable,
  stepsToEditable,
} from '../components/methodology-form-codec.js';
import { methodsNav, optionsOf } from '../components/methodology-ui.js';
import { dataError, loadingBlock } from './page-helpers.js';

export function createMethodologyFormPage({ methods, auth, notifier, router, mode }) {
  return function render(ctx = { params: {} }) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    (async () => {
      try {
        const [dir, templates, existing] = await Promise.all([
          methods.cards.directory(),
          methods.templates.list().catch(() => []),
          mode === 'edit' ? methods.cards.get(ctx.params.id) : null,
        ]);
        const lists = dir.taxonomy.lists;
        const c = existing ?? { steps: [], roles: [], references: [], linkedDocuments: [], longDescription: [], linkedTemplates: [] };
        const asItems = (list) => optionsOf(list).map((o) => ({ id: o.value, displayName: o.label }));
        const multi = (legend, prefix, list, selected) =>
          peopleChecklist({ legend, prefix, people: asItems(list), selected: selected ?? [] });
        const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
        const area = (label, name, value, hint) => textareaField({ label, name, value, rows: 4, hint });
        const form = h(
          'form',
          {
            class: 'stack',
            novalidate: true,
            'aria-label': mode === 'edit' ? 'Modifier la fiche' : 'Nouvelle fiche',
            onSubmit: async (event) => {
              event.preventDefault();
              error.hidden = true;
              const el = Object.fromEntries(
                [...form.elements].filter((x) => x.name).map((x) => [x.name, x.type === 'checkbox' ? x.checked : x.value]),
              );
              const input = {
                title: el.title.trim(),
                shortDescription: el.shortDescription.trim(),
                phase: el.phase,
                category: el.category,
                type: el.type,
                language: el.language,
                maturityLevel: el.maturityLevel || null,
                relatedPhases: readChecklist(el, 'relatedPhases'),
                targetRoles: readChecklist(el, 'targetRoles'),
                standards: readChecklist(el, 'standards'),
                tools: readChecklist(el, 'tools'),
                deliverables: readChecklist(el, 'deliverables'),
                linkedTemplates: readChecklist(el, 'linkedTemplates'),
                objectives: lines(el.objectives),
                whenToUse: lines(el.whenToUse),
                inputs: lines(el.inputs),
                outputs: lines(el.outputs),
                rules: lines(el.rules),
                pitfalls: lines(el.pitfalls),
                successCriteria: lines(el.successCriteria),
                steps: parseSteps(el.steps, c.steps),
                roles: parseRoles(el.roles),
                references: parseReferences(el.references),
                linkedDocuments: parseLinks(el.linkedDocuments),
                longDescription: parseBlocks(el.longDescription),
                keywords: csv(el.keywords),
                tags: csv(el.tags),
                reviewDueAt: el.reviewDueAt || null,
                authorId: el.authorId || null,
              };
              if (el.code?.trim()) input.code = el.code.trim();
              try {
                const saved = mode === 'edit' ? await methods.cards.update(ctx.params.id, input) : await methods.cards.create(input);
                notifier.notify({ level: 'success', message: mode === 'edit' ? 'Fiche enregistrée.' : 'Fiche créée en brouillon.' });
                router.navigate(`/methodes/${saved.id}`);
              } catch (e) {
                error.textContent = toUserMessage(e);
                error.hidden = false;
                error.scrollIntoView?.({ block: 'center' });
              }
            },
          },
          field({ label: 'Titre', name: 'title', value: c.title ?? '', required: true, autocomplete: 'off' }),
          field({ label: 'Code (généré si vide)', name: 'code', value: c.code ?? '', autocomplete: 'off' }),
          textareaField({ label: 'Description courte', name: 'shortDescription', value: c.shortDescription ?? '', rows: 2 }),
          selectField({
            label: 'Phase',
            name: 'phase',
            options: optionsOf(lists.phases),
            value: c.phase,
            empty: 'Choisir…',
            required: true,
          }),
          selectField({
            label: 'Catégorie',
            name: 'category',
            options: optionsOf(lists.categories),
            value: c.category,
            empty: 'Choisir…',
            required: true,
          }),
          selectField({ label: 'Type', name: 'type', options: optionsOf(lists.types), value: c.type, empty: 'Choisir…', required: true }),
          selectField({
            label: 'Langue',
            name: 'language',
            options: LANGUAGES.map((l) => ({ value: l.code, label: l.label })),
            value: c.language ?? 'fr',
          }),
          selectField({
            label: 'Niveau de maturité',
            name: 'maturityLevel',
            options: optionsOf(lists.maturityLevels),
            value: c.maturityLevel ?? '',
            empty: 'Non précisé',
          }),
          selectField({
            label: 'Auteur',
            name: 'authorId',
            options: dir.people.map((p) => ({ value: p.id, label: p.displayName })),
            value: c.authorId ?? dir.me.resourceId ?? '',
            empty: 'Non précisé',
          }),
          multi('Phases liées', 'relatedPhases', lists.phases, c.relatedPhases),
          multi('Rôles cibles', 'targetRoles', lists.roles, c.targetRoles),
          multi('Normes et référentiels', 'standards', lists.standards, c.standards),
          multi('Outils', 'tools', lists.tools, c.tools),
          multi('Livrables', 'deliverables', lists.deliverables, c.deliverables),
          area(
            'Description détaillée',
            'longDescription',
            blocksToEditable(c.longDescription),
            'Blocs séparés par une ligne vide ; « # » titre, « > » remarque, lignes « - » liste.',
          ),
          area('Objectifs (un par ligne)', 'objectives', (c.objectives ?? []).join('\n')),
          area('Quand l’utiliser (un par ligne)', 'whenToUse', (c.whenToUse ?? []).join('\n')),
          area('Étapes', 'steps', stepsToEditable(c.steps), 'Une étape par ligne : titre | description.'),
          area('Entrées (une par ligne)', 'inputs', (c.inputs ?? []).join('\n')),
          area('Sorties (une par ligne)', 'outputs', (c.outputs ?? []).join('\n')),
          area('Rôles et responsabilités', 'roles', rolesToEditable(c.roles), 'Un rôle par ligne : rôle | responsabilité.'),
          area('Règles (une par ligne)', 'rules', (c.rules ?? []).join('\n')),
          area('Pièges à éviter (un par ligne)', 'pitfalls', (c.pitfalls ?? []).join('\n')),
          area('Critères de succès (un par ligne)', 'successCriteria', (c.successCriteria ?? []).join('\n')),
          area(
            'Références',
            'references',
            referencesToEditable(c.references),
            'Une référence par ligne : code de la norme | section | lien http(s) facultatif.',
          ),
          area('Liens utiles', 'linkedDocuments', linksToEditable(c.linkedDocuments), 'Un lien par ligne : titre | lien http(s).'),
          peopleChecklist({
            legend: 'Modèles associés',
            prefix: 'linkedTemplates',
            people: templates.map((t) => ({ id: t.id, displayName: t.name })),
            selected: c.linkedTemplates ?? [],
          }),
          field({ label: 'Mots-clés (séparés par des virgules)', name: 'keywords', value: (c.keywords ?? []).join(', ') }),
          field({ label: 'Étiquettes (séparées par des virgules)', name: 'tags', value: (c.tags ?? []).join(', ') }),
          field({ label: 'Prochaine revue', name: 'reviewDueAt', type: 'date', value: c.reviewDueAt ?? '' }),
          error,
          h(
            'div',
            { class: 'toolbar' },
            button({
              label: mode === 'edit' ? 'Enregistrer' : 'Créer la fiche',
              variant: 'primary',
              type: 'submit',
              attrs: { 'data-action': 'save-card' },
            }),
            h('a', { class: 'btn btn--ghost', href: mode === 'edit' ? `#/methodes/${ctx.params.id}` : '#/methodes' }, 'Annuler'),
          ),
        );
        replace(
          host,
          methodsNav('/methodes', auth),
          h('h1', {}, mode === 'edit' ? `Modifier « ${c.title} »` : 'Nouvelle fiche méthode'),
          form,
        );
      } catch (e) {
        replace(host, dataError(e));
      }
    })();
    return host;
  };
}
