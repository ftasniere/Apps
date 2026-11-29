/** Présentation PowerPoint : choix du modèle, de la période et des sections, prévisualisation, génération, journal des générations. */
import { h, replace, uniqueId } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { SLIDE_TYPES } from '../../modules/reports/pptx-deck.js';
import { labelOf } from '../../modules/weather/weather-model.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { openGenerationModal } from '../components/pptx-generation-modal.js';
import { pptxPreview } from '../components/pptx-preview.js';
import { pptxTemplatePicker } from '../components/pptx-template-picker.js';
import { table } from '../components/table.js';
import { frDate, weatherNav, weatherProjectSelect } from '../components/weather-ui.js';
import { dataError, formatDateTime, loadingBlock } from './page-helpers.js';

export function createWeatherPresentationPage({ comm, weather, auth, notifier, router, canSaveToOneDrive, onDataChanged }) {
  return function render(ctx) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const projectId = ctx.params.projectId;
    const notify = (level, message) => notifier.notify({ level, message });
    const state = { weatherId: null, template: null, sections: null };

    async function load() {
      try {
        const [directory, weathers, templates, generations] = await Promise.all([
          comm.communications.directory(),
          weather.weather.list(projectId),
          weather.templates.list({ activeOnly: true }),
          weather.presentations.history(projectId),
        ]);
        if (!weathers.length)
          return replace(
            host,
            weatherProjectSelect({
              projects: directory.projects,
              value: projectId,
              onChange: (id) => router.navigate(`/meteo/${id}/presentation`),
            }),
            weatherNav(`/meteo/${projectId}/presentation`, projectId),
            alert({ level: 'info', message: 'Ce projet n’a pas encore de météo : créez-en une avant de générer la présentation.' }),
          );
        state.weatherId = weathers.some((w) => w.id === state.weatherId) ? state.weatherId : weathers[0].id;
        const canGenerate = auth.can('weather.generate');
        const preview = h('div', { 'data-role': 'preview-host' });
        const weatherId = uniqueId('pw');
        const weatherSelect = h(
          'select',
          { class: 'input', id: weatherId, name: 'weatherId', onChange: () => ((state.weatherId = weatherSelect.value), refresh()) },
          ...weathers.map((w) =>
            h(
              'option',
              { value: w.id, selected: w.id === state.weatherId },
              `${w.period.label || `${frDate(w.period.start)} – ${frDate(w.period.end)}`}${w.state === 'draft' ? ' (brouillon)' : ''}`,
            ),
          ),
        );
        const sectionsHost = h('fieldset', { class: 'field' });
        const picker = pptxTemplatePicker({
          templates,
          value: state.template?.id ?? templates[0]?.id,
          onChange: (t) => {
            state.template = t;
            state.sections = t.slides.filter((s) => s.enabled !== false).map((s) => s.id);
            paintSections();
            refresh();
          },
        });
        function paintSections() {
          const t = state.template;
          replace(
            sectionsHost,
            h('legend', { class: 'field__label' }, 'Sections à inclure'),
            ...t.slides
              .filter((s) => s.enabled !== false)
              .map((s) =>
                h(
                  'label',
                  { class: 'checkbox' },
                  h('input', {
                    type: 'checkbox',
                    name: `section.${s.id}`,
                    checked: state.sections.includes(s.id),
                    onChange: (e) => {
                      state.sections = e.target.checked ? [...state.sections, s.id] : state.sections.filter((x) => x !== s.id);
                      refresh();
                    },
                  }),
                  ` ${s.title || labelOf(SLIDE_TYPES, s.type)}`,
                ),
              ),
          );
        }
        const options = () => ({ projectId, weatherId: state.weatherId, templateId: state.template.id, sections: state.sections });
        async function refresh() {
          if (!canGenerate || !state.template) return;
          try {
            const p = await weather.presentations.preview(options());
            replace(
              preview,
              pptxPreview({
                ...p,
                slideTitles: Object.fromEntries(state.template.slides.map((s) => [s.id, s.title || labelOf(SLIDE_TYPES, s.type)])),
              }),
            );
          } catch (error) {
            replace(preview, alert({ level: 'error', message: toUserMessage(error) }));
          }
        }
        replace(
          host,
          weatherProjectSelect({
            projects: directory.projects,
            value: projectId,
            onChange: (id) => router.navigate(`/meteo/${id}/presentation`),
          }),
          weatherNav(`/meteo/${projectId}/presentation`, projectId),
          canGenerate
            ? null
            : alert({ level: 'info', message: 'La génération d’une présentation est réservée aux Gestionnaires et aux Administrateurs.' }),
          h('div', { class: 'field' }, h('label', { class: 'field__label', for: weatherId }, 'Météo (période)'), weatherSelect),
          picker,
          sectionsHost,
          h(
            'div',
            { class: 'toolbar' },
            canGenerate
              ? button({
                  label: 'Générer le PowerPoint',
                  variant: 'primary',
                  attrs: { 'data-action': 'generate-pptx' },
                  onClick: () =>
                    openGenerationModal({
                      presentations: weather.presentations,
                      options: options(),
                      canSaveToOneDrive,
                      summary: `Modèle « ${state.template.name} », ${state.sections.length} section(s) sélectionnée(s).`,
                      onDone: () => {
                        onDataChanged?.();
                        notify('success', 'Présentation générée.');
                        load();
                      },
                    }),
                })
              : null,
          ),
          h('section', { class: 'stack' }, h('h2', {}, 'Prévisualisation'), preview),
          h(
            'section',
            { class: 'stack' },
            h('h2', {}, 'Générations précédentes'),
            table({
              caption: 'Journal des générations',
              emptyText: 'Aucune présentation générée pour ce projet.',
              columns: [
                { key: 'at', label: 'Date', render: (g) => formatDateTime(g.at) },
                { key: 'fileName', label: 'Fichier' },
                { key: 'templateName', label: 'Modèle' },
                { key: 'slideCount', label: 'Diapositives' },
                {
                  key: 'mode',
                  label: 'Livraison',
                  render: (g) =>
                    ({ download: 'Téléchargement', onedrive: 'OneDrive', both: 'Téléchargement et OneDrive' })[g.mode] ?? g.mode,
                },
                { key: 'savedPath', label: 'Emplacement', render: (g) => g.savedPath ?? '—' },
                { key: 'status', label: 'Résultat', render: (g) => (g.status === 'succeeded' ? 'Réussie' : `Échec : ${g.error}`) },
              ],
              rows: generations,
            }),
          ),
        );
        if (templates.length) {
          state.template ??= templates[0];
          state.sections ??= state.template.slides.filter((s) => s.enabled !== false).map((s) => s.id);
          paintSections();
          refresh();
        }
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    load();
    return h('div', { class: 'stack' }, h('h1', {}, 'Présentation PowerPoint'), host);
  };
}
