/**
 * R2 — Cohérence schémas JSON / objets réellement écrits. Les schémas décrivent le modèle ; ce test fabrique de vrais objets avec les
 * services (cycle de vie complet) et vérifie que chaque propriété écrite est déclarée, y compris dans les structures imbriquées.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { governanceEnv, riskInput, actionInput } from '../../helpers/governance-env.js';
import { settingsEnv } from '../../helpers/settings-env.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

const schemaOf = (domain) => JSON.parse(readFileSync(new URL(`../../../src/data/schemas/${domain}.schema.json`, import.meta.url), 'utf8'));
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Retourne les chemins de propriétés écrites mais non décrites par le schéma. */
function undeclared(node, value, path) {
  const problems = [];
  if (!isObject(value)) return problems;
  const props = node?.properties;
  if (!props) return [`${path} : structure non décrite`];
  for (const [key, child] of Object.entries(value)) {
    const declared = props[key];
    if (!declared) {
      problems.push(`${path}.${key}`);
      continue;
    }
    if (Array.isArray(child) && child.some(isObject)) {
      for (const item of child.filter(isObject)) problems.push(...undeclared(declared.items, item, `${path}.${key}[]`));
    } else if (isObject(child) && !(declared.additionalProperties === true || isObject(declared.additionalProperties))) {
      if (declared.properties) problems.push(...undeclared(declared, child, `${path}.${key}`));
      else problems.push(`${path}.${key} : structure non décrite`);
    }
  }
  return problems;
}
const check = (domain, collection, items) => {
  const node = schemaOf(domain).properties[collection]?.items;
  assert.ok(items.length > 0, `${domain}.${collection} : aucun objet généré par le test`);
  return [...new Set(items.flatMap((item) => undeclared(node, item, `${domain}.${collection}`)))];
};

test('R2 : risques, décisions, comités, demandes de changement, acquittements, journal et ressources', async () => {
  const env = await governanceEnv();
  const disk = (file) => parseEnvelope(env.mockFs.getFileText(env.root, file));
  const { id: projectId } = env.project;

  const risk = await env.gov.risks.create(
    projectId,
    riskInput(env.manager.id, { probability: 5, impact: 5, residual: { probability: 2, impact: 2 } }),
  );
  await env.gov.risks.addAction(projectId, risk.id, actionInput(env.manager.id));
  await env.gov.risks.close(projectId, (await env.gov.risks.create(projectId, riskInput(env.manager.id))).id, 'Traité');

  const decision = await env.gov.decisions.create(projectId, {
    subject: 'Hébergeur',
    context: 'Choix',
    options: [{ label: 'A' }, { label: 'B' }],
  });
  const chosen = disk('decisions.json').decisions[0].options[0].id;
  await env.gov.decisions.decide(projectId, decision.id, {
    outcome: 'approved',
    text: 'A',
    decidedById: env.manager.id,
    chosenOptionId: chosen,
  });
  await env.gov.decisions.newVersion(projectId, decision.id);
  await env.gov.decisions.create(projectId, { subject: 'Reportée' }).then((d) =>
    env.gov.decisions.decide(projectId, d.id, {
      outcome: 'deferred',
      text: 'Plus tard',
      decidedById: env.manager.id,
      deferredUntil: '2026-06-01',
    }),
  );

  const meeting = await env.gov.meetings.create(projectId, {
    title: 'Comité',
    date: '2026-03-10',
    location: 'Salle 1',
    agenda: [{ title: 'Point 1' }],
    participants: [{ resourceId: env.manager.id }],
    minutes: 'Notes',
    attachments: [{ name: 'CR', link: 'https://exemple.org/cr' }],
  });
  await env.gov.meetings.update(projectId, meeting.id, { actions: [actionInput(env.manager.id)] });
  await env.gov.meetings.addDecision(projectId, meeting.id, { subject: 'Point à décider' });
  await env.gov.meetings.close(projectId, meeting.id, 'Compte rendu final');

  const change = await env.gov.changes.create(projectId, {
    title: 'Changement',
    description: 'd',
    reason: 'r',
    requestedById: env.manager.id,
  });
  await env.gov.changes.submit(projectId, change.id);
  const dimension = (extra = {}) => ({ level: 'medium', description: 'x', ...extra });
  await env.gov.changes.evaluate(projectId, change.id, {
    scope: dimension(),
    schedule: dimension({ days: 3 }),
    budget: dimension({ amountMinor: 1000, currency: 'EUR' }),
    risks: dimension(),
    quality: dimension(),
  });
  await env.gov.changes.decide(projectId, change.id, { outcome: 'approved', text: 'Ok', decidedById: env.manager.id });

  const alerts = await env.gov.alerts.list();
  await env.gov.alerts.acknowledge(alerts.open[0].key, { reason: 'Vu' });
  await env.as('manager').service.createResource({ displayName: 'Alex', title: 'Chef', custom: {} });

  const risks = disk('risks.json');
  const decisions = disk('decisions.json');
  const problems = [
    ...check('risks', 'risks', risks.risks),
    ...check('decisions', 'decisions', decisions.decisions),
    ...check('decisions', 'meetings', decisions.meetings),
    ...check('decisions', 'changeRequests', decisions.changeRequests),
    ...check('decisions', 'alertAcks', decisions.alertAcks),
    ...check('audit', 'entries', disk('audit.json').entries),
    ...check('resources', 'resources', disk('resources.json').resources),
  ];
  assert.deepEqual(problems, [], 'propriétés écrites mais absentes des schémas');
});

