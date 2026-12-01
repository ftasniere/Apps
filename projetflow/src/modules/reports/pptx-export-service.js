/**
 * Export PowerPoint de la météo : prévisualisation, génération dans le navigateur, téléchargement local et/ou enregistrement dans le
 * dossier de données OneDrive (jamais d'écrasement), journal des générations. La génération est en LECTURE SEULE : elle ne modifie
 * jamais les données du projet, et fonctionne même si certaines sections sont vides.
 */
import { newId } from '../../core/ids.js';
import { toUserMessage } from '../../core/errors.js';
import { sha256Bytes } from '../documents/document-template-service.js';
import { attentionPoints } from '../weather/weather-kpis.js';
import { buildDeck } from './pptx-deck.js';
import { PPTX_MIME } from './pptx-service.js';
import { invalid, notFound, rule } from '../weather/weather-context.js';

const MAX_LOG = 500;
export const MODES = Object.freeze([
  { code: 'download', label: 'Télécharger sur ce poste' },
  { code: 'onedrive', label: 'Enregistrer dans OneDrive' },
  { code: 'both', label: 'Télécharger et enregistrer dans OneDrive' },
]);
const safeName = (text, fallback) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80) || fallback;

/**
 * @param {object} ctx
 * @param {{ weather: object, templates: object, generationRepo: object, pptx: { build: Function },
 *   sources: (projectId: string) => Promise<object>, attachments?: { write: Function }, download?: Function,
 *   organization?: () => Promise<{ name?: string, logo?: string }> }} deps
 */
