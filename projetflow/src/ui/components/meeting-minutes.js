/** Compte rendu d'une réunion : texte généré (affiché comme texte, jamais comme HTML), génération et enregistrement dans la bibliothèque. */
import { h } from '../../core/dom.js';
import { parseBlocks } from '../../modules/documents/document-template-engine.js';
import { button } from './button.js';
import { documentPreview } from './document-preview.js';
import { formatDateTime } from '../pages/page-helpers.js';

/**
 * @param {{ meeting: object, can: { generate: boolean, save: boolean }, templates: { id: string, name: string }[],
 *   onGenerate: (templateId: string|null) => void, onSave: () => void }} options
 */
export function meetingMinutes({ meeting, can, templates, onGenerate, onSave }) {
  const minutes = meeting.minutes;
  const select = h(
    'select',
    { class: 'input', id: 'minutes-template', name: 'templateId' },
    h('option', { value: '' }, 'Modèle standard'),
    ...templates.map((t) => h('option', { value: t.id, selected: t.id === minutes?.templateId }, t.name)),
  );
  return h(
    'section',
    { class: 'stack', 'aria-label': 'Compte rendu' },
    can.generate && meeting.status !== 'cancelled'
      ? h(
          'div',
          { class: 'toolbar' },
          h('div', { class: 'field' }, h('label', { class: 'field__label', for: 'minutes-template' }, 'Modèle de compte rendu'), select),
          button({
            label: minutes ? 'Régénérer le compte rendu' : 'Générer le compte rendu',
            variant: 'primary',
            onClick: () => onGenerate(select.value || null),
            attrs: { 'data-action': 'generate-minutes' },
          }),
          can.save && minutes && !minutes.documentId
            ? button({ label: 'Enregistrer dans la bibliothèque', onClick: onSave, attrs: { 'data-action': 'save-minutes' } })
            : null,
        )
      : null,
    minutes
      ? h(
          'div',
          { class: 'stack' },
          h(
            'p',
            { class: 'muted' },
            `Généré le ${formatDateTime(minutes.generatedAt)}.`,
            minutes.documentId ? h('span', {}, ' ', h('a', { href: `#/documents/${minutes.documentId}` }, 'Voir le document')) : null,
          ),
          documentPreview(parseBlocks(minutes.content), { label: 'Compte rendu de la réunion' }),
        )
      : h('p', { class: 'muted' }, 'Aucun compte rendu généré.'),
  );
}
