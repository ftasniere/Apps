/**
 * Service « modèles de message » : CRUD, import des modèles standards, aperçu et rendu. Vocabulaire FERMÉ (aucune expression) :
 * toute valeur est traitée comme du texte ; le message produit est du texte brut (jamais du HTML interprété).
 */
import { AppError } from '../../core/errors.js';
import { newId } from '../../core/ids.js';
import { PHASES, STATUSES, labelOf } from '../projects/project-model.js';
import { MAX_BODY, renderBody, validateBody, vocabularyOf } from '../documents/document-template-engine.js';
import {
  AUDIENCES,
  CHANNELS,
  COMM_TYPES,
  LIMITS,
  MESSAGE_BLOCKS,
  MESSAGE_VARIABLES,
  labelOf as vocabLabel,
} from './communication-model.js';
import { STANDARD_MESSAGE_TEMPLATES } from './default-message-templates.js';
import { invalid } from './communication-context.js';

const VOCAB = vocabularyOf(MESSAGE_VARIABLES, MESSAGE_BLOCKS);
const FIELDS = ['name', 'description', 'type', 'subject', 'body', 'active'];
const frDate = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');

export function createMessageTemplateService(ctx, { communicationRepo, governance, planning, organization } = {}) {
  const { auth } = ctx;
  const pick = (input = {}) =>
    Object.fromEntries(
      FIELDS.filter((k) => input[k] !== undefined).map((k) => [k, typeof input[k] === 'string' ? input[k].trim() : input[k]]),
    );

  function validate(t) {
    const errors = {};
    if (!t.name || t.name.length > LIMITS.title) errors.name = `Le nom du modèle est obligatoire (${LIMITS.title} caractères maximum).`;
    if (!COMM_TYPES.some((c) => c.code === t.type)) errors.type = 'Type de communication inconnu.';
    if (!String(t.body ?? '').trim()) errors.body = 'Le contenu du modèle est obligatoire.';
    else {
      const problems = validateBody(t.body, VOCAB);
      if (problems.length) errors.body = problems.join(' ');
    }
    if (t.subject) {
      const problems = validateBody(t.subject, VOCAB);
      if (problems.length) errors.subject = problems.join(' ');
    }
    if (Object.keys(errors).length) throw invalid(errors, 'Le modèle contient des erreurs : ');
  }
  async function find(id) {
    const { messageTemplates } = await communicationRepo.snapshot();
    const found = messageTemplates.find((t) => t.id === id);
    if (!found) throw new AppError('E_NOT_FOUND', 'Modèle de message introuvable.');
    return ctx.clone(found);
  }
  async function write(mutator) {
    let result;
    await communicationRepo.transact(
      (draft, tools) => {
        result = mutator(draft.messageTemplates, tools);
      },
      { permission: 'communication.templates' },
    );
    return result;
  }

  /** Données du projet (et de l'objet de contexte) pour les variables fermées. `extra` : réunion, décision, risque, listes. */
  async function gather(projectId, { communication = null, extra = {} } = {}) {
    const project = await ctx.project(projectId);
    const people = await ctx.resources();
    const nameOf = (id) => people.find((r) => r.id === id)?.displayName ?? '';
    const org = (await organization?.()) ?? {};
    const [risks, plan] = await Promise.all([
      governance?.risks.list(projectId).catch(() => []) ?? [],
      planning?.service.load(projectId).catch(() => ({ milestones: [] })) ?? { milestones: [] },
    ]);
    return {
      projet: {
        nom: project.name,
        code: project.code,
        chef: nameOf(project.managerId),
        sponsor: nameOf(project.sponsorId),
        phase: labelOf(PHASES, project.phase),
        statut: labelOf(STATUSES, project.status),
        avancement: Number.isFinite(project.progress) ? `${project.progress} %` : '',
      },
      organisation: { nom: org.name ?? '' },
      date: { jour: frDate(ctx.today()) },
      communication: communication
        ? {
            objet: communication.title,
            audience: vocabLabel(AUDIENCES, communication.audience),
            canal: vocabLabel(CHANNELS, communication.channel),
            responsable: nameOf(communication.ownerId),
          }
        : { objet: '', audience: '', canal: '', responsable: '' },
      reunion: {},
      decision: {},
      risque: {},
      risques: (risks ?? []).map((r) => ({ titre: r.title, criticite: r.level?.label ?? r.criticality ?? '', statut: r.status ?? '' })),
      jalons: (plan.milestones ?? []).map((m) => ({ nom: m.name, date: frDate(m.date) })),
      participants: [],
      points: [],
      decisions: [],
      actions: [],
      ...extra,
    };
  }

  const service = {
    vocabulary: () => ({ variables: MESSAGE_VARIABLES, blocks: MESSAGE_BLOCKS, maxBody: MAX_BODY, types: COMM_TYPES }),
    async list({ type } = {}) {
      auth.assertCan('communication.read');
      const { messageTemplates } = await communicationRepo.snapshot();
      return ctx
        .clone(messageTemplates)
        .filter((t) => !type || t.type === type)
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    },
    get: async (id) => {
      auth.assertCan('communication.read');
      return find(id);
    },
    async create(input) {
      auth.assertCan('communication.templates');
      const fields = { description: '', subject: '', active: true, type: 'info_note', ...pick(input) };
      validate(fields);
      const record = await write((templates, { stamp, actor }) => {
        const t = {
          id: newId('mtp', { now: ctx.now() }),
          ...fields,
          version: 1,
          createdAt: stamp,
          createdBy: actor,
          updatedAt: stamp,
          updatedBy: actor,
        };
        templates.push(t);
        return t;
      });
      await ctx.log(
        'communication.template.create',
        { id: record.id },
        { objectType: 'message-template', newValue: { name: record.name, type: record.type } },
      );
      return record;
    },
    async update(id, patch) {
      auth.assertCan('communication.templates');
      const changes = pick(patch);
      let before;
      const record = await write((templates, { stamp, actor }) => {
        const i = templates.findIndex((t) => t.id === id);
        if (i === -1) throw new AppError('E_NOT_FOUND', 'Modèle de message introuvable.');
        before = ctx.clone(templates[i]);
        const next = { ...before, ...changes };
        validate(next);
        next.version = before.version + (changes.body !== undefined && changes.body !== before.body ? 1 : 0);
        next.updatedAt = stamp;
        next.updatedBy = actor;
        templates[i] = next;
        return next;
      });
      await ctx.log(
        'communication.template.update',
        { id },
        { objectType: 'message-template', oldValue: { version: before.version }, newValue: { version: record.version } },
      );
      return record;
    },
    async remove(id) {
      auth.assertCan('communication.templates');
      const removed = await write((templates) => {
        const i = templates.findIndex((t) => t.id === id);
        if (i === -1) throw new AppError('E_NOT_FOUND', 'Modèle de message introuvable.');
        return templates.splice(i, 1)[0];
      });
      await ctx.log('communication.template.delete', { id }, { objectType: 'message-template', oldValue: { name: removed.name } });
    },
    /** Importe les modèles standards absents (par type + nom) ; sans effet s'ils existent déjà. */
    async seedStandard() {
      auth.assertCan('communication.templates');
      let created = 0;
      await write((templates, { stamp, actor }) => {
        for (const std of STANDARD_MESSAGE_TEMPLATES) {
          if (templates.some((t) => t.type === std.type && t.name === std.name)) continue;
          validate(std);
          templates.push({
            id: newId('mtp', { now: ctx.now() }),
            ...structuredClone(std),
            description: '',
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
      if (created)
        await ctx.log('communication.template.seed', { id: 'standard' }, { objectType: 'message-template', newValue: { created } });
      return { created };
    },
    /** Rend un modèle (identifiant ou { body, subject } en cours de saisie). Rien n'est écrit. */
    async render(source, { projectId, communicationId = null, extra = {} } = {}) {
      auth.assertCan('communication.read');
      const t = typeof source === 'string' ? await find(source) : source;
      const problems = [...validateBody(t.body, VOCAB), ...(t.subject ? validateBody(t.subject, VOCAB) : [])];
      if (problems.length) return { subject: '', text: '', problems };
      const communication = communicationId
        ? ((await communicationRepo.snapshot()).communications.find((c) => c.id === communicationId) ?? null)
        : null;
      const data = await gather(projectId, { communication, extra });
      return { subject: t.subject ? renderBody(t.subject, data, VOCAB) : '', text: renderBody(t.body, data, VOCAB), problems: [] };
    },
    gather,
  };
  return service;
}
