/** Formulaire de création et de modification d'un document (brouillon). Le verrou d'édition est pris à l'ouverture et levé en quittant. */
import { h, replace, uniqueId } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { CONFIDENTIALITY_LEVELS, LANGUAGES, PHASES_FOR_FILTER, SOURCE_TYPES } from '../../modules/documents/document-model.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { checksumOf, optionsOf, peopleChecklist, readChecklist } from '../components/document-ui.js';
import { selectField, textareaField } from '../components/governance-fields.js';
import { field } from '../components/field.js';
import { dataError, loadingBlock } from './page-helpers.js';
import { documentsNav } from './documents.js';

const csv = (text) =>
  String(text ?? '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
const blank = (v) => (v === '' || v === undefined ? undefined : v);

/** `mode` : « create » (route /documents/nouveau ou /projets/:id/documents/nouveau) ou « edit » (route /documents/:id/modifier). */
export function createDocumentFormPage({ docs, notifier, router, mode = 'create' }) {
  return function render(ctx) {
    const editing = mode === 'edit' ? ctx.params?.id : null;
    const presetProject = mode === 'create' ? (ctx.params?.id ?? null) : null;
    const host = h('div', { class: 'stack' }, loadingBlock());
    const root = h('div', { class: 'stack' }, documentsNav('/documents'), host);
    const notify = (level, message) => notifier.notify({ level, message });

    async function init() {
      try {
        const directory = await docs.service.directory();
        let doc = null;
        if (editing) {
          doc = await docs.service.get(editing);
          if (doc.status !== 'draft') throw Object.assign(new Error('x'), { code: 'E_NOT_DRAFT' });
          doc = await docs.service.lock(editing); // verrou d'édition (bail)
        }
        paint(doc, directory);
      } catch (error) {
        replace(
          host,
          error.code === 'E_NOT_DRAFT'
            ? alert({ level: 'warning', message: 'Seul un brouillon peut être modifié : créez une nouvelle version d’un document publié.' })
            : error.code === 'E_LOCKED'
              ? alert({ level: 'warning', message: toUserMessage(error) })
              : dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }),
        );
      }
    }

    function paint(doc, directory) {
      const cfg = directory.settings;
      const people = directory.people;
      const v = (key, fallback = '') => doc?.[key] ?? fallback;
      const errorBox = h('div', { class: 'form-error', role: 'alert', hidden: true });
      const fileHint = h('p', { class: 'field__hint', role: 'status', 'data-role': 'file-hint' });
      let picked = null;

      const file = h('input', {
        class: 'input',
        type: 'file',
        id: uniqueId('doc-file'),
        'aria-describedby': 'doc-file-hint',
        onChange: async (e) => {
          const chosen = e.target.files?.[0];
          if (!chosen) return;
          picked = {
            fileName: chosen.name,
            fileSize: chosen.size,
            mimeType: chosen.type || 'application/octet-stream',
            checksum: await checksumOf(chosen),
          };
          fileHint.textContent = `Fichier lu localement (jamais envoyé) : ${chosen.name}, ${chosen.size} octet(s), empreinte ${picked.checksum.slice(0, 19)}…`;
        },
      });

      const customs = (directory.customFields ?? [])
        .map((d) => {
          const current = doc?.customFields?.[d.key];
          const base = { label: d.label + (d.required ? ' *' : ''), name: `custom.${d.key}` };
          if (d.type === 'boolean')
            return selectField({
              ...base,
              value: current === undefined ? '' : String(current),
              options: [
                { value: 'true', label: 'Oui' },
                { value: 'false', label: 'Non' },
              ],
              empty: '—',
            });
          if (d.type === 'list')
            return selectField({ ...base, value: current, options: (d.options ?? []).map((o) => ({ value: o, label: o })), empty: '—' });
          if (d.type === 'formula') return null;
          return field({
            ...base,
            type: d.type === 'number' ? 'number' : d.type === 'date' ? 'date' : 'text',
            value: current === undefined ? '' : String(current),
          });
        })
        .filter(Boolean);

      const form = h(
        'form',
        {
          class: 'stack',
          novalidate: true,
          'aria-label': doc ? 'Modifier le document' : 'Nouveau document',
          onSubmit: (e) => (e.preventDefault(), submit()),
        },
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Identité'),
          h(
            'div',
            { class: 'form-grid' },
            field({ label: 'Titre', name: 'title', value: v('title'), required: true, autocomplete: 'off' }),
            field({
              label: 'Code',
              name: 'code',
              value: v('code'),
              hint: 'Laissez vide pour une numérotation automatique.',
              autocomplete: 'off',
            }),
            doc
              ? null
              : selectField({
                  label: 'Projet',
                  name: 'projectId',
                  value: presetProject ?? directory.projects[0]?.id,
                  options: directory.projects.map((p) => ({ value: p.id, label: `${p.code} — ${p.name}` })),
                  required: true,
                }),
            selectField({ label: 'Type', name: 'type', value: v('type', 'other'), options: optionsOf(cfg.types), required: true }),
            selectField({ label: 'Catégorie', name: 'category', value: v('category'), options: optionsOf(cfg.categories), empty: '—' }),
            selectField({ label: 'Phase', name: 'phase', value: v('phase'), options: PHASES_FOR_FILTER, empty: '—' }),
            selectField({ label: 'Langue', name: 'language', value: v('language', 'fr'), options: optionsOf(LANGUAGES) }),
            field({ label: 'Référence', name: 'reference', value: v('reference'), autocomplete: 'off' }),
          ),
          textareaField({ label: 'Description', name: 'description', value: v('description'), rows: 3 }),
        ),
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Personnes'),
          h(
            'div',
            { class: 'form-grid' },
            selectField({
              label: 'Auteur',
              name: 'authorId',
              value: v('authorId'),
              options: people.map((p) => ({ value: p.id, label: p.displayName })),
              empty: '—',
            }),
            selectField({
              label: 'Propriétaire',
              name: 'ownerId',
              value: v('ownerId'),
              options: people.map((p) => ({ value: p.id, label: p.displayName })),
              empty: '—',
            }),
            selectField({
              label: 'Validateur',
              name: 'validatorId',
              value: v('validatorId'),
              options: people.map((p) => ({ value: p.id, label: p.displayName })),
              empty: '—',
            }),
            selectField({
              label: 'Diffuseur',
              name: 'diffuserId',
              value: v('diffuserId'),
              options: people.map((p) => ({ value: p.id, label: p.displayName })),
              empty: '—',
            }),
          ),
          peopleChecklist({ legend: 'Contributeurs', prefix: 'contributor', people, selected: v('contributors', []) }),
          peopleChecklist({ legend: 'Relecteurs', prefix: 'reviewer', people, selected: v('reviewers', []) }),
          peopleChecklist({ legend: 'Liste de diffusion', prefix: 'distribution', people, selected: doc?.distribution?.listIds ?? [] }),
        ),
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Indexation et conservation'),
          h(
            'div',
            { class: 'form-grid' },
            field({ label: 'Tags (séparés par des virgules)', name: 'tags', value: v('tags', []).join(', '), autocomplete: 'off' }),
            field({
              label: 'Mots-clés (séparés par des virgules)',
              name: 'keywords',
              value: v('keywords', []).join(', '),
              autocomplete: 'off',
            }),
            field({ label: 'Date d’expiration', name: 'expiresAt', type: 'date', value: v('expiresAt') ?? '' }),
            field({
              label: 'Durée de conservation (années)',
              name: 'retentionYears',
              type: 'number',
              value: v('retentionYears') === null ? '' : String(v('retentionYears')),
            }),
            doc
              ? null
              : selectField({
                  label: 'Confidentialité',
                  name: 'confidentiality',
                  value: 'internal',
                  options: CONFIDENTIALITY_LEVELS.map((l) => ({ value: l.code, label: l.label })),
                }),
          ),
          textareaField({
            label: 'Texte indexé (résumé ou extrait, pour la recherche)',
            name: 'indexedText',
            value: v('indexedText'),
            rows: 4,
            hint: '20 000 caractères au maximum.',
          }),
        ),
        h(
          'fieldset',
          { class: 'form-section' },
          h('legend', {}, 'Source du fichier'),
          h(
            'p',
            { class: 'field__hint' },
            'Le fichier reste dans OneDrive, SharePoint ou Teams : ProjetFlow n’en conserve que la référence.',
          ),
          h(
            'div',
            { class: 'form-grid' },
            selectField({
              label: 'Type de source',
              name: 'sourceType',
              value: v('sourceType'),
              options: optionsOf(SOURCE_TYPES),
              empty: '—',
            }),
            field({ label: 'Lien (http ou https)', name: 'sourceUrl', value: v('sourceUrl'), autocomplete: 'off' }),
            field({ label: 'Identifiant OneDrive (facultatif)', name: 'oneDriveItemId', value: v('oneDriveItemId'), autocomplete: 'off' }),
          ),
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'field__label', for: file.id }, 'Choisir le fichier pour renseigner nom, taille, type et empreinte'),
            file,
            h(
              'p',
              { class: 'field__hint', id: 'doc-file-hint' },
              'Le fichier est lu dans votre navigateur uniquement pour calculer son empreinte SHA-256.',
            ),
            fileHint,
          ),
        ),
        customs.length
          ? h('fieldset', { class: 'form-section' }, h('legend', {}, 'Champs personnalisés'), h('div', { class: 'form-grid' }, ...customs))
          : null,
        errorBox,
        h(
          'div',
          { class: 'toolbar' },
          button({
            label: doc ? 'Enregistrer' : 'Créer le document',
            variant: 'primary',
            type: 'submit',
            attrs: { 'data-action': 'save' },
          }),
          button({ label: 'Annuler', variant: 'ghost', onClick: cancel, attrs: { 'data-action': 'cancel' } }),
        ),
      );

      const val = (name) => form.elements[name]?.value ?? '';
      function collect() {
        const values = Object.fromEntries(
          [...form.elements].filter((el) => el.name).map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]),
        );
        const custom = {};
        for (const d of directory.customFields ?? []) {
          const raw = val(`custom.${d.key}`);
          if (raw === '' || d.type === 'formula') continue;
          custom[d.key] = d.type === 'number' ? Number(raw) : d.type === 'boolean' ? raw === 'true' : raw;
        }
        return {
          title: val('title'),
          ...(val('code').trim() ? { code: val('code').trim() } : {}),
          ...(doc ? {} : { projectId: val('projectId'), confidentiality: val('confidentiality') }),
          type: val('type'),
          category: blank(val('category')) ?? null,
          phase: blank(val('phase')) ?? null,
          language: val('language'),
          reference: val('reference'),
          description: val('description'),
          authorId: blank(val('authorId')) ?? null,
          ownerId: blank(val('ownerId')) ?? null,
          validatorId: blank(val('validatorId')) ?? null,
          diffuserId: blank(val('diffuserId')) ?? null,
          contributors: readChecklist(values, 'contributor'),
          reviewers: readChecklist(values, 'reviewer'),
          tags: csv(val('tags')),
          keywords: csv(val('keywords')),
          expiresAt: blank(val('expiresAt')) ?? null,
          retentionYears: val('retentionYears') === '' ? null : Number(val('retentionYears')),
          indexedText: val('indexedText'),
          sourceType: blank(val('sourceType')) ?? null,
          sourceUrl: blank(val('sourceUrl')) ?? null,
          oneDriveItemId: blank(val('oneDriveItemId')) ?? null,
          ...(picked ?? {}),
          customFields: custom,
          distribution: { listIds: readChecklist(values, 'distribution') },
        };
      }
      async function submit() {
        errorBox.hidden = true;
        try {
          const input = collect();
          const saved = doc ? await docs.service.update(doc.id, input) : await docs.service.create(input);
          if (doc) await docs.service.unlock(doc.id).catch(() => {});
          notify('success', doc ? 'Document enregistré.' : 'Document créé.');
          router.navigate(`/documents/${saved.id}`);
        } catch (error) {
          errorBox.textContent = toUserMessage(error);
          errorBox.hidden = false;
          errorBox.scrollIntoView?.();
        }
      }
      async function cancel() {
        if (doc) await docs.service.unlock(doc.id).catch(() => {});
        router.navigate(doc ? `/documents/${doc.id}` : '/documents');
      }
      replace(host, h('h1', {}, doc ? `Modifier « ${doc.title} »` : 'Nouveau document'), form);
    }
    init();
    return root;
  };
}