test('R2 : documents créés par un modèle de projet', async () => {
  const env = await settingsEnv();
  const { project } = await env.as('manager').service.create(projectInput(env.manager.id));
  const tpl = await env.admin_.templates.create({
    name: 'Modèle',
    project: {},
    phases: [],
    tasks: [],
    milestones: [],
    risks: [],
    documents: [{ key: 'cdc', title: 'Cahier des charges', type: 'spec' }],
  });
  await env.mgr.templates.apply(tpl.id, project.id);
  const documents = env.disk('documents.json').documents;
  assert.deepEqual(check('documents', 'documents', documents), []);
});

test('R2 : documents (cycle de vie complet : verrou, commentaires, revue, validation, publication, versions, archivage) et réglages', async () => {
  const { documentsEnv } = await import('../../helpers/documents-env.js');
  const env = await documentsEnv();
  const doc = await env.mgr.service.create(
    env.input({
      description: 'Description',
      category: 'management',
      phase: 'initiation',
      reviewers: [env.sponsor.id],
      validatorId: env.sponsor.id,
      tags: ['a'],
      keywords: ['b'],
      expiresAt: '2027-01-01',
      retentionYears: 5,
      sourceType: 'sharepoint',
      sourceUrl: 'https://contoso.sharepoint.com/sites/x/doc.docx',
      fileName: 'charte.docx',
      fileSize: 1200,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      checksum: `sha256:${'a'.repeat(64)}`,
      indexedText: 'texte',
      distribution: { listIds: [env.manager.id] },
    }),
  );
  await env.mgr.service.lock(doc.id);
  await env.mgr.service.addComment(doc.id, { text: 'Commentaire' });
  await env.mgr.links.link(doc.id, { type: 'project', id: env.project.id });
  await env.mgr.reviews.requestReview(doc.id, { reviewerIds: [env.sponsor.id], message: 'Merci' });
  await env.adm.reviews.respond(doc.id, { decision: 'accepted', comment: 'OK', reviewerId: env.sponsor.id });
  await env.mgr.reviews.validate(doc.id, { decision: 'approved', comment: 'Conforme' });
  await env.mgr.reviews.publish(doc.id, { note: 'Diffusion' });
  await env.mgr.versions.createVersion(doc.id, { reason: 'Évolution' });
  const other = await env.mgr.service.create(env.input({ title: 'À archiver' }));
  await env.mgr.service.archive(other.id, 'Fin');
  const third = await env.mgr.service.create(env.input({ title: 'À supprimer' }));
  await env.adm.service.remove(third.id, 'Erreur');
  await env.adm.service.saveSettings({ consultationLog: true });
  await env.mgr.templates.seedStandard();
  await env.mgr.templates.generate((await env.mgr.templates.list())[0].id, { projectId: env.project.id });
  const file = env.disk('documents.json');
  const problems = [
    ...check('documents', 'documents', file.documents),
    ...check('documents', 'documentSettings', file.documentSettings),
    ...check('documents', 'templates', file.templates),
  ];
  assert.deepEqual(problems, [], 'propriétés écrites mais absentes du schéma documents');
});

