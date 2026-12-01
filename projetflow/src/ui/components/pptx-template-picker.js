/** Sélection du modèle de présentation : liste déroulante libellée + description et nombre de diapositives du modèle choisi. */
import { h, replace, uniqueId } from '../../core/dom.js';
import { SLIDE_TYPES } from '../../modules/reports/pptx-deck.js';
import { labelOf } from '../../modules/weather/weather-model.js';

/** @param {{ templates: object[], value?: string, onChange: (template: object) => void }} options */
export function pptxTemplatePicker({ templates, value, onChange }) {
  const id = uniqueId('ptp');
  const details = h('div', { 'aria-live': 'polite', 'data-role': 'template-details' });
  const select = h(
    'select',
    { class: 'input', id, name: 'templateId', 'aria-describedby': `${id}-d` },
    ...templates.map((t) => h('option', { value: t.id, selected: t.id === value }, `${t.name}${t.builtIn ? ' — modèle standard' : ''}`)),
  );
  const show = () => {
    const t = templates.find((x) => x.id === select.value);
    if (!t) return replace(details);
    replace(
      details,
      h('p', { id: `${id}-d` }, t.description || 'Aucune description.'),
      h(
        'p',
        { class: 'muted' },
        `${t.slides.length} diapositive(s) : ${t.slides.map((s) => s.title || labelOf(SLIDE_TYPES, s.type)).join(' · ')}`,
      ),
    );
    onChange?.(t);
  };
  select.addEventListener('change', show);
  show();
  return h('div', { class: 'field' }, h('label', { class: 'field__label', for: id }, 'Modèle de présentation'), select, details);
}
