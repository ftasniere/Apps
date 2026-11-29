/**
 * Modèles associés aux fiches (fichier `methodology-templates.json`) : document (variables FERMÉES du moteur des documents),
 * checklist, tableau, formulaire ou lien externe. Suppression logique. La génération écrit un fichier HTML ou Markdown dans le
 * dossier OneDrive (jamais d'écrasement) puis crée la fiche du document en brouillon dans la bibliothèque du projet.
 */
import { newId } from '../../core/ids.js';
import { safeHref } from '../../core/safe-link.js';
import { BLOCKS, VARIABLES, parseBlocks, renderBody, toHtml, toMarkdown, validateBody } from '../documents/document-template-engine.js';
import { invalid, notFound } from './methodology-context.js';

export const TEMPLATE_KINDS = Object.freeze([
  { code: 'document', label: 'Modèle de document' },
  { code: 'checklist', label: 'Checklist' },
  { code: 'table', label: 'Tableau' },
  { code: 'form', label: 'Formulaire' },
  { code: 'link', label: 'Lien externe' },
]);
const FORMATS = Object.freeze({ html: { extension: 'html', mime: 'text/html' }, markdown: { extension: 'md', mime: 'text/markdown' } });
const LIMITS = { name: 120, items: 100, columns: 20, fields: 50 };
const FIELDS = ['name', 'description', 'kind', 'documentType', 'body', 'items', 'columns', 'fields', 'url', 'active'];
const VOCAB = { names: new Set(VARIABLES.map((v) => v.name)), blocks: BLOCKS };
const safeName = (text, fallback) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || fallback;

export function validateTemplate(t) {
  const errors = {};
  const name = String(t.name ?? '').trim();
  if (!name || name.length > LIMITS.name) errors.name = `Le nom est obligatoire (${LIMITS.name} caractères au plus).`;
  if (!TEMPLATE_KINDS.some((k) => k.code === t.kind)) errors.kind = 'Type de modèle inconnu.';
  if (t.kind === 'document') {
    const problems = validateBody(t.body ?? '', VOCAB);
    if (!String(t.body ?? '').trim()) errors.body = 'Le contenu du modèle est obligatoire.';
    else if (problems.length) errors.body = problems.join(' ');
  }
  if (t.kind === 'checklist' && !(t.items?.length > 0 && t.items.every((i) => String(i.text ?? '').trim())))
    errors.items = 'Au moins un élément de checklist non vide est obligatoire.';
  if (t.kind === 'table' && !(t.columns?.length > 0 && t.columns.every((c) => String(c).trim())))
    errors.columns = 'Au moins une colonne non vide est obligatoire.';
  if (t.kind === 'form' && !(t.fields?.length > 0 && t.fields.every((f) => String(f.label ?? '').trim())))
    errors.fields = 'Au moins un champ avec un libellé est obligatoire.';
  if (t.kind === 'link' && !safeHref(t.url ?? '')) errors.url = 'Le lien doit commencer par http:// ou https://.';
  if ((t.items?.length ?? 0) > LIMITS.items || (t.columns?.length ?? 0) > LIMITS.columns || (t.fields?.length ?? 0) > LIMITS.fields)
    errors.size = 'Le modèle contient trop d’éléments.';
  return { valid: Object.keys(errors).length === 0, errors };
}

const normalize = (input) => {
  const out = {};
  for (const key of FIELDS) if (input[key] !== undefined) out[key] = input[key];
  if (typeof out.name === 'string') out.name = out.name.trim();
  if (out.items) out.items = out.items.map((i, n) => ({ id: i.id || `it${n + 1}`, text: String(i.text ?? '').trim() }));
  if (out.fields)
    out.fields = out.fields.map((f, n) => ({ id: f.id || `f${n + 1}`, label: String(f.label ?? '').trim(), kind: f.kind || 'text' }));
  if (out.columns) out.columns = out.columns.map((c) => String(c).trim());
  return out;
};