test('R2 : communication, parties prenantes, plan et modèles de message écrivent seulement des propriétés déclarées', async () => {
  const { communicationEnv, validatedCommunication } = await import('../../helpers/communication-env.js');
  const env = await communicationEnv();
  const person = await env.mgr.stakeholders.create(
    env.people({
      notes: 'Notes',
      consent: { given: true, date: '2026-03-02', basis: 'Accord' },
      engagement: {
        objective: 'Soutien',
        actions: [{ id: 'a1', title: 'Atelier', ownerId: env.manager.id, dueDate: '2026-04-01', done: false }],
      },
    }),
  );
  await env.mgr.stakeholders.addInteraction(person.id, { date: '2026-03-03', type: 'meeting', summary: 'Point' });
  const gone = await env.mgr.stakeholders.create(env.people({ name: 'À retirer' }));
  await env.mgr.stakeholders.remove(gone.id, 'Départ');
  const risk = await env.mgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'R',
    probability: 3,
    impact: 4,
    ownerId: env.manager.id,
  });
  const comm = await validatedCommunication(env, {
    stakeholders: [person.id],
    attachments: [{ name: 'Pièce', link: 'https://contoso.sharepoint.com/x.pptx' }],
    recurrence: { frequency: 'monthly', until: '2026-12-31' },
    scheduledAt: '2026-05-01T09:00:00Z',
    description: 'Description',
    variables: { a: 'b' },
  });
  await env.mgr.communications.link(comm.id, { type: 'risk', id: risk.id });
  await env.mgr.communications.send(comm.id, { confirm: true });
  await env.mgr.plan.save(env.project.id, {
    objectives: ['O'],
    audiences: ['sponsor'],
    keyMessages: [{ audience: 'sponsor', message: 'M' }],
    channels: ['email'],
    frequency: 'weekly',
    ownerId: env.manager.id,
    indicators: [{ code: 'done', target: 50 }],
  });
  const item = await env.mgr.plan.saveItem(env.project.id, {
    title: 'Lancement',
    audience: 'sponsor',
    channel: 'email',
    dueDate: '2026-04-01',
    attachment: { name: 'x', link: 'https://exemple.test/x' },
  });
  await env.mgr.plan.materialize(env.project.id, item.id);
  await env.mgr.templates.seedStandard();
  await env.adm.communications.saveSettings({ stakeholderThreshold: 4 });
  const meeting = await env.mgr.meetings.create({
    projectId: env.project.id,
    type: 'workshop',
    title: 'Atelier',
    scheduledAt: '2020-03-02T09:00:00Z',
    duration: 60,
    location: 'Salle',
    meetingUrl: 'https://teams.microsoft.com/l/meetup-join/x',
    organizerId: env.manager.id,
    secretaryId: env.sponsor.id,
    participants: [env.manager.id],
    absentees: [env.sponsor.id],
    agenda: [{ title: 'Point', durationMinutes: 10, presenterId: env.manager.id }],
    topics: [{ title: 'Sujet', notes: 'Notes' }],
    decisions: [{ subject: 'Décision' }],
    actions: [{ title: 'Action', ownerId: env.manager.id, dueDate: '2020-03-09' }],
    risks: [{ title: 'Risque cité', riskId: risk.id }],
    blockers: ['Un blocage'],
    attachments: [{ name: 'Support', link: 'https://exemple.test/s.pptx' }],
  });
  await env.mgr.meetings.generateMinutes(meeting.id);
  await env.mgr.meetings.saveMinutesAsDocument(meeting.id);
  await env.mgr.meetings.actionToTask(meeting.id, meeting.actions[0].id);
  await env.adm.notificationCenter.saveConfig('action.late', { channels: ['in_app', 'email'] });
  await env.mgr.notificationCenter.evaluate();
  const read = (name) => env.disk(name);
  const problems = [
    ...check('communication', 'communications', read('communication.json').communications),
    ...check('communication', 'messageTemplates', read('communication.json').messageTemplates),
    ...check('communication', 'communicationSettings', read('communication.json').communicationSettings),
    ...check('stakeholders', 'stakeholders', read('stakeholders.json').stakeholders),
    ...check('communication-plan', 'plans', read('communication-plan.json').plans),
    ...check('meetings', 'meetings', read('meetings.json').meetings),
    ...check('notifications', 'notificationConfigs', read('comm-notifications.json').notificationConfigs),
    ...check('notifications', 'notificationLog', read('comm-notifications.json').notificationLog),
  ];
  assert.deepEqual(problems, [], 'propriétés écrites mais absentes des schémas de communication');
});

