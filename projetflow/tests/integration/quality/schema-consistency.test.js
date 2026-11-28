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