export function createMethodologyTemplateService(
  ctx,
  { repo, usage, documents = null, governance = null, attachments = null, organization = null },
) {
  const { auth, me } = ctx;
  const alive = (t) => !t.deletedAt;
  const find = async (id) => {
    const t = (await repo.snapshot()).templates.find((x) => x.id === id && alive(x));
    if (!t) throw notFound('Modèle');
    return t;
  };

  async function gather(projectId, title) {
    const project = await ctx.project(projectId);
    const people = await ctx.resources();
    const name = (id) => people.find((r) => r.id === id)?.displayName ?? '';
    const org = (await organization?.()) ?? {};
    const [risks, decisions] = governance
      ? await Promise.all([governance.risks.list(projectId).catch(() => []), governance.decisions.list(projectId).catch(() => [])])
      : [[], []];
    const fr = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '');
    return {
      projet: {
        nom: project.name,
        code: project.code,
        description: project.description ?? '',
        sponsor: name(project.sponsorId),
        chef: name(project.managerId),
        debut: fr(project.plannedStart),
        fin: fr(project.plannedEnd),
        phase: project.phase ?? '',
        statut: project.status ?? '',
        avancement: Number.isFinite(project.progress) ? `${project.progress} %` : '',
        budget: { prevu: '', engage: '', consomme: '' },
      },
      document: { titre: title, version: '1.0' },
      organisation: { nom: org.name ?? '' },
      date: { jour: fr(ctx.today()) },
      risques: risks.map((r) => ({ titre: r.title, criticite: r.criticality ?? '', statut: r.status ?? '' })),
      decisions: decisions.map((d) => ({ sujet: d.subject, statut: d.status ?? '', date: fr(d.decidedAt) })),
      jalons: [],
      project,
    };
  }

  /** Contenu texte d'un modèle selon son type (Markdown restreint, rendu en blocs sûrs). */
  function toText(template, data) {
    if (template.kind === 'document') return renderBody(template.body, data, VOCAB);
    if (template.kind === 'checklist') return `# ${template.name}\n\n${template.items.map((i) => `- ☐ ${i.text}`).join('\n')}`;
    if (template.kind === 'table')
      return `# ${template.name}\n\n${template.columns.join(' | ')}\n\n(Une ligne par élément : ${template.columns.join(' | ')})`;
    if (template.kind === 'form') return `# ${template.name}\n\n${template.fields.map((f) => `- ${f.label} : ________`).join('\n')}`;
    return `# ${template.name}\n\n${template.url}`;
  }

  return {
    kinds: TEMPLATE_KINDS,
    vocabulary: () => ({ variables: VARIABLES, blocks: BLOCKS }),
    async list({ kind, includeDeleted = false } = {}) {
      auth.assertCan('methodology.read');
      const all = (await repo.snapshot()).templates.filter((t) => (includeDeleted && me().role === 'admin') || alive(t));
      return all.filter((t) => !kind || t.kind === kind).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },
    async get(id) {
      auth.assertCan('methodology.read');
      return find(id);
    },
    async create(input) {
      auth.assertCan('methodology.update');
      const base = { active: true, ...normalize(input) };
      const { valid, errors } = validateTemplate(base);
      if (!valid) throw invalid(errors);
      let created;
      await repo.transact(
        (draft, { stamp, actor }) => {
          created = {
            ...base,
            id: newId('mtp', { now: Date.parse(stamp) }),
            version: 1,
            createdAt: stamp,
            createdBy: actor,
            updatedAt: stamp,
            updatedBy: actor,
            deletedAt: null,
            audit: [{ at: stamp, actorId: actor, action: 'methodology.template.create' }],
          };
          draft.templates.push(created);
        },
        { permission: 'methodology.update' },
      );
      await ctx.log('methodology.template.create', created, {
        objectType: 'methodology-template',
        newValue: { name: created.name, kind: created.kind },
      });
      return created;
    },
    async update(id, patch) {
      auth.assertCan('methodology.update');
      const { after } = await ctx.mutate(
        repo,
        'templates',
        id,
        (t) => {
          if (t.deletedAt) throw notFound('Modèle');
          const next = { ...t, ...normalize(patch), version: (t.version ?? 1) + 1 };
          const { valid, errors } = validateTemplate(next);
          if (!valid) throw invalid(errors);
          return next;
        },
        { permission: 'methodology.update', action: 'methodology.template.update' },
      );
      await ctx.log('methodology.template.update', after, { objectType: 'methodology-template' });
      return after;
    },
    async duplicate(id) {
      const source = await find(id);
      return this.create({ ...source, name: `${source.name} (copie)` });
    },
    /** Suppression LOGIQUE (Administrateur) : les fiches qui référencent le modèle ne sont pas modifiées. */
    async remove(id, reason) {
      auth.assertCan('methodology.delete');
      if (!String(reason ?? '').trim()) throw invalid({ reason: 'Le motif est obligatoire.' });
      const { after } = await ctx.mutate(repo, 'templates', id, (t) => ({ ...t, deletedAt: ctx.stamp(), active: false }), {
        permission: 'methodology.delete',
        action: 'methodology.template.delete',
        reason,
      });
      await ctx.log('methodology.template.delete', after, { objectType: 'methodology-template', reason });
      return true;
    },
    /** Aperçu (aucune écriture). */
    async preview(id, { projectId, title = 'Aperçu' } = {}) {
      auth.assertCan('methodology.read');
      const template = await find(id);
      const text = toText(template, await gather(projectId, title));
      return { text, blocks: parseBlocks(text) };
    },
    /**
     * Copie le modèle dans la bibliothèque documentaire du projet : fichier écrit dans OneDrive (jamais d'écrasement) PUIS fiche
     * en brouillon. Si le fichier ne peut pas être écrit, aucune fiche n'est créée.
     */
    async createDocument(id, { projectId, cardId = null, title, format = 'markdown' } = {}) {
      auth.assertCan('methodology.use');
      const template = await find(id);
      const chosen = FORMATS[format];
      if (!chosen) throw invalid({ format: 'Format inconnu (HTML ou Markdown).' });
      if (!documents || !attachments) throw invalid({ documents: 'La création de documents n’est pas disponible.' });
      const docTitle = String(title || `${template.name}`).trim();
      const data = await gather(projectId, docTitle);
      const text = toText(template, data);
      const blocks = parseBlocks(text);
      const payload = format === 'html' ? toHtml(blocks, { title: docTitle }) : `${toMarkdown(blocks)}\n`;
      const bytes = new TextEncoder().encode(payload);
      const file = await attachments.write(
        ['documents', safeName(data.projet.code, 'projet')],
        `${safeName(template.name, 'modele')}-${ctx.today()}.${chosen.extension}`,
        payload,
      );
      const document = await documents.service.create({
        projectId,
        title: docTitle,
        type: template.documentType || 'other',
        sourceType: 'onedrive',
        sourcePath: file.path,
        fileName: file.name,
        fileSize: bytes.length,
        mimeType: chosen.mime,
        indexedText: text.slice(0, 5000),
      });
      await ctx.log(
        'methodology.use',
        { id: cardId ?? template.id, projectId },
        {
          objectType: 'methodology',
          newValue: { kind: 'document', template: template.id, document: document.id, file: file.path },
        },
      );
      if (cardId) await usage.record(cardId, 'document', { objectId: document.id, projectId, label: docTitle });
      return { document, file };
    },
  };
}
