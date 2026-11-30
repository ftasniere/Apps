import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';

const rules = (root) => {
  const out = [];
  const name = (el) => {
    if (el.getAttribute('aria-label')?.trim()) return true;
    const by = el.getAttribute('aria-labelledby');
    if (by && by.split(' ').some((id) => document.getElementById(id)?.textContent.trim())) return true;
    if (el.id && root.ownerDocument.querySelector(`label[for="${el.id}"]`)) return true;
    if (el.closest('label')) return true;
    if (el.textContent.trim()) return true;
    if (el.getAttribute('title')?.trim()) return true;
    if (el.querySelector('svg title, img[alt]:not([alt=""])')) return true;
    if (el.getAttribute('value') && el.type === 'submit') return true;
    return false;
  };
  for (const el of root.querySelectorAll(
    'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=menuitem], [tabindex="0"]',
  )) {
    if (el.closest('[hidden]') || el.hidden) continue;
    if (!name(el))
      out.push(
        `sans nom accessible : <${el.tagName.toLowerCase()}${el.name ? ` name="${el.name}"` : ''}${el.className ? ` class="${String(el.className).slice(0, 40)}"` : ''}>`,
      );
  }
  const ids = new Map();
  for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push(`id dupliqué : ${id} (×${n})`);
  for (const attr of ['aria-labelledby', 'aria-describedby', 'aria-controls']) {
    for (const el of root.querySelectorAll(`[${attr}]`))
      for (const id of el.getAttribute(attr).split(' '))
        if (id && !document.getElementById(id)) out.push(`${attr} → #${id} introuvable (${el.tagName.toLowerCase()})`);
  }
  for (const el of root.querySelectorAll('[tabindex]')) if (Number(el.getAttribute('tabindex')) > 0) out.push('tabindex positif');
  for (const _img of root.querySelectorAll('img:not([alt])')) out.push('img sans alt');
  for (const svg of root.querySelectorAll('svg[role="img"]'))
    if (!svg.querySelector('title') && !svg.getAttribute('aria-label') && !svg.getAttribute('aria-labelledby'))
      out.push('svg role=img sans nom');
  const h1 = root.querySelectorAll('h1').length;
  if (h1 !== 1) out.push(`${h1} élément(s) h1`);
  let last = 0;
  for (const h of root.querySelectorAll('h1,h2,h3,h4,h5,h6')) {
    const l = Number(h.tagName[1]);
    if (last && l > last + 1) out.push(`saut de niveau de titre h${last} → h${l} (« ${h.textContent.trim().slice(0, 30)} »)`);
    last = l;
  }
  for (const t of root.querySelectorAll('table')) {
    if (!t.querySelector('caption') && !t.getAttribute('aria-label') && !t.getAttribute('aria-labelledby')) out.push('table sans légende');
    if (t.querySelector('tbody th:not([scope])')) out.push('th de ligne sans scope');
  }
  for (const b of root.querySelectorAll('button:not([type])')) out.push(`button sans type : « ${b.textContent.trim().slice(0, 25)} »`);
  for (const el of root.querySelectorAll('input, select, textarea'))
    if (
      el.type !== 'hidden' &&
      el.type !== 'checkbox' &&
      el.type !== 'radio' &&
      el.type !== 'submit' &&
      !el.getAttribute('autocomplete') &&
      ['text', 'email', 'password'].includes(el.type) &&
      /pass|login|nom|name|email/i.test(el.name)
    )
      out.push(`autocomplete manquant : ${el.name}`);
  if (!document.querySelector('main')) out.push('pas de <main>');
  for (const n of document.querySelectorAll('nav'))
    if (!n.getAttribute('aria-label') && !n.getAttribute('aria-labelledby')) out.push('nav sans nom');
  return out;
};

/**
 * Balayage d'accessibilité permanent (règles maison, sans dépendance) sur toutes les routes : noms accessibles, ids et références ARIA,
 * tabindex, images/SVG, un seul h1, tableaux légendés, boutons typés, autocomplete, landmarks. Les sauts de niveau de titre sont
 * un garde-fou souple (voir docs/quality-audit.md). Limites : jsdom ne mesure ni contrastes (tests/unit/quality/contrast.test.js) ni rendu.
 */
// Anomalie mineure documentée (audit) : 7 écrans passent de h1 à h3 (la fiche projet a été corrigée). Plafond de non-régression : ne pas en ajouter.
const KNOWN_HEADING_SKIPS = 7;

