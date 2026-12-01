/** Météo d'un projet : tableau de bord (carte globale, dimensions, indicateurs, évolution, points d'attention) et édition. */
import { h, replace } from '../../core/dom.js';
import { toUserMessage } from '../../core/errors.js';
import { DIMENSIONS, STATUSES, WEATHER_STATES, compareWeather, computeGlobalStatus, labelOf } from '../../modules/weather/weather-model.js';
import { attentionPoints } from '../../modules/weather/weather-kpis.js';
import { alert } from '../components/alert.js';
import { button } from '../components/button.js';
import { field, selectField, textareaField } from '../components/governance-fields.js';
import { kpiCard, kpiGrid } from '../components/kpi-card.js';
import { table } from '../components/table.js';
import { dimensionCard, statusChip, statusIcon, statusLabel, weatherCard } from '../components/weather-card.js';
import { weatherTrendChart } from '../components/weather-trend-chart.js';
import { frDate, weatherNav, weatherProjectSelect } from '../components/weather-ui.js';
import { confirmDialog, dataError, loadingBlock } from './page-helpers.js';

const lines = (text) =>
  String(text ?? '')
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean);
const money = (minor) =>
  minor === null || minor === undefined ? '—' : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(minor / 100);
const pct = (v) => (v === null || v === undefined ? '—' : `${v} %`);

/** Indicateurs clés d'une météo (figés si validée). */
export function indicatorGrid(indicators, dimensions = []) {
  const tone = (code) =>
    ({ red: 'danger', amber: 'warning', green: 'neutral' })[dimensions.find((d) => d.code === code)?.status] ?? 'neutral';
  const i = indicators ?? {};
  return kpiGrid(
    [
      kpiCard({
        id: 'progress',
        label: 'Avancement',
        value: pct(i.progress?.value),
        hint: `Attendu : ${pct(i.progress?.expected)}`,
        tone: tone('planning'),
      }),
      kpiCard({
        id: 'budget',
        label: 'Budget consommé',
        value: pct(i.budget?.spentPercent),
        hint: `Engagé : ${pct(i.budget?.committedPercent)} · Prévu : ${money(i.budget?.planned)}`,
        tone: tone('budget'),
      }),
      kpiCard({
        id: 'deadline',
        label: 'Échéance',
        value: frDate(i.schedule?.plannedEnd),
        hint:
          i.schedule?.daysOverdue > 0
            ? `Dépassée de ${i.schedule.daysOverdue} j`
            : Number.isFinite(i.schedule?.daysToEnd)
              ? `Dans ${i.schedule.daysToEnd} j`
              : '',
        tone: tone('planning'),
      }),
      kpiCard({
        id: 'risks',
        label: 'Risques ouverts',
        value: i.risks?.open ?? 0,
        hint: `${i.risks?.critical ?? 0} critique(s)`,
        tone: tone('risks'),
      }),
      kpiCard({
        id: 'decisions',
        label: 'Décisions en attente',
        value: i.decisions?.pending ?? 0,
        hint: i.decisions?.pending ? `La plus ancienne : ${i.decisions.oldestDays} j` : '',
        tone: tone('decisions'),
      }),
      kpiCard({
        id: 'actions',
        label: 'Actions en retard',
        value: i.actions?.overdue ?? 0,
        hint: `${i.schedule?.lateTasks ?? 0} tâche(s) en retard`,
        tone: tone('risks'),
      }),
    ],
    'Indicateurs clés',
  );
}

const listTable = (caption, empty, items, directory) =>
  table({
    caption,
    emptyText: empty,
    columns: [
      { key: 'text', label: 'Élément' },
      { key: 'owner', label: 'Responsable', render: (i) => directory.people.find((p) => p.id === i.ownerId)?.displayName ?? '—' },
      { key: 'dueDate', label: 'Échéance', render: (i) => frDate(i.dueDate) },
    ],
    rows: items,
  });

