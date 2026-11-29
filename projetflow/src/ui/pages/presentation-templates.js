/** Paramétrage des modèles de présentation : liste, duplication, suppression, et éditeur (thème, diapositives, blocs). */
import { h, replace, uniqueId } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { BLOCK_TYPES, DEFAULT_THEME, FIELDS, LIST_SOURCES, SLIDE_TYPES, isRasterImage } from '../../modules/reports/pptx-deck.js';
import { MAX_LOGO_BYTES } from '../../modules/settings/config.js';
import { labelOf } from '../../modules/weather/weather-model.js';
import { alert } from '../components/alert.js';
import { badge } from '../components/badge.js';
import { button } from '../components/button.js';
import { field, textareaField } from '../components/governance-fields.js';
import { table } from '../components/table.js';
import { confirmDialog, dataError, formatDate, loadingBlock } from './page-helpers.js';

const readDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });
const newId = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
const num = (v) => (v === '' || v === undefined ? undefined : Number(v));

function control(label, node, hint) {
  const id = uniqueId('pt');
  node.id = id;
  return h(
    'div',
    { class: 'field' },
    h('label', { class: 'field__label', for: id }, label),
    node,
    hint ? h('p', { class: 'field__hint' }, hint) : null,
  );
}
const input = (props, onInput) => h('input', { class: 'input', ...props, onInput: (e) => onInput(e.target.value) });
const select = (options, value, onChange) =>
  h(
    'select',
    { class: 'input', onChange: (e) => onChange(e.target.value) },
    ...options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)),
  );
const check = (label, checked, onChange) =>
  h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', checked, onChange: (e) => onChange(e.target.checked) }), ` ${label}`);