export function createPptxExportService(
  ctx,
  { weather, templates, generationRepo, pptx, sources, attachments = null, download = null, organization = null },
) {
  const { auth, me } = ctx;

  async function resolveWeather(projectId, weatherId) {
    const record = weatherId ? await weather.get(weatherId) : await weather.current(projectId);
    if (!record) throw rule('Ce projet n’a pas encore de météo : créez-en une avant de générer la présentation.', 'weatherId');
    if (record.projectId !== projectId) throw notFound('Météo');
    return record;
  }
  async function author() {
    const mine = await ctx.myResource();
    return mine?.displayName ?? me().login ?? '—';
  }
  async function versionFor(weatherId) {
    const { generations } = await generationRepo.snapshot();
    return generations.filter((g) => g.weatherId === weatherId && g.status === 'succeeded').length + 1;
  }
  /** Données de la présentation : météo, projet, personnes, actions en retard, documents liés (tout en lecture seule). */
  async function deckData(projectId, record) {
    const [src, org, previous, who, version] = await Promise.all([
      sources(projectId),
      organization ? organization().catch(() => ({})) : {},
      record.previousWeatherId ? weather.get(record.previousWeatherId).catch(() => null) : null,
      author(),
      versionFor(record.id),
    ]);
    const owners = Object.fromEntries(src.resources.map((r) => [r.id, r.displayName]));
    return {
      project: {
        name: src.project.name,
        code: src.project.code,
        sponsor: owners[src.project.sponsorId] ?? '',
        manager: owners[src.project.managerId] ?? '',
      },
      weather: record,
      date: ctx.today(),
      author: who,
      version: `V${version}${record.state === 'draft' ? ' (brouillon)' : ''}`,
      organisation: { name: org?.name ?? '', logo: org?.logo ?? null },
      previousStatus: previous?.globalStatus ?? null,
      owners,
      attention: attentionPoints(record.dimensions),
      actions: src.overdueActions.map((a) => ({ title: a.title, owner: owners[a.ownerId] ?? '', dueDate: a.dueDate })),
      documents: src.documents,
    };
  }
  async function prepare({ projectId, weatherId = null, templateId, sections = null }) {
    await ctx.project(projectId);
    const [record, template] = await Promise.all([resolveWeather(projectId, weatherId), templates.get(templateId)]);
    if (template.active === false) throw rule('Ce modèle est désactivé.', 'templateId');
    const data = await deckData(projectId, record);
    return { record, template, data, deck: buildDeck(template, data, { sections }) };
  }
  async function log(entry) {
    let saved;
    await generationRepo.transact(
      (draft, { stamp, actor }) => {
        saved = { id: newId('pgn', { now: ctx.now() }), ...entry, byId: actor, at: stamp };
        draft.generations = [...draft.generations, saved].slice(-MAX_LOG);
      },
      { permission: 'weather.generate' },
    );
    return saved;
  }

  return {
    modes: MODES,
    /** Aperçu : mêmes diapositives que la génération, rien n'est écrit ni téléchargé. */
    async preview(options) {
      auth.assertCan('weather.generate');
      const { deck, record, template } = await prepare(options);
      return { slides: deck.slides, hidden: deck.hidden, theme: deck.theme, weatherId: record.id, templateName: template.name };
    },

    /**
     * @param {{ projectId: string, weatherId?: string|null, templateId: string, sections?: string[]|null, mode?: 'download'|'onedrive'|'both' }} options
     * @returns {Promise<{ file: { name: string, size: number, checksum: string, mime: string }, bytes: Uint8Array, savedPath: string|null, saveError: string|null, record: object, slideCount: number, hidden: object[] }>}
     */
    async generate(options) {
      auth.assertCan('weather.generate');
      const mode = options.mode ?? 'download';
      if (!MODES.some((m) => m.code === mode)) throw invalid({ mode: 'Mode de livraison inconnu.' });
      if (mode !== 'download' && !attachments) throw rule('L’enregistrement dans OneDrive n’est pas disponible.', 'mode');
      const { deck, record, template, data } = await prepare(options);
      if (!deck.slides.length) throw rule('Aucune diapositive à générer : sélectionnez au moins une section.', 'sections');
      const started = performance.now();
      const base = {
        projectId: record.projectId,
        weatherId: record.id,
        templateId: template.id,
        templateName: template.name,
        period: record.period,
        sections: deck.slides.map((s) => s.id),
        hiddenSlides: deck.hidden.map((h) => h.id),
        mode,
      };
      const fileName = `${safeName(`Meteo-${data.project.code}-${record.period.end}`, 'meteo')}.pptx`;
      const fail = async (error) => {
        const message = toUserMessage(error);
        await log({
          ...base,
          slideCount: deck.slides.length,
          fileName,
          fileSize: 0,
          checksum: '',
          savedPath: null,
          status: 'failed',
          error: message,
          durationMs: Math.round(performance.now() - started),
        }).catch(() => {});
        await ctx.log('weather.generate.failed', record, { objectType: 'weather', reason: message });
        throw error;
      };
      let built;
      try {
        built = await pptx.build(deck, {
          title: `Météo — ${data.project.name} — ${deck.slides[0]?.title ?? ''}`.slice(0, 200),
          author: data.author,
          company: data.organisation.name,
        });
      } catch (error) {
        return fail(error);
      }
      const { bytes } = built;
      const checksum = await sha256Bytes(bytes);
      let savedPath = null;
      let saveError = null;
      let delivered = mode === 'download' || mode === 'both';
      if (mode === 'onedrive' || mode === 'both') {
        try {
          savedPath = (await attachments.write(['presentations', safeName(data.project.code, 'projet')], fileName, bytes)).path;
        } catch (error) {
          if (mode === 'onedrive') return fail(error);
          saveError = toUserMessage(error); // « les deux » : le téléchargement reste valable, l'échec est signalé
        }
      }
      if (delivered) {
        try {
          if (!download) throw new Error('Téléchargement indisponible.');
          download({ filename: fileName, mime: PPTX_MIME, bytes });
        } catch (error) {
          if (!savedPath) return fail(error);
          delivered = false;
        }
      }
      const recorded = await log({
        ...base,
        mode: savedPath && delivered ? 'both' : savedPath ? 'onedrive' : 'download',
        slideCount: built.slideCount,
        fileName,
        fileSize: bytes.length,
        checksum,
        savedPath,
        status: 'succeeded',
        error: saveError ?? '',
        durationMs: Math.round(performance.now() - started),
      });
      await ctx.log('weather.generate', record, {
        objectType: 'weather',
        newValue: { template: template.name, slides: built.slideCount, file: fileName, size: bytes.length, savedPath, mode: recorded.mode },
      });
      return {
        file: { name: fileName, size: bytes.length, checksum, mime: PPTX_MIME },
        bytes,
        savedPath,
        saveError,
        record: recorded,
        slideCount: built.slideCount,
        hidden: deck.hidden,
      };
    },

    /** Journal des générations d'un projet (la plus récente d'abord). */
    async history(projectId) {
      auth.assertCan('weather.read');
      await ctx.project(projectId);
      const { generations } = await generationRepo.snapshot();
      // Plus récente d'abord ; à horodatage égal, l'ordre d'enregistrement fait foi (la dernière écrite en premier).
      return ctx
        .clone(generations)
        .map((g, index) => ({ g, index }))
        .filter(({ g }) => g.projectId === projectId)
        .sort((a, b) => b.g.at.localeCompare(a.g.at) || b.index - a.index)
        .map(({ g }) => g);
    },
  };
}