// --- Tableau de bord ----------------------------------------------------------------------------------------------------------------
export function createProjectWeatherPage({ comm, weather, auth, router, contextual = null }) {
  return function render(ctx = { params: {} }) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const state = { projectId: ctx.params?.projectId ?? null };
    const root = h('div', { class: 'stack' }, h('h1', {}, 'Météo du projet'), host);

    async function load() {
      try {
        const directory = await comm.communications.directory();
        if (!directory.projects.length)
          return replace(host, alert({ level: 'info', message: 'Aucun projet visible : créez d’abord un projet.' }));
        state.projectId = directory.projects.some((p) => p.id === state.projectId) ? state.projectId : directory.projects[0].id;
        const [current, validated, series] = await Promise.all([
          weather.weather.current(state.projectId),
          weather.weather.latestValidated(state.projectId),
          weather.history.series(state.projectId, { includeDrafts: false }),
        ]);
        const shown = current ?? null;
        const previous = shown?.previousWeatherId ? await weather.weather.get(shown.previousWeatherId).catch(() => null) : null;
        const comparison = shown ? compareWeather(shown, previous) : null;
        const attention = shown ? attentionPoints(shown.dimensions) : [];
        const canWrite = auth.can('weather.create');
        replace(
          host,
          weatherProjectSelect({ projects: directory.projects, value: state.projectId, onChange: (id) => router.navigate(`/meteo/${id}`) }),
          weatherNav(`/meteo/${state.projectId}`, state.projectId),
          h(
            'div',
            { class: 'toolbar' },
            canWrite
              ? h(
                  'a',
                  { class: 'btn btn--primary', href: `#/meteo/${state.projectId}/nouvelle`, 'data-action': 'new-weather' },
                  shown ? 'Mettre à jour la météo' : 'Créer la météo',
                )
              : null,
            canWrite && shown?.state === 'draft'
              ? h(
                  'a',
                  { class: 'btn btn--secondary', href: `#/meteo/${state.projectId}/${shown.id}/modifier`, 'data-action': 'edit-weather' },
                  'Modifier le brouillon',
                )
              : null,
            shown ? contextual?.('weather', shown.id, `Météo ${shown.period.label}`, state.projectId) : null,
          ),
          shown?.state === 'draft'
            ? alert({ level: 'warning', message: 'Cette météo est un brouillon : elle n’est pas encore validée.' })
            : null,
          weatherCard({ weather: shown, previous }),
          shown
            ? h(
                'section',
                { class: 'stack' },
                h('h2', {}, 'Dimensions'),
                h('div', { class: 'weather-grid', 'data-role': 'dimension-cards' }, ...shown.dimensions.map((d) => dimensionCard(d))),
              )
            : null,
          shown
            ? h('section', { class: 'stack' }, h('h2', {}, 'Indicateurs clés'), indicatorGrid(shown.indicators, shown.dimensions))
            : null,
          h(
            'section',
            { class: 'stack' },
            h('h2', {}, 'Évolution'),
            weatherTrendChart({ series, onOpen: (id) => router.navigate(`/meteo/${state.projectId}/historique#${id}`) }),
          ),
          shown
            ? h(
                'section',
                { class: 'stack' },
                h('h2', {}, 'Comparaison avec la période précédente'),
                comparison.hasPrevious
                  ? table({
                      caption: `Comparaison avec ${previous.period.label || previous.period.end}`,
                      emptyText: '',
                      columns: [
                        { key: 'label', label: 'Élément' },
                        { key: 'from', label: 'Avant', render: (r) => (r.from === null ? '—' : r.from) },
                        { key: 'to', label: 'Maintenant', render: (r) => (r.to === null ? '—' : r.to) },
                        {
                          key: 'delta',
                          label: 'Écart',
                          render: (r) => (r.delta === null ? '—' : r.delta > 0 ? `+${r.delta}` : String(r.delta)),
                        },
                      ],
                      rows: [
                        {
                          label: 'Statut global',
                          from: statusLabel(comparison.global.from),
                          to: statusLabel(comparison.global.to),
                          delta: null,
                        },
                        ...comparison.dimensions
                          .filter((d) => d.changed)
                          .map((d) => ({
                            label: labelOf(DIMENSIONS, d.code),
                            from: statusLabel(d.from),
                            to: statusLabel(d.to),
                            delta: null,
                          })),
                        ...comparison.indicators.filter((x) => x.delta !== null && x.delta !== 0),
                      ],
                    })
                  : h('p', { class: 'muted' }, 'Pas de période précédente validée : aucune comparaison.'),
              )
            : null,
          shown
            ? h(
                'div',
                { class: 'grid-2' },
                h(
                  'section',
                  { class: 'stack' },
                  h('h2', {}, 'Points d’attention'),
                  table({
                    caption: 'Points d’attention',
                    emptyText: 'Aucun point d’attention : toutes les dimensions sont vertes.',
                    columns: [
                      {
                        key: 'code',
                        label: 'Dimension',
                        render: (p) => h('span', {}, statusIcon(p.status, 16), ` ${labelOf(DIMENSIONS, p.code)}`),
                      },
                      { key: 'status', label: 'Statut', render: (p) => statusLabel(p.status) },
                      { key: 'text', label: 'Détail' },
                    ],
                    rows: attention,
                  }),
                ),
                h(
                  'section',
                  { class: 'stack' },
                  h('h2', {}, 'Décisions demandées'),
                  listTable('Décisions demandées', 'Aucune décision demandée.', shown.decisionsRequested, directory),
                ),
              )
            : null,
          shown
            ? h(
                'section',
                { class: 'stack' },
                h('h2', {}, 'Prochaines étapes'),
                listTable('Prochaines étapes', 'Aucune étape définie.', shown.nextSteps, directory),
              )
            : null,
          shown?.summary ? h('section', { class: 'stack' }, h('h2', {}, 'Commentaire de direction'), h('p', {}, shown.summary)) : null,
          shown
            ? h(
                'p',
                { class: 'muted' },
                `${labelOf(WEATHER_STATES, shown.state)} · mise à jour le ${frDate(shown.updatedAt)}${shown.approvedAt ? ` · validée le ${frDate(shown.approvedAt)}` : ''}`,
              )
            : null,
          validated && shown?.id !== validated.id
            ? h(
                'p',
                { class: 'muted' },
                `Dernière météo validée : ${validated.period.label || validated.period.end} (${statusLabel(validated.globalStatus)}).`,
              )
            : null,
        );
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }
    load();
    return root;
  };
}