test('R2 : météo projet écrit seulement des propriétés déclarées (dérogation, validation, réglages)', async () => {
  const { weatherEnv } = await import('../../helpers/weather-env.js');
  const env = await weatherEnv();
  await env.wmgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Risque',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  await env.wmgr.governance.decisions.create(env.project.id, { subject: 'Décision en attente' });
  const e = await env.wmgr.weather.evaluate(env.project.id);
  const dimensions = e.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'Motif' }));
  const w = await env.wmgr.weather.create(
    env.winput({
      dimensions: [...dimensions, { code: 'quality', status: 'amber', justification: 'Défauts' }],
      globalOverride: { status: 'amber', justification: 'Décision du comité' },
      summary: 'Commentaire',
      keyMessage: 'Message',
      decisionsRequested: [{ text: 'Décider', ownerId: env.manager.id, dueDate: '2026-04-01' }],
      nextSteps: [{ text: 'Étape' }],
      risks: [{ id: 'rsk_1', title: 'Risque', criticality: 20, mitigation: 'Plan' }],
    }),
  );
  await env.wmgr.weather.validate(w.id);
  await env.wmgr.weather.create(env.winput({ period: env.period({ start: '2026-04-01', end: '2026-04-30' }), dimensions }));
  await env.wadm.weather.saveSettings({ thresholds: { budget: { amberSpentPercent: 80 } }, globalRule: { redIfAmberAtLeast: 3 } });
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const template = await env.wmgr.templates.create({
    name: 'Complet',
    description: 'Tous les types de blocs',
    theme: { primary: '#0B5C3B', accent: '#B45309', background: '#FFFFFF', text: '#1B2330', font: 'Arial', logo: PNG },
    footer: '{{project.code}}',
    slides: [
      {
        id: 'a',
        type: 'custom',
        title: 'Libre',
        enabled: true,
        hideIfEmpty: false,
        blocks: [
          { id: 'b1', type: 'text', text: 'Texte {{project.name}}', x: 0.6, y: 1.5, w: 6, h: 0.5, fontSize: 16, bold: true },
          { id: 'b2', type: 'field', field: 'list.risks' },
          { id: 'b3', type: 'link', url: 'https://exemple.test', label: 'Lien' },
          { id: 'b4', type: 'image', image: PNG, alt: 'Image', x: 1, y: 4, w: 2, h: 1 },
        ],
      },
    ],
  });
  await env.wmgr.templates.update(template.id, { description: 'Modifié' });
  await env.wmgr.templates.duplicate(template.id);
  const current = await env.wmgr.weather.current(env.project.id);
  await env.wmgr.presentations.generate({ projectId: env.project.id, weatherId: current.id, templateId: template.id, mode: 'both' });
  const file = env.disk('project-weather.json');
  assert.deepEqual(
    [
      ...check('project-weather', 'weathers', file.weathers),
      ...check('project-weather', 'weatherSettings', file.weatherSettings),
      ...check('presentation-templates', 'templates', env.disk('presentation-templates.json').templates),
      ...check('presentation-generation', 'generations', env.disk('presentation-generation.json').generations),
    ],
    [],
    'propriétés écrites mais absentes des schémas de la météo et des présentations',
  );
});