// --- Liste ---------------------------------------------------------------------------------------------------------------------------
export function createPresentationTemplatesPage({ weather, auth, notifier, router, onDataChanged }) {
  return function render() {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const notify = (level, message) => notifier.notify({ level, message });
    async function load() {
      try {
        const templates = await weather.templates.list();
        const act = (task, ok) => async () => {
          try {
            await task();
            notify('success', ok);
            onDataChanged?.();
            await load();
          } catch (error) {
            notify('error', toUserMessage(error));
          }
        };
        replace(
          host,
          h(
            'div',
            { class: 'toolbar' },
            auth.can('weather.templates')
              ? h(
                  'a',
                  { class: 'btn btn--primary', href: '#/parametres/presentations/nouveau', 'data-action': 'new-template' },
                  'Nouveau modèle',
                )
              : null,
          ),
          table({
            caption: 'Modèles de présentation',
            emptyText: 'Aucun modèle.',
            columns: [
              {
                key: 'name',
                label: 'Modèle',
                render: (t) =>
                  h(
                    'span',
                    {},
                    h('strong', {}, t.name),
                    t.builtIn ? h('span', {}, ' ', badge({ label: 'Modèle standard' })) : null,
                    t.active === false ? h('span', {}, ' ', badge({ label: 'Désactivé', tone: 'warning' })) : null,
                    t.description ? h('span', { class: 'muted' }, ` — ${t.description}`) : null,
                  ),
              },
              { key: 'slides', label: 'Diapositives', render: (t) => String(t.slides.length) },
              { key: 'version', label: 'Version', render: (t) => `v${t.version}` },
              { key: 'updatedAt', label: 'Mis à jour', render: (t) => (t.updatedAt ? formatDate(t.updatedAt.slice(0, 10)) : '—') },
              {
                key: 'actions',
                label: 'Actions',
                render: (t) =>
                  h(
                    'div',
                    { class: 'row-actions' },
                    auth.can('weather.templates') && !t.builtIn
                      ? h(
                          'a',
                          {
                            href: `#/parametres/presentations/${t.id}`,
                            'data-action': 'edit-template',
                            'aria-label': `Modifier ${t.name}`,
                          },
                          'Modifier',
                        )
                      : null,
                    auth.can('weather.templates')
                      ? button({
                          label: 'Dupliquer',
                          variant: 'ghost',
                          onClick: act(() => weather.templates.duplicate(t.id), 'Modèle dupliqué.'),
                          attrs: { 'data-action': 'duplicate-template', 'aria-label': `Dupliquer ${t.name}` },
                        })
                      : null,
                    auth.can('weather.templates.delete') && !t.builtIn
                      ? button({
                          label: 'Supprimer',
                          variant: 'ghost',
                          attrs: { 'data-action': 'delete-template', 'aria-label': `Supprimer ${t.name}` },
                          onClick: () =>
                            confirmDialog({
                              title: 'Supprimer le modèle',
                              message: `Supprimer « ${t.name} » ? Les présentations déjà générées ne sont pas modifiées.`,
                              confirmLabel: 'Supprimer',
                              danger: true,
                              onConfirm: async () => {
                                await weather.templates.remove(t.id);
                                notify('success', 'Modèle supprimé.');
                                onDataChanged?.();
                                await load();
                              },
                            }),
                        })
                      : null,
                  ),
              },
            ],
            rows: templates,
          }),
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Modèles de présentation'), host);
  };
}

// --- Éditeur ---------------------------------------------------------------------------------------------------------------------------
export function createPresentationTemplateEditPage({ weather, notifier, router, onDataChanged, mode }) {
  return function render(ctx) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const editing = mode === 'edit';
    const notify = (level, message) => notifier.notify({ level, message });
    const root = h('div', { class: 'stack' }, h('h1', {}, editing ? 'Modifier le modèle' : 'Nouveau modèle'), host);

    (async () => {
      try {
        const source = editing ? await weather.templates.get(ctx.params.id) : await weather.templates.get('builtin-default');
        paint(editing ? source : { ...source, id: undefined, name: '', description: '', builtIn: false });
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    })();

    function paint(source) {
      const model = structuredClone({
        name: source.name,
        description: source.description ?? '',
        active: source.active !== false,
        footer: source.footer ?? '',
        theme: { ...DEFAULT_THEME, ...(source.theme ?? {}) },
        slides: source.slides,
      });
      const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const slidesHost = h('div', { class: 'stack', 'data-role': 'slides' });
      const showError = (e) => {
        error.textContent = toUserMessage(e);
        error.hidden = false;
      };
      const upload = (cb) => async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          if (file.size > MAX_LOGO_BYTES) throw new Error('L’image ne doit pas dépasser 256 Ko.');
          const data = await readDataUrl(file);
          if (!isRasterImage(data)) throw new Error('Les présentations PowerPoint acceptent les images PNG et JPEG.');
          cb(data);
          error.hidden = true;
        } catch (err) {
          showError(err);
          e.target.value = '';
        }
      };

      function blockEditor(slide, block, index) {
        const typeOptions = BLOCK_TYPES.map((t) => ({ value: t.code, label: t.label }));
        const fieldOptions = [
          ...FIELDS.map((f) => ({ value: f.name, label: f.label })),
          ...LIST_SOURCES.map((l) => ({ value: `list.${l.code}`, label: `Liste : ${l.label}` })),
        ];
        return h(
          'fieldset',
          { class: 'field pptx-block', 'data-block': block.id },
          h('legend', { class: 'field__label' }, `Bloc ${index + 1} — ${labelOf(BLOCK_TYPES, block.type)}`),
          control(
            'Type de bloc',
            select(typeOptions, block.type, (v) => {
              block.type = v;
              paintSlides();
            }),
          ),
          block.type === 'field'
            ? control(
                'Champ dynamique',
                select(fieldOptions, block.field ?? FIELDS[0].name, (v) => (block.field = v)),
              )
            : null,
          block.type === 'text'
            ? control(
                'Texte (variables : {{project.name}}…)',
                h('textarea', { class: 'input', rows: 2, onInput: (e) => (block.text = e.target.value) }, block.text ?? ''),
              )
            : null,
          block.type === 'link'
            ? control(
                'Libellé du lien',
                input({ value: block.label ?? '' }, (v) => (block.label = v)),
              )
            : null,
          block.type === 'link'
            ? control(
                'Adresse (http ou https)',
                input({ value: block.url ?? '', autocomplete: 'off' }, (v) => (block.url = v)),
              )
            : null,
          block.type === 'image'
            ? control(
                'Image (PNG ou JPEG, 256 Ko au plus)',
                h('input', {
                  class: 'input',
                  type: 'file',
                  accept: 'image/png,image/jpeg',
                  onChange: upload((d) => {
                    block.image = d;
                    paintSlides();
                  }),
                }),
              )
            : null,
          block.type === 'image' && block.image
            ? h('img', { src: block.image, alt: block.alt || 'Aperçu de l’image', class: 'pptx-block__thumb' })
            : null,
          block.type === 'image'
            ? control(
                'Texte alternatif (obligatoire)',
                input({ value: block.alt ?? '' }, (v) => (block.alt = v)),
              )
            : null,
          h(
            'details',
            {},
            h('summary', {}, 'Position et taille (pouces, facultatif)'),
            ...['x', 'y', 'w', 'h'].map((k) =>
              control(
                { x: 'Abscisse', y: 'Ordonnée', w: 'Largeur', h: 'Hauteur' }[k],
                input({ type: 'number', step: '0.1', min: '0', value: block[k] ?? '' }, (v) => (block[k] = num(v))),
              ),
            ),
          ),
          button({
            label: 'Retirer ce bloc',
            variant: 'ghost',
            onClick: () => {
              slide.blocks.splice(index, 1);
              paintSlides();
            },
            attrs: { 'data-action': 'remove-block', 'aria-label': `Retirer le bloc ${index + 1} de la diapositive « ${slide.title} »` },
          }),
        );
      }

      function slideEditor(slide, index) {
        const move = (delta) => {
          const to = index + delta;
          if (to < 0 || to >= model.slides.length) return;
          [model.slides[index], model.slides[to]] = [model.slides[to], model.slides[index]];
          paintSlides();
        };
        return h(
          'fieldset',
          { class: 'field pptx-slide-editor', 'data-slide': slide.id },
          h('legend', { class: 'field__label' }, `Diapositive ${index + 1} — ${labelOf(SLIDE_TYPES, slide.type)}`),
          control(
            'Type',
            select(
              SLIDE_TYPES.map((t) => ({ value: t.code, label: t.label })),
              slide.type,
              (v) => (slide.type = v),
            ),
          ),
          control(
            'Titre',
            input({ value: slide.title ?? '' }, (v) => (slide.title = v)),
          ),
          check('Diapositive activée', slide.enabled !== false, (v) => (slide.enabled = v)),
          check('Masquer si aucune donnée', Boolean(slide.hideIfEmpty), (v) => (slide.hideIfEmpty = v)),
          h('div', { class: 'stack' }, ...slide.blocks.map((b, i) => blockEditor(slide, b, i))),
          h(
            'div',
            { class: 'toolbar' },
            button({
              label: 'Ajouter un bloc',
              onClick: () => {
                slide.blocks.push({ id: newId('b'), type: 'text', text: '' });
                paintSlides();
              },
              attrs: { 'data-action': 'add-block', 'aria-label': `Ajouter un bloc à la diapositive « ${slide.title} »` },
            }),
            button({
              label: 'Monter',
              variant: 'ghost',
              onClick: () => move(-1),
              attrs: { 'data-action': 'move-up', 'aria-label': `Monter la diapositive « ${slide.title} »` },
            }),
            button({
              label: 'Descendre',
              variant: 'ghost',
              onClick: () => move(1),
              attrs: { 'data-action': 'move-down', 'aria-label': `Descendre la diapositive « ${slide.title} »` },
            }),
            button({
              label: 'Retirer la diapositive',
              variant: 'ghost',
              onClick: () => {
                model.slides.splice(index, 1);
                paintSlides();
              },
              attrs: { 'data-action': 'remove-slide', 'aria-label': `Retirer la diapositive « ${slide.title} »` },
            }),
          ),
        );
      }
      function paintSlides() {
        replace(slidesHost, ...model.slides.map(slideEditor));
      }
      paintSlides();

      const form = h(
        'form',
        {
          class: 'stack',
          novalidate: true,
          'aria-label': editing ? 'Modifier le modèle' : 'Nouveau modèle',
          onSubmit: async (event) => {
            event.preventDefault();
            error.hidden = true;
            model.name = form.elements.name.value;
            model.description = form.elements.description.value;
            try {
              const saved = editing ? await weather.templates.update(ctx.params.id, model) : await weather.templates.create(model);
              notify('success', 'Modèle enregistré.');
              onDataChanged?.();
              router.navigate(editing ? '/parametres/presentations' : `/parametres/presentations/${saved.id}`);
            } catch (e) {
              showError(e);
            }
          },
        },
        field({ label: 'Nom du modèle', name: 'name', value: model.name, required: true, autocomplete: 'off' }),
        textareaField({ label: 'Description', name: 'description', value: model.description, rows: 2 }),
        check('Modèle activé (proposé à la génération)', model.active, (v) => (model.active = v)),
        control(
          'Pied de page (variables : {{project.code}}…)',
          input({ value: model.footer }, (v) => (model.footer = v)),
        ),
        h(
          'fieldset',
          { class: 'field' },
          h('legend', { class: 'field__label' }, 'Thème'),
          ...[
            ['primary', 'Couleur principale'],
            ['accent', 'Couleur d’accent'],
            ['background', 'Fond'],
            ['text', 'Texte'],
          ].map(([k, label]) =>
            control(
              label,
              input({ type: 'color', value: model.theme[k] }, (v) => (model.theme[k] = v)),
            ),
          ),
          control(
            'Police',
            input({ value: model.theme.font }, (v) => (model.theme.font = v)),
          ),
          control(
            'Logo (PNG ou JPEG, 256 Ko au plus)',
            h('input', {
              class: 'input',
              type: 'file',
              accept: 'image/png,image/jpeg',
              onChange: upload((d) => {
                model.theme.logo = d;
                notify('success', 'Logo chargé.');
              }),
            }),
          ),
          button({
            label: 'Retirer le logo',
            variant: 'ghost',
            onClick: () => {
              model.theme.logo = null;
              notify('success', 'Logo retiré.');
            },
            attrs: { 'data-action': 'remove-logo' },
          }),
        ),
        h('h2', {}, 'Diapositives'),
        slidesHost,
        button({
          label: 'Ajouter une diapositive',
          onClick: () => {
            model.slides.push({
              id: newId('s'),
              type: 'custom',
              title: 'Nouvelle diapositive',
              enabled: true,
              hideIfEmpty: false,
              blocks: [],
            });
            paintSlides();
          },
          attrs: { 'data-action': 'add-slide' },
        }),
        error,
        h(
          'div',
          { class: 'toolbar' },
          button({ label: 'Enregistrer le modèle', variant: 'primary', type: 'submit', attrs: { 'data-action': 'save-template' } }),
          button({
            label: 'Annuler',
            variant: 'ghost',
            onClick: () => router.navigate('/parametres/presentations'),
            attrs: { 'data-action': 'cancel' },
          }),
        ),
      );
      replace(
        host,
        alert({
          level: 'info',
          message:
            'Le modèle définit les diapositives, leur ordre, leurs blocs, les couleurs, le logo et les règles d’affichage. Seuls les champs dynamiques de la liste sont disponibles.',
        }),
        form,
      );
    }
    return root;
  };
}