// --- Édition -------------------------------------------------------------------------------------------------------------------------
export function createWeatherEditPage({ comm, weather, auth, notifier, router, onDataChanged, mode }) {
  return function render(ctx) {
    const host = h('div', { class: 'stack' }, loadingBlock());
    const editing = mode === 'edit';
    const projectId = ctx.params.projectId;
    const notify = (level, message) => notifier.notify({ level, message });
    const root = h('div', { class: 'stack' }, h('h1', {}, editing ? 'Modifier la météo' : 'Nouvelle météo'), host);

    async function load() {
      try {
        const [directory, current, evaluated] = await Promise.all([
          comm.communications.directory(),
          editing ? weather.weather.get(ctx.params.weatherId) : null,
          weather.weather.evaluate(projectId),
        ]);
        paint(directory, current, evaluated);
      } catch (error) {
        replace(host, dataError(error, { onOpenLocation: () => router.navigate('/parametres/emplacement') }));
      }
    }

    function paint(directory, current, evaluated) {
      const people = directory.people.map((p) => ({ value: p.id, label: p.displayName }));
      const base = current ?? {
        dimensions: evaluated.dimensions,
        period: {},
        risks: evaluated.indicators.risks.top.map((r) => ({ ...r, mitigation: '' })),
        decisionsRequested: [],
        nextSteps: [],
        globalOverride: null,
        summary: '',
        keyMessage: '',
      };
      const indicators = current?.indicators ?? evaluated.indicators;
      const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
      const globalBox = h('p', { 'data-role': 'global-status', 'aria-live': 'polite' });
      const readOnly = current?.state === 'validated';
      const form = h('form', { class: 'stack', novalidate: true, 'aria-label': editing ? 'Modifier la météo' : 'Nouvelle météo' });

      const dimensionBlock = (d) => {
        const stored = base.dimensions.find((x) => x.code === d.code) ?? d;
        const label = labelOf(DIMENSIONS, d.code);
        const computed = evaluated.dimensions.find((x) => x.code === d.code);
        const reasons = computed?.reasons?.length
          ? computed.reasons.join(' ')
          : computed?.computedStatus === null
            ? 'Saisie manuelle : aucune donnée ne permet de calculer ce statut.'
            : 'Aucun écart relevé par le calcul.';
        return h(
          'fieldset',
          { class: 'field weather-edit__dimension', 'data-dimension': d.code },
          h(
            'legend',
            { class: 'field__label' },
            label,
            ' ',
            h(
              'span',
              { class: 'muted' },
              computed?.computedStatus ? `(calcul : ${statusLabel(computed.computedStatus)})` : '(saisie manuelle)',
            ),
          ),
          h('p', { class: 'muted' }, reasons),
          selectField({
            label: `Statut — ${label}`,
            name: `status.${d.code}`,
            options: STATUSES.map((s) => ({ value: s.code, label: s.label })),
            value: stored.status,
          }),
          textareaField({
            label: `Justification — ${label}`,
            name: `justification.${d.code}`,
            value: stored.justification ?? '',
            rows: 2,
            hint: 'Obligatoire pour tout statut non vert et pour tout écart avec le calcul.',
          }),
        );
      };
      const read = () => {
        const el = form.elements;
        return DIMENSIONS.map((d) => ({
          code: d.code,
          status: el[`status.${d.code}`].value,
          justification: el[`justification.${d.code}`].value,
        }));
      };
      const refreshGlobal = () => {
        const computed = computeGlobalStatus(read(), evaluated.settings.globalRule);
        replace(globalBox, h('strong', {}, 'Statut global calculé : '), statusChip(computed.status), ` ${computed.reason}`);
        return computed;
      };
      const risksBox = h(
        'fieldset',
        { class: 'field' },
        h('legend', { class: 'field__label' }, 'Risques majeurs et plans d’action'),
        ...(base.risks.length
          ? base.risks.map((r, i) =>
              field({
                label: `Plan d’action — ${r.title} (criticité ${r.criticality ?? '—'})`,
                name: `mitigation.${i}`,
                value: r.mitigation ?? '',
                autocomplete: 'off',
              }),
            )
          : [h('p', { class: 'muted' }, 'Aucun risque ouvert.')]),
      );
      form.append(
        h(
          'p',
          { class: 'muted' },
          'Les statuts sont calculés à partir des données du projet ; vous pouvez les modifier en les justifiant.',
        ),
        indicatorGrid(indicators, base.dimensions),
        field({ label: 'Début de la période', name: 'start', type: 'date', value: base.period.start ?? '', required: true }),
        field({ label: 'Fin de la période', name: 'end', type: 'date', value: base.period.end ?? '', required: true }),
        field({ label: 'Libellé de la période (facultatif)', name: 'periodLabel', value: base.period.label ?? '', autocomplete: 'off' }),
        ...DIMENSIONS.map(dimensionBlock),
        globalBox,
        selectField({
          label: 'Dérogation au statut global (facultative)',
          name: 'overrideStatus',
          options: STATUSES.map((s) => ({ value: s.code, label: s.label })),
          empty: 'Aucune : appliquer le calcul',
          value: base.globalOverride?.status ?? '',
        }),
        textareaField({
          label: 'Justification de la dérogation',
          name: 'overrideJustification',
          value: base.globalOverride?.justification ?? '',
          rows: 2,
          hint: 'Obligatoire dès qu’une dérogation est choisie.',
        }),
        field({ label: 'Message clé', name: 'keyMessage', value: base.keyMessage ?? '', autocomplete: 'off' }),
        textareaField({ label: 'Commentaire de direction', name: 'summary', value: base.summary ?? '', rows: 3 }),
        textareaField({
          label: 'Décisions demandées (une par ligne : texte | AAAA-MM-JJ)',
          name: 'decisions',
          value: base.decisionsRequested.map((d) => `${d.text}${d.dueDate ? ` | ${d.dueDate}` : ''}`).join('\n'),
          rows: 3,
        }),
        textareaField({
          label: 'Prochaines étapes (une par ligne : texte | AAAA-MM-JJ)',
          name: 'nextSteps',
          value: base.nextSteps.map((d) => `${d.text}${d.dueDate ? ` | ${d.dueDate}` : ''}`).join('\n'),
          rows: 3,
        }),
        selectField({
          label: 'Responsable des décisions et étapes saisies',
          name: 'ownerId',
          options: people,
          empty: '—',
          value: directory.me.resourceId ?? '',
        }),
        risksBox,
        error,
      );
      form.addEventListener('change', refreshGlobal);
      form.addEventListener('input', refreshGlobal);
      refreshGlobal();

      const collect = () => {
        const el = form.elements;
        const parse = (text, previous) =>
          lines(text).map((line) => {
            const [t, due] = line.split('|').map((x) => x.trim());
            const old = previous.find((p) => p.text === t);
            return { ...(old ? { id: old.id } : {}), text: t, ownerId: old?.ownerId ?? (el.ownerId.value || null), dueDate: due || null };
          });
        return {
          dimensions: read(),
          globalOverride: el.overrideStatus.value
            ? { status: el.overrideStatus.value, justification: el.overrideJustification.value }
            : null,
          keyMessage: el.keyMessage.value,
          summary: el.summary.value,
          decisionsRequested: parse(el.decisions.value, base.decisionsRequested),
          nextSteps: parse(el.nextSteps.value, base.nextSteps),
          risks: base.risks.map((r, i) => ({ ...r, mitigation: el[`mitigation.${i}`]?.value ?? '' })),
        };
      };
      const run = async (task, success, after) => {
        error.hidden = true;
        try {
          const result = await task();
          notify('success', success);
          onDataChanged?.();
          after(result);
        } catch (e) {
          error.textContent = toUserMessage(e);
          error.hidden = false;
          error.scrollIntoView?.({ block: 'nearest' });
        }
      };
      const save = () =>
        run(
          async () => {
            const input = collect();
            if (editing) return weather.weather.update(current.id, input);
            const el = form.elements;
            return weather.weather.create({
              projectId,
              period: { start: el.start.value, end: el.end.value, label: el.periodLabel.value },
              ...input,
            });
          },
          'Météo enregistrée.',
          (w) => router.navigate(`/meteo/${projectId}/${w.id}/modifier`),
        );
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        save();
      });
      const actions = h(
        'div',
        { class: 'toolbar' },
        readOnly
          ? null
          : button({ label: 'Enregistrer le brouillon', variant: 'primary', type: 'submit', attrs: { 'data-action': 'save-weather' } }),
        editing && !readOnly
          ? button({
              label: 'Actualiser les indicateurs',
              onClick: () =>
                run(
                  () => weather.weather.refresh(current.id, { applyComputed: false }),
                  'Indicateurs actualisés : les statuts choisis sont conservés.',
                  () => load(),
                ),
              attrs: { 'data-action': 'refresh-weather' },
            })
          : null,
        editing && !readOnly && auth.can('weather.validate')
          ? button({
              label: 'Valider la météo',
              attrs: { 'data-action': 'validate-weather' },
              onClick: () =>
                confirmDialog({
                  title: 'Valider la météo',
                  message: 'Une météo validée est figée (indicateurs compris). Enregistrez d’abord vos modifications. Valider maintenant ?',
                  confirmLabel: 'Valider',
                  onConfirm: async () => {
                    await weather.weather.validate(current.id);
                    notify('success', 'Météo validée.');
                    onDataChanged?.();
                    router.navigate(`/meteo/${projectId}`);
                  },
                }),
            })
          : null,
        button({
          label: 'Annuler',
          variant: 'ghost',
          onClick: () => router.navigate(`/meteo/${projectId}`),
          attrs: { 'data-action': 'cancel' },
        }),
      );
      form.append(actions);
      if (readOnly) form.querySelectorAll('input, select, textarea').forEach((x) => (x.disabled = true));
      replace(
        host,
        weatherNav(`/meteo/${projectId}`, projectId),
        readOnly
          ? alert({
              level: 'info',
              message: 'Cette météo est validée : elle n’est plus modifiable. Créez la météo de la période suivante.',
            })
          : null,
        form,
      );
    }
    load();
    return root;
  };
}