test('R2 : boîte à outils méthodologique écrit seulement des propriétés déclarées (fiche complète, taxonomie, règles, réglages)', async () => {
  const { methodologyEnv, publishedCard } = await import('../../helpers/methodology-env.js');
  const env = await methodologyEnv();
  const taxonomy = await env.madm.taxonomy.get();
  await env.madm.taxonomy.saveList('tools', [{ code: 'excel', label: 'Tableur' }]);
  await env.madm.taxonomy.saveList('deliverables', [{ code: 'risk_register', label: 'Registre des risques' }]);
  await env.madm.taxonomy.saveMap('phaseMapping', { start: ['framing'] });
  await env.madm.taxonomy.saveMap('expectedDocuments', { start: ['charter'] });
  const rules = await env.madm.taxonomy.rules();
  await env.madm.taxonomy.saveRules(rules.map((r) => ({ ...r, boost: r.boost + 1 })));
  const other = await env.mmgr.cards.create(env.card({ title: 'Autre fiche' }));
  const full = await publishedCard(env, {
    title: 'Fiche complète',
    relatedPhases: ['launch'],
    maturityLevel: 'basic',
    targetRoles: ['project_manager'],
    whenToUse: ['Au lancement'],
    inputs: ['Charte'],
    outputs: ['Registre'],
    roles: [{ role: 'Chef de projet', responsibility: 'Tient le registre' }],
    rules: ['Revue mensuelle'],
    pitfalls: ['Registre non mis à jour'],
    successCriteria: ['Risques à jour'],
    deliverables: ['risk_register'],
    tools: ['excel'],
    standards: ['pmbok'],
    references: [{ standard: 'pmbok', reference: 'Chapitre 11', url: 'https://exemple.test/pmbok' }],
    linkedDocuments: [{ title: 'Guide', url: 'https://exemple.test/guide', kind: 'resource' }],
    relatedMethodCards: [other.id],
    contributors: [env.sponsor.id],
  });
  await env.mmgr.cards.addComment(full.id, { text: 'Utile' });
  await env.mmgr.usage.record(full.id, 'task', { objectId: 'tsk_1', projectId: env.project.id, label: 'Appliquer' });
  const copy = await env.mmgr.cards.duplicate(full.id);
  await env.mmgr.cards.lock(copy.id);
  await env.mmgr.cards.archive(copy.id, 'Test');
  await env.madm.cards.remove(other.id, 'Doublon');
  await env.mmgr.versions.createVersion(full.id, { reason: 'Évolution' });
  await env.madm.cards.saveSettings({ minReviewers: 2, allowedRoles: { create: ['manager', 'admin'] } });
  const doc = await env.mmgr.templates.create({ name: 'Charte', kind: 'document', documentType: 'charter', body: '# {{projet.nom}}' });
  await env.mmgr.templates.create({ name: 'Liste', kind: 'checklist', items: [{ text: 'Vérifier' }] });
  await env.mmgr.templates.create({ name: 'Tableau', kind: 'table', columns: ['A', 'B'] });
  await env.mmgr.templates.create({ name: 'Formulaire', kind: 'form', fields: [{ label: 'Nom' }] });
  await env.mmgr.templates.create({ name: 'Lien', kind: 'link', url: 'https://exemple.test' });
  await env.mmgr.templates.update(doc.id, { description: 'Modèle de charte' });
  await env.madm.templates.remove((await env.mmgr.templates.duplicate(doc.id)).id, 'Doublon');
  const file = env.disk('methodology.json');
  const tax = env.disk('methodology-taxonomy.json');
  assert.ok(taxonomy.lists.phases.length);
  assert.deepEqual(
    [
      ...check('methodology', 'cards', file.cards),
      ...check('methodology', 'settings', file.settings),
      ...check('methodology-templates', 'templates', env.disk('methodology-templates.json').templates),
      ...check('methodology-taxonomy', 'taxonomy', tax.taxonomy),
      ...check('methodology-taxonomy', 'recommendationRules', tax.recommendationRules),
    ],
    [],
    'propriétés écrites mais absentes des schémas de la méthodologie',
  );
});
