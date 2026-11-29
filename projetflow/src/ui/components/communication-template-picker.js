/** Sélecteur de modèle de message : choisit un modèle du type courant, le rend avec les données du projet et remplit le formulaire. */
import { h, replace, uniqueId } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { alert } from './alert.js';
import { button } from './button.js';

/**
 * @param {{ comm: object, auth: object, getContext: () => { projectId: string, type: string, communicationId?: string },
 *   onApply: (r: { subject: string, text: string }) => void }} options
 */
export function communicationTemplatePicker({ comm, auth, getContext, onApply }) {
  const id = uniqueId('ctp');
  const host = h('div', { class: 'stack' });
  const select = h('select', { class: 'input', id, 'aria-describedby': `${id}-hint` });
  const message = h('div', { 'aria-live': 'polite', 'data-role': 'picker-message' });
  const hint = h(
    'p',
    { class: 'field__hint', id: `${id}-hint` },
    'Le modèle est rendu avec les données du projet (texte brut, variables fermées).',
  );

  async function refresh() {
    const { type } = getContext();
    const templates = (await comm.templates.list({})).filter((t) => t.active !== false);
    const matching = templates.filter((t) => t.type === type);
    const options = (matching.length ? matching : templates).map((t) =>
      h('option', { value: t.id }, `${t.name}${t.type === type ? '' : ' (autre type)'}`),
    );
    replace(select, ...options);
    return templates.length;
  }
  const apply = async () => {
    try {
      if (!select.value) return;
      const { projectId, communicationId } = getContext();
      const result = await comm.templates.render(select.value, { projectId, communicationId: communicationId ?? null });
      if (result.problems.length) return replace(message, alert({ level: 'error', message: result.problems.join(' ') }));
      onApply(result);
      replace(message, h('p', { role: 'status' }, 'Modèle appliqué : relisez le message avant de le soumettre.'));
    } catch (error) {
      replace(message, alert({ level: 'error', message: toUserMessage(error) }));
    }
  };
  const seed = async () => {
    try {
      const { created } = await comm.templates.seedStandard();
      replace(message, h('p', { role: 'status' }, `${created} modèle(s) importé(s).`));
      await build();
    } catch (error) {
      replace(message, alert({ level: 'error', message: toUserMessage(error) }));
    }
  };
  async function build() {
    const count = await refresh();
    replace(
      host,
      count
        ? h(
            'div',
            { class: 'field' },
            h('label', { class: 'field__label', for: id }, 'Modèle de message'),
            h(
              'div',
              { class: 'toolbar' },
              select,
              button({ label: 'Appliquer le modèle', onClick: apply, attrs: { 'data-action': 'apply-template' } }),
            ),
            hint,
          )
        : h(
            'div',
            { class: 'stack' },
            h('p', { class: 'muted' }, 'Aucun modèle de message.'),
            auth.can('communication.templates')
              ? button({ label: 'Importer les modèles standards', onClick: seed, attrs: { 'data-action': 'seed-message-templates' } })
              : null,
          ),
      message,
    );
  }
  build().catch((error) => replace(host, alert({ level: 'error', message: toUserMessage(error) })));
  const element = h('div', { class: 'stack', 'data-role': 'template-picker' }, host);
  element.refresh = build;
  return element;
}