test('accessibilité : aucune violation sur les écrans de l’application (balayage jsdom)', async () => {
  const env = await adminWithData();
  const { project } = await env.service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const pl = env.app.planning.service;
  const { task: a } = await pl.createTask(project.id, { name: 'Analyse', durationDays: 3 });
  const { task: b } = await pl.createTask(project.id, { name: 'Conception', durationDays: 2 });
  await pl.addDependency(b.id, { predecessorId: a.id });
  await env.app.governance.risks.create(project.id, {
    kind: 'risk',
    title: 'Critique',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  await env.app.governance.decisions.create(project.id, { subject: 'Décision' });
  const docs = env.app.documents;
  await docs.templates.seedStandard();
  const doc = await docs.service.create({ projectId: project.id, title: 'Charte', type: 'charter', authorId: env.manager.id });
  await docs.links.link(doc.id, { type: 'project', id: project.id });
  const comm = env.app.communication;
  await comm.templates.seedStandard();
  const person = await comm.stakeholders.create({ projectId: project.id, name: 'Camille', influence: 5, interest: 4 });
  const message = await comm.communications.create({
    projectId: project.id,
    type: 'info_note',
    title: 'Point',
    audience: 'sponsor',
    channel: 'email',
    content: '# Titre\n\n- point',
    stakeholders: [person.id],
    approverId: env.manager.id,
  });
  await comm.plan.save(project.id, { objectives: ['Informer'], audiences: ['sponsor'], channels: ['email'], frequency: 'monthly' });
  const meeting = await comm.meetings.create({
    projectId: project.id,
    type: 'steering',
    title: 'Comité',
    scheduledAt: '2026-04-02T09:30:00Z',
    organizerId: env.manager.id,
    agenda: [{ title: 'Avancement' }],
    actions: [{ title: 'Action', ownerId: env.manager.id, dueDate: '2026-04-09' }],
  });
  await comm.meetings.generateMinutes(meeting.id);
  const wx = env.app.weather;
  const evaluated = await wx.weather.evaluate(project.id);
  const weatherRecord = await wx.weather.create({
    projectId: project.id,
    period: { start: '2026-03-01', end: '2026-03-31', label: 'Mars 2026' },
    dimensions: evaluated.dimensions
      .filter((d) => d.computedStatus && d.computedStatus !== 'green')
      .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'Motif' })),
    keyMessage: 'Message',
    decisionsRequested: [{ text: 'Décider' }],
    nextSteps: [{ text: 'Étape' }],
  });
  await wx.weather.validate(weatherRecord.id);
  const customTemplate = await wx.templates.duplicate('builtin-default');
  const mt = env.app.methodology;
  const methodCard = await mt.cards.create({
    title: 'Registre des risques',
    shortDescription: 'Suivre les risques',
    phase: 'planning',
    category: 'risks',
    type: 'method',
    steps: [{ id: 'st1', title: 'Identifier', description: '' }],
    longDescription: [{ type: 'paragraph', text: 'Contenu' }],
  });
  await mt.templates.create({ name: 'Liste', kind: 'checklist', items: [{ text: 'Vérifier' }] });
  const pf = env.app.portfolio.portfolio;
  const p = await pf.createPortfolio({ name: 'T' });
  await pf.link(project.id, { portfolioId: p.id });
  const routes = [
    '/',
    '/projets',
    '/projets/nouveau',
    '/projets/tableau-de-bord',
    `/projets/${project.id}`,
    `/projets/${project.id}/modifier`,
    ...['gantt', 'kanban', 'pert', 'calendrier', 'tableau', 'baseline'].map((v) => `/projets/${project.id}/planning/${v}`),
    ...['risques', 'matrice', 'actions', 'decisions', 'changements', 'comite', 'historique'].map(
      (v) => `/projets/${project.id}/gouvernance/${v}`,
    ),
    '/alertes',
    '/documents',
    '/documents/recherche',
    '/documents/nouveau',
    '/documents/modeles',
    '/documents/diffusion',
    `/documents/${doc.id}`,
    `/documents/${doc.id}/modifier`,
    `/documents/lies/project/${project.id}`,
    `/projets/${project.id}/documents`,
    `/projets/${project.id}/documents/bibliotheque`,
    `/projets/${project.id}/documents/nouveau`,
    '/parametres/documents',
    '/meteo',
    `/meteo/${project.id}`,
    `/meteo/${project.id}/nouvelle`,
    `/meteo/${project.id}/historique`,
    `/meteo/${project.id}/presentation`,
    `/meteo/${project.id}/${weatherRecord.id}/modifier`,
    '/parametres/presentations',
    '/parametres/presentations/nouveau',
    `/parametres/presentations/${customTemplate.id}`,
    '/parametres/meteo',
    '/methodes',
    '/methodes/recherche',
    '/methodes/recommandations',
    '/methodes/tableau-de-bord',
    '/methodes/modeles',
    '/methodes/nouvelle',
    `/methodes/${methodCard.id}`,
    `/methodes/${methodCard.id}/modifier`,
    '/parametres/methodes',
    `/projets/${project.id}/meteo`,
    '/communication',
    '/communication/plan',
    `/communication/plan/${project.id}`,
    '/communication/parties-prenantes',
    '/communication/matrice',
    '/communication/liste',
    '/communication/nouveau',
    `/communication/${message.id}`,
    `/communication/${message.id}/modifier`,
    '/communication/reunions',
    `/communication/reunions/${meeting.id}`,
    '/communication/notifications',
    '/communication/diffusions',
    `/projets/${project.id}/communication`,
    `/projets/${project.id}/communication/nouvelle`,
    `/projets/${project.id}/reunions/nouvelle`,
    '/parametres',
    '/parametres/champs-personnalises',
    '/parametres/workflows',
    '/parametres/modeles',
    '/parametres/listes-de-valeurs',
    '/parametres/planning',
    '/parametres/gouvernance',
    '/parametres/utilisateurs',
    '/parametres/emplacement',
    '/notifications',
    '/recherche?q=fournisseur',
    '/portefeuille',
    '/portefeuille/liste',
    `/portefeuille/${p.id}`,
    '/portefeuille/priorisation',
    '/portefeuille/cartographie',
    '/rapports',
    '/rapports/exports',
  ];
  const hard = [];
  const headingSkips = [];
  for (const route of routes) {
    env.app.router.navigate(route);
    await new Promise((r) => setTimeout(r, 250));
    const main = env.root.querySelector('main');
    assert.ok(main, `pas de contenu pour ${route}`);
    for (const problem of new Set(rules(main))) {
      const label = `${route.replace(project.id, ':prj').replace(p.id, ':pfl')} : ${problem}`;
      (problem.startsWith('saut de niveau de titre') ? headingSkips : hard).push(label);
    }
  }
  assert.deepEqual(hard, [], 'violations d’accessibilité');
  assert.ok(headingSkips.length <= KNOWN_HEADING_SKIPS, `sauts de niveau de titre (garde-fou souple) : ${headingSkips.join(' ; ')}`);
  env.app.stop();
});
