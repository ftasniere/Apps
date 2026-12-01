/**
 * Service « météo projet » : évaluation à partir des données réelles, création, modification, dérogation, validation.
 * Règles : un statut non vert est justifié ; un écart avec le calcul est justifié ; une dérogation du statut global est justifiée ;
 * une météo validée est figée (indicateurs compris) ; l'historique est conservé ; le projet n'est JAMAIS modifié.
 */
import { newId } from '../../core/ids.js';
import { isIsoDate } from '../governance/risk-model.js';
import {
  DIMENSIONS,
  LIMITS,
  compareWeather,
  computeGlobalStatus,
  isStatus,
  labelOf,
  periodKey,
  STATUSES,
  trendOf,
} from './weather-model.js';
import { evaluateDimension, resolveSettings, validateSettings } from './weather-rules.js';
import { computeIndicators } from './weather-kpis.js';
import { invalid, notFound, rule } from './weather-context.js';

const text = (v) => String(v ?? '').trim();
const FIELDS = [
  'period',
  'dimensions',
  'globalOverride',
  'summary',
  'keyMessage',
  'decisionsRequested',
  'nextSteps',
  'risks',
  'customFields',
];
const pick = (input = {}) => Object.fromEntries(FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, input[k]]));

/** @param {object} ctx @param {{ repo: object, gather: (projectId: string) => Promise<object>, customFields?: object }} deps */
export function createWeatherService(ctx, { repo, gather, customFields }) {
  const { auth, me } = ctx;

  async function settings() {
    const { weatherSettings } = await repo.snapshot();
    return resolveSettings(weatherSettings.find((s) => s.id === 'weather'));
  }
  async function load(id) {
    const { weathers } = await repo.snapshot();
    const found = weathers.find((w) => w.id === id);
    if (!found) throw notFound('Météo');
    try {
      await ctx.project(found.projectId);
    } catch {
      throw notFound('Météo');
    }
    return ctx.clone(found);
  }
  const resourceIds = async () => new Set((await ctx.resources()).map((r) => r.id));

  /** Dernière météo VALIDÉE d'un projet dont la période se termine avant `before` (la précédente à comparer). */
  async function previousOf(projectId, before = null) {
    const { weathers } = await repo.snapshot();
    return (
      weathers
        .filter((w) => w.projectId === projectId && w.state === 'validated' && (!before || w.period.end < before))
        .sort((a, b) => b.period.end.localeCompare(a.period.end))[0] ?? null
    );
  }

  /** Évaluation « à blanc » : indicateurs, statuts proposés, statut global proposé, comparaison. Aucune écriture. */
  async function evaluate(projectId, { periodEnd = null } = {}) {
    auth.assertCan('weather.read');
    await ctx.project(projectId);
    const [cfg, data] = await Promise.all([settings(), gather(projectId)]);
    const indicators = computeIndicators(data, { today: ctx.today(), thresholds: cfg.thresholds });
    const dimensions = DIMENSIONS.map((d) => {
      const ev = evaluateDimension(d.code, indicators, cfg.thresholds);
      return {
        code: d.code,
        computedStatus: ev?.status ?? null,
        status: ev?.status ?? 'green',
        reasons: ev?.reasons ?? [],
        justification: '',
      };
    });
    const global = computeGlobalStatus(dimensions, cfg.globalRule);
    const previous = await previousOf(projectId, periodEnd);
    const draft = { globalStatus: global.status, dimensions, indicators };
    return { indicators, dimensions, global, previous, comparison: compareWeather(draft, previous), settings: cfg };
  }

  /** Construit et valide la partie « saisie » d'une météo à partir de l'évaluation et des choix de la personne. */
  function assemble(input, evaluated, previous) {
    const errors = {};
    const chosen = new Map((input.dimensions ?? []).map((d) => [d.code, d]));
    const dimensions = evaluated.dimensions.map((base) => {
      const c = chosen.get(base.code) ?? {};
      const status = c.status ?? base.status;
      const justification = text(c.justification);
      if (!isStatus(status)) errors[`dimensions.${base.code}`] = `Statut inconnu pour « ${labelOf(DIMENSIONS, base.code)} ».`;
      else if (status !== 'green' && !justification)
        errors[`dimensions.${base.code}`] =
          `Une justification est obligatoire pour « ${labelOf(DIMENSIONS, base.code)} » (${labelOf(STATUSES, status).toLowerCase()}).`;
      else if (base.computedStatus && status !== base.computedStatus && !justification)
        errors[`dimensions.${base.code}`] = `Un écart avec le calcul pour « ${labelOf(DIMENSIONS, base.code)} » doit être justifié.`;
      if (justification.length > LIMITS.text)
        errors[`dimensions.${base.code}`] = `La justification ne doit pas dépasser ${LIMITS.text} caractères.`;
      const before = previous?.dimensions.find((p) => p.code === base.code)?.status ?? null;
      return {
        code: base.code,
        status,
        computedStatus: base.computedStatus,
        reasons: base.reasons,
        justification,
        trend: trendOf(before, status),
      };
    });
    const global = computeGlobalStatus(dimensions, evaluated.settings.globalRule);
    let override = null;
    if (input.globalOverride) {
      const o = input.globalOverride;
      if (!isStatus(o.status)) errors.globalOverride = 'Statut global inconnu.';
      else if (o.status !== global.status) {
        if (!text(o.justification)) errors.globalOverride = 'Une dérogation du statut global exige une justification.';
        override = { status: o.status, justification: text(o.justification) };
      }
    }
    for (const key of ['summary', 'keyMessage'])
      if (text(input[key]).length > LIMITS.text) errors[key] = `Le texte ne doit pas dépasser ${LIMITS.text} caractères.`;
    const list = (key, label) => {
      const items = input[key] ?? [];
      if (!Array.isArray(items) || items.length > LIMITS.items) return void (errors[key] = `${label} : au plus ${LIMITS.items} éléments.`);
      items.forEach((it, i) => {
        if (!text(it.text)) errors[`${key}.${i}.text`] = `${label} : le texte est obligatoire.`;
        else if (it.text.length > LIMITS.itemText) errors[`${key}.${i}.text`] = `${label} : ${LIMITS.itemText} caractères au plus.`;
        if (it.dueDate && !isIsoDate(it.dueDate)) errors[`${key}.${i}.dueDate`] = `${label} : échéance invalide.`;
        if (it.ownerId && !evaluated.resourceIds.has(it.ownerId)) errors[`${key}.${i}.ownerId`] = `${label} : responsable introuvable.`;
      });
    };
    list('decisionsRequested', 'Décisions demandées');
    list('nextSteps', 'Prochaines étapes');
    const withIds = (items) =>
      (items ?? []).map((it) => ({
        id: it.id ?? newId('wit', { now: ctx.now() }),
        text: text(it.text),
        ownerId: it.ownerId ?? null,
        dueDate: it.dueDate ?? null,
      }));
    const risks = (input.risks ?? evaluated.indicators.risks.top.map((r) => ({ ...r, mitigation: '' })))
      .slice(0, LIMITS.risks)
      .map((r) => ({ id: r.id, title: r.title, criticality: r.criticality ?? null, mitigation: text(r.mitigation) }));
    return {
      errors,
      value: {
        dimensions,
        computedGlobalStatus: global.status,
        globalReason: global.reason,
        globalOverride: override,
        globalStatus: override?.status ?? global.status,
        globalTrend: trendOf(previous?.globalStatus ?? null, override?.status ?? global.status),
        summary: text(input.summary),
        keyMessage: text(input.keyMessage),
        decisionsRequested: withIds(input.decisionsRequested),
        nextSteps: withIds(input.nextSteps),
        risks,
        indicators: evaluated.indicators,
        previousWeatherId: previous?.id ?? null,
      },
    };
  }
  const checkPeriod = (period) => {
    const errors = {};
    if (!isIsoDate(period?.start) || !isIsoDate(period?.end)) errors.period = 'La période (début et fin, AAAA-MM-JJ) est obligatoire.';
    else if (period.start > period.end) errors.period = 'Le début de la période doit précéder sa fin.';
    return errors;
  };

  const service = {
    settings,
    evaluate,
    get: load,
    async list(projectId) {
      auth.assertCan('weather.read');
      await ctx.project(projectId);
      const { weathers } = await repo.snapshot();
      return ctx
        .clone(weathers.filter((w) => w.projectId === projectId))
        .sort((a, b) => b.period.end.localeCompare(a.period.end) || b.createdAt.localeCompare(a.createdAt));
    },
    /** Météo courante : la plus récente (brouillon ou validée) ; `null` si le projet n'en a pas. */
    async current(projectId) {
      return (await service.list(projectId))[0] ?? null;
    },
    /** Dernière météo validée : référence de comparaison et de la carte du projet. */
    latestValidated: (projectId, before = null) => previousOf(projectId, before),

    async create(input) {
      auth.assertCan('weather.create');
      const project = await ctx.project(input.projectId);
      const periodErrors = checkPeriod(input.period);
      if (Object.keys(periodErrors).length) throw invalid(periodErrors, 'La météo contient des erreurs : ');
      const { weathers } = await repo.snapshot();
      if (weathers.some((w) => w.projectId === project.id && periodKey(w.period) === periodKey(input.period)))
        throw invalid(
          { period: 'Une météo existe déjà pour cette période : modifiez-la ou choisissez une autre période.' },
          'La météo contient des erreurs : ',
        );
      const [evaluated, ids] = await Promise.all([evaluate(project.id, { periodEnd: input.period.end }), resourceIds()]);
      const fields = pick(input);
      if (customFields) fields.customFields = await customFields.prepare('weather', fields.customFields, { entityValues: fields });
      const { errors, value } = assemble(fields, { ...evaluated, resourceIds: ids }, evaluated.previous);
      if (Object.keys(errors).length) throw invalid(errors, 'La météo contient des erreurs : ');
      let created;
      await repo.transact(
        (draft, { stamp, actor }) => {
          created = {
            id: newId('wth', { now: ctx.now() }),
            projectId: project.id,
            period: { start: input.period.start, end: input.period.end, label: text(input.period.label) },
            state: 'draft',
            ...value,
            customFields: fields.customFields ?? {},
            createdBy: actor,
            createdAt: stamp,
            updatedBy: actor,
            updatedAt: stamp,
            approvedBy: null,
            approvedAt: null,
            audit: [{ at: stamp, actorId: actor, action: 'weather.create' }],
          };
          draft.weathers.push(created);
        },
        { permission: 'weather.create' },
      );
      await ctx.log('weather.create', created, {
        objectType: 'weather',
        newValue: { period: created.period, globalStatus: created.globalStatus },
      });
      if (created.globalOverride)
        await ctx.log('weather.override', created, {
          objectType: 'weather',
          reason: created.globalOverride.justification,
          newValue: { from: created.computedGlobalStatus, to: created.globalStatus },
        });
      return created;
    },

    /** Modification d'un BROUILLON : les choix sont réévalués (justifications, dérogation) sur les indicateurs enregistrés. */
    async update(id, patch) {
      auth.assertCan('weather.update');
      const current = await load(id);
      if (current.state !== 'draft') throw rule('Une météo validée n’est plus modifiable : créez la météo de la période suivante.');
      const ids = await resourceIds();
      const cfg = await settings();
      const previous = current.previousWeatherId ? await load(current.previousWeatherId).catch(() => null) : null;
      const merged = {
        dimensions: current.dimensions.map((d) => {
          const edited = (patch.dimensions ?? []).find((x) => x.code === d.code);
          return { ...d, ...(edited ?? {}) };
        }),
        globalOverride: patch.globalOverride === undefined ? current.globalOverride : patch.globalOverride,
        summary: patch.summary ?? current.summary,
        keyMessage: patch.keyMessage ?? current.keyMessage,
        decisionsRequested: patch.decisionsRequested ?? current.decisionsRequested,
        nextSteps: patch.nextSteps ?? current.nextSteps,
        risks: patch.risks ?? current.risks,
      };
      const evaluated = {
        indicators: current.indicators,
        dimensions: current.dimensions.map((d) => ({ ...d })),
        settings: cfg,
        resourceIds: ids,
      };
      const { errors, value } = assemble(merged, evaluated, previous);
      if (Object.keys(errors).length) throw invalid(errors, 'La météo contient des erreurs : ');
      const changes = pick(patch);
      if (customFields && changes.customFields !== undefined)
        changes.customFields = await customFields.prepare('weather', changes.customFields, {
          entityValues: { ...current, ...changes },
          previous: current.customFields,
        });
      const { after } = await ctx.mutate(
        repo,
        'weathers',
        id,
        (w) => {
          return { ...w, ...value, customFields: changes.customFields ?? w.customFields };
        },
        { permission: 'weather.update', action: 'weather.update' },
      );
      await ctx.log('weather.update', after, {
        objectType: 'weather',
        newValue: { fields: Object.keys(patch), globalStatus: after.globalStatus },
      });
      if (after.globalOverride && JSON.stringify(after.globalOverride) !== JSON.stringify(current.globalOverride))
        await ctx.log('weather.override', after, {
          objectType: 'weather',
          reason: after.globalOverride.justification,
          newValue: { from: after.computedGlobalStatus, to: after.globalStatus },
        });
      return after;
    },

    /**
     * Relit les données du projet : met à jour les indicateurs et les statuts PROPOSÉS ; les statuts choisis sont conservés
     * (sauf `applyComputed: true` qui reprend le calcul pour les dimensions sans justification).
     */
    async refresh(id, { applyComputed = false } = {}) {
      auth.assertCan('weather.update');
      const current = await load(id);
      if (current.state !== 'draft') throw rule('Une météo validée est figée : ses indicateurs ne sont plus actualisés.');
      const evaluated = await evaluate(current.projectId, { periodEnd: current.period.end });
      const cfg = evaluated.settings;
      const dimensions = current.dimensions.map((d) => {
        const fresh = evaluated.dimensions.find((x) => x.code === d.code);
        const follow = applyComputed && fresh.computedStatus && !d.justification;
        return { ...d, computedStatus: fresh.computedStatus, reasons: fresh.reasons, status: follow ? fresh.computedStatus : d.status };
      });
      const global = computeGlobalStatus(dimensions, cfg.globalRule);
      const previous = current.previousWeatherId ? await load(current.previousWeatherId).catch(() => null) : null;
      const override = current.globalOverride && current.globalOverride.status !== global.status ? current.globalOverride : null;
      const { after } = await ctx.mutate(
        repo,
        'weathers',
        id,
        (w) => ({
          ...w,
          dimensions: dimensions.map((d) => ({
            ...d,
            trend: trendOf(previous?.dimensions.find((p) => p.code === d.code)?.status ?? null, d.status),
          })),
          indicators: evaluated.indicators,
          computedGlobalStatus: global.status,
          globalReason: global.reason,
          globalOverride: override,
          globalStatus: override?.status ?? global.status,
          globalTrend: trendOf(previous?.globalStatus ?? null, override?.status ?? global.status),
        }),
        { permission: 'weather.update', action: 'weather.update' },
      );
      await ctx.log('weather.update', after, { objectType: 'weather', newValue: { refreshed: true, applyComputed } });
      return after;
    },

    /** Validation : fige la météo et ses indicateurs. Tout statut non vert doit être justifié (revérifié ici). */
    async validate(id) {
      auth.assertCan('weather.validate');
      const current = await load(id);
      if (current.state !== 'draft') throw rule('Cette météo est déjà validée.');
      const missing = current.dimensions.filter((d) => d.status !== 'green' && !text(d.justification));
      if (missing.length)
        throw invalid(
          Object.fromEntries(
            missing.map((d) => [`dimensions.${d.code}`, `Justification manquante pour « ${labelOf(DIMENSIONS, d.code)} ».`]),
          ),
          'La météo ne peut pas être validée : ',
        );
      if (current.globalOverride && !text(current.globalOverride.justification))
        throw invalid({ globalOverride: 'Justification de la dérogation manquante.' }, 'La météo ne peut pas être validée : ');
      const who = me();
      const { after } = await ctx.mutate(
        repo,
        'weathers',
        id,
        (w, { stamp }) => ({ ...w, state: 'validated', approvedBy: who.id, approvedAt: stamp }),
        {
          permission: 'weather.validate',
          action: 'weather.validate',
        },
      );
      await ctx.log('weather.validate', after, {
        objectType: 'weather',
        newValue: { period: after.period, globalStatus: after.globalStatus },
      });
      return after;
    },

    async saveSettings(patch) {
      auth.assertCan('weather.settings');
      const before = await settings();
      const next = resolveSettings({
        globalRule: { ...before.globalRule, ...(patch.globalRule ?? {}) },
        thresholds: Object.fromEntries(
          Object.keys(before.thresholds).map((k) => [k, { ...before.thresholds[k], ...(patch.thresholds?.[k] ?? {}) }]),
        ),
      });
      const errors = validateSettings(next);
      if (Object.keys(errors).length) throw invalid(errors, 'Réglages invalides : ');
      await repo.transact(
        (draft) => {
          draft.weatherSettings = [{ ...next }];
        },
        { permission: 'weather.settings' },
      );
      await ctx.audit.record({
        action: 'weather.settings.update',
        actorId: me().id,
        objectType: 'settings',
        objectId: 'weather',
        oldValue: before,
        newValue: next,
      });
      return next;
    },
  };
  return service;
}
