import { weatherEnv } from './weather-env.js';
import { fakeAuth } from './projects.js';
import { createMethodology } from '../../src/composition/methodology.js';

/** Environnement « Méthodologie » : tout l'environnement météo (projet, personnes, modules) + services méthodologie par profil. */
export async function methodologyEnv(options = {}) {
  const env = await weatherEnv(options);
  const extend = (role, userId) => {
    const base = env.w(role, userId);
    const auth = fakeAuth(role, userId);
    const methodology = createMethodology({
      engine: env.engine,
      auth,
      audit: env.audit,
      projectService: base.projects.service,
      customFields: base.projects.customFields,
      notifications: base.projects.notifications,
      planning: base.planning,
      governance: base.governance,
      documents: base.documents,
      attachments: { write: (dirs, name, data) => env.onedrive.fileStore.writeAttachment(dirs, name, data) },
      organization: async () => ({ name: 'Organisation Exemple' }),
      now: env.now,
    });
    return { ...base, ...methodology };
  };
  const card = (extra = {}) => ({
    title: 'Registre des risques',
    shortDescription: 'Suivre les risques du projet',
    phase: 'planning',
    category: 'risks',
    type: 'method',
    keywords: ['risque', 'registre'],
    tags: ['criticité'],
    objectives: ['Identifier les menaces'],
    steps: [
      { id: 'st1', title: 'Identifier', description: 'Atelier de recensement' },
      { id: 'st2', title: 'Évaluer', description: '' },
    ],
    longDescription: [{ type: 'paragraph', text: 'Le registre centralise les risques.' }],
    ...extra,
  });
  return { ...env, m: extend, mmgr: extend('manager', 'usr_MANAGER'), madm: extend('admin', 'usr_ADMIN'), musr: extend('user'), card };
}

/** Une fiche validée, prête à publier : brouillon → revue → réponse du relecteur → validation. */
export async function validatedCard(env, extra = {}) {
  const created = await env.mmgr.cards.create(env.card(extra));
  await env.mmgr.reviews.requestReview(created.id, { reviewerIds: [env.manager.id], validatorId: env.sponsor.id });
  await env.madm.reviews.respond(created.id, { decision: 'accepted', reviewerId: env.manager.id });
  return env.madm.reviews.validate(created.id, { decision: 'approved', comment: 'Conforme' });
}
export async function publishedCard(env, extra = {}) {
  const v = await validatedCard(env, extra);
  return env.mmgr.reviews.publish(v.id);
}
