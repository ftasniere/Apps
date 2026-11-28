/**
 * Service « modèles de documents » : CRUD, duplication, import des modèles standards, aperçu et génération (HTML, Markdown, DOCX).
 * Le fichier généré est écrit dans le dossier de données OneDrive (jamais d'écrasement) via le port `attachments` ; ses métadonnées
 * (nom, taille, type MIME, empreinte) alimentent la fiche créée en brouillon.
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { formatMoney, labelOf, PHASES, STATUSES } from '../projects/project-model.js';
import { notFound as documentNotFound, invalid } from './document-context.js';
import { BLOCKS, MAX_BODY, parseBlocks, renderBody, toHtml, toMarkdown, validateBody } from './document-template-engine.js';
import { buildDocx } from './docx-writer.js';
import { STANDARD_TEMPLATES } from './default-templates.js';
import { LIMITS } from './document-model.js';

export const TEMPLATE_FORMATS = Object.freeze([
  { code: 'html', label: 'HTML', extension: 'html', mime: 'text/html' },
  { code: 'markdown', label: 'Markdown', extension: 'md', mime: 'text/markdown' },
  {
    code: 'docx',
    label: 'Word (DOCX)',
    extension: 'docx',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
]);
const formatOf = (code) => TEMPLATE_FORMATS.find((f) => f.code === code);
const FIELDS = ['name', 'description', 'type', 'format', 'body', 'active'];

/** Empreinte SHA-256 d'octets (ou de texte), au format « sha256:… ». */
export async function sha256Bytes(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return `sha256:${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

const safeName = (text, fallback) => {
  const cleaned = String(text ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9._ -]+/g, '-')
    .replace(/^[-. ]+|[-. ]+$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
};
const frDate = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

export function createDocumentTemplateService(ctx, { documentService, governance, planning, attachments, organization } = {}) {
  const { repo, auth } = ctx;
  const stripBlank = (v) => (typeof v === 'string' ? v.trim() : v);

  function validate(template) {
    const errors = {};
    if (!template.name || template.name.length > LIMITS.title)
      errors.name = `Le nom du modèle est obligatoire (${LIMITS.title} caractères maximum).`;
    if (!formatOf(template.format)) errors.format = 'Format inconnu (HTML, Markdown ou DOCX).';
    if (!String(template.body ?? '').trim()) errors.body = 'Le contenu du modèle est obligatoire.';
    else {
      const problems = validateBody(template.body);
      if (problems.length) errors.body = problems.join(' ');
    }
    if (Object.keys(errors).length) throw invalid(errors, 'Le modèle contient des erreurs : ');
  }
  const pickFields = (input = {}) => {
    const out = {};
    for (const key of FIELDS) if (input[key] !== undefined) out[key] = stripBlank(input[key]);
    return out;
  };
  const find = async (id) => {
    const { templates } = await repo.snapshot();
    const found = templates.find((t) => t.id === id);
    if (!found) throw new AppError('E_NOT_FOUND', 'Modèle introuvable.');
    return structuredClone(found);
  };
  const log = (action, template, extra = {}) =>
    ctx.log(action, { id: template.id, projectId: undefined }, { objectType: 'document-template', ...extra });

  async function write(mutator, permission = 'documents.templates') {
    let result;
    await repo.transact(
      (draft, { stamp, actor }) => {
        result = mutator(draft.templates, { stamp, actor });
      },
      { permission },
    );
    return result;
  }

  /** Données du projet pour les variables fermées (texte brut ; l'échappement est fait au rendu). */
  async function gather(projectId, { title = '', version = '1.0' } = {}) {
    const project = await ctx.project(projectId);
    const people = await ctx.resources();
    const nameOf = (id) => people.find((r) => r.id === id)?.displayName ?? '';
    const org = (await organization?.()) ?? {};
    const [risks, decisions, plan] = await Promise.all([
      governance?.risks.list(projectId).catch(() => []) ?? [],
      governance?.decisions.list(projectId).catch(() => []) ?? [],
      planning?.service.load(projectId).catch(() => ({ milestones: [] })) ?? { milestones: [] },
    ]);
    const budget = project.budget ?? {};
    return {
      projet: {
        nom: project.name,
        code: project.code,
        description: project.description ?? '',
        sponsor: nameOf(project.sponsorId),
        chef: nameOf(project.managerId),
        debut: frDate(project.plannedStart),
        fin: frDate(project.plannedEnd),
        phase: labelOf(PHASES, project.phase),
        statut: labelOf(STATUSES, project.status),
        avancement: Number.isFinite(project.progress) ? `${project.progress} %` : '',
        budget: { prevu: formatMoney(budget.planned), engage: formatMoney(budget.committed), consomme: formatMoney(budget.spent) },
      },
      document: { titre: title, version },
      organisation: { nom: org.name ?? '' },
      date: { jour: frDate(ctx.today()) },
      risques: risks.map((r) => ({ titre: r.title, criticite: r.level?.label ?? r.criticality ?? '', statut: r.status ?? '' })),
      decisions: decisions.map((d) => ({ sujet: d.subject, statut: d.status ?? '', date: frDate(d.decidedAt) })),
      jalons: (plan.milestones ?? []).map((m) => ({ nom: m.name, date: frDate(m.date) })),
      project,
    };
  }

  const render = (body, data) => {
    const text = renderBody(body, data);
    return { text, blocks: parseBlocks(text) };
  };

  return {
    /** Variables et blocs disponibles (aide à la saisie). */
    vocabulary: () => ({ blocks: BLOCKS, maxBody: MAX_BODY, formats: TEMPLATE_FORMATS }),

    async list() {
      auth.assertCan('documents.read');
      const { templates } = await repo.snapshot();
      return structuredClone(templates).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },
    async get(id) {
      auth.assertCan('documents.read');
      return find(id);
    },

    async create(input) {
      auth.assertCan('documents.templates');
      const fields = { format: 'docx', description: '', type: 'other', active: true, ...pickFields(input) };
      validate(fields);
      const record = await write((templates, { stamp, actor }) => {
        const template = {
          id: newId('tpl', { now: ctx.now() }),
          ...fields,
          version: 1,
          createdAt: stamp,
          createdBy: actor,
          updatedAt: stamp,
          updatedBy: actor,
        };
        templates.push(template);
        return template;
      });
      await log('document.template.create', record, { newValue: { name: record.name, type: record.type, format: record.format } });
      return record;
    },

    async update(id, patch) {
      auth.assertCan('documents.templates');
      const changes = pickFields(patch);
      let before;
      const record = await write((templates, { stamp, actor }) => {
        const index = templates.findIndex((t) => t.id === id);
        if (index === -1) throw new AppError('E_NOT_FOUND', 'Modèle introuvable.');
        before = structuredClone(templates[index]);
        const next = { ...before, ...changes };
        validate(next);
        next.version = before.version + (changes.body !== undefined && changes.body !== before.body ? 1 : 0);
        next.updatedAt = stamp;
        next.updatedBy = actor;
        templates[index] = next;
        return next;
      });
      await log('document.template.update', record, {
        oldValue: { name: before.name, version: before.version },
        newValue: { name: record.name, version: record.version },
      });
      return record;
    },

    async duplicate(id) {
      auth.assertCan('documents.templates');
      const source = await find(id);
      const copy = await write((templates, { stamp, actor }) => {
        const template = {
          ...source,
          id: newId('tpl', { now: ctx.now() }),
          name: `${source.name} (copie)`.slice(0, LIMITS.title),
          version: 1,
          createdAt: stamp,
          createdBy: actor,
          updatedAt: stamp,
          updatedBy: actor,
        };
        templates.push(template);
        return template;
      });
      await log('document.template.duplicate', copy, { newValue: { from: id, name: copy.name } });
      return copy;
    },

    /** Suppression d'un modèle : les documents déjà générés restent intacts (ils ne dépendent plus du modèle). */
    async remove(id) {
      auth.assertCan('documents.templates');
      const removed = await write((templates) => {
        const index = templates.findIndex((t) => t.id === id);
        if (index === -1) throw new AppError('E_NOT_FOUND', 'Modèle introuvable.');
        return templates.splice(index, 1)[0];
      });
      await log('document.template.delete', removed, { oldValue: { name: removed.name } });
    },

    /** Importe les modèles standards absents (par nom + type) ; sans effet s'ils existent déjà. */
    async seedStandard() {
      auth.assertCan('documents.templates');
      let created = 0;
      await write((templates, { stamp, actor }) => {
        for (const std of STANDARD_TEMPLATES) {
          if (templates.some((t) => t.type === std.type && t.name === std.name)) continue;
          validate(std);
          templates.push({
            id: newId('tpl', { now: ctx.now() }),
            ...structuredClone(std),
            active: true,
            version: 1,
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
          });
          created += 1;
        }
      });
      if (created) await log('document.template.seed', { id: 'standard' }, { newValue: { created } });
      return { created };
    },

    /** Aperçu : `source` = identifiant de modèle ou { body } (brouillon en cours de saisie). Rien n'est écrit. */
    async preview(source, { projectId, title = 'Aperçu' } = {}) {
      auth.assertCan('documents.read');
      const body = typeof source === 'string' ? (await find(source)).body : String(source?.body ?? '');
      const problems = validateBody(body);
      if (problems.length) return { text: '', blocks: [], problems };
      return { ...render(body, await gather(projectId, { title })), problems: [] };
    },

    /**
     * Génère un fichier depuis un modèle, l'enregistre dans le dossier OneDrive de l'application puis crée la fiche (brouillon).
     * Si l'écriture du fichier échoue, aucune fiche n'est créée.
     */
    async generate(templateId, { projectId, title, format, confidentiality } = {}) {
      auth.assertCan('documents.create');
      const template = await find(templateId);
      const chosen = formatOf(format ?? template.format);
      if (!chosen) throw invalid({ format: 'Format inconnu (HTML, Markdown ou DOCX).' }, 'Génération impossible : ');
      if (!attachments) throw new AppError('E_VALIDATION', 'L’enregistrement de fichiers n’est pas disponible.');
      const data = await gather(projectId, { title: title || template.name });
      const docTitle = (title || `${template.name} — ${data.projet.nom}`).trim();
      data.document.titre = docTitle;
      const { text, blocks } = render(template.body, data);
      let payload;
      if (chosen.code === 'html') payload = toHtml(blocks, { title: docTitle });
      else if (chosen.code === 'markdown') payload = `${toMarkdown(blocks)}\n`;
      else payload = buildDocx(blocks, { title: docTitle });
      const bytes = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
      const base = `${safeName(template.name, 'document')}-${ctx.today()}.${chosen.extension}`;
      const file = await attachments.write(
        ['documents', safeName(data.projet.code, 'projet')],
        base,
        typeof payload === 'string' ? payload : bytes,
      );
      let document;
      try {
        document = await documentService.create({
          projectId,
          title: docTitle,
          type: template.type,
          confidentiality,
          fromTemplate: template.id,
          sourceType: 'onedrive',
          sourcePath: file.path,
          fileName: file.name,
          fileSize: bytes.length,
          mimeType: chosen.mime,
          checksum: await sha256Bytes(bytes),
          indexedText: text.slice(0, LIMITS.indexedText),
        });
      } catch (error) {
        if (error.code === 'E_NOT_FOUND') throw documentNotFound();
        throw error;
      }
      await ctx.log('document.generate', document, { newValue: { template: template.id, format: chosen.code, file: file.path } });
      return { document, file };
    },
  };
}
