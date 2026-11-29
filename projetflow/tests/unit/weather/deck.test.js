import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRESENTATION_TEMPLATE,
  FIELDS,
  LIST_SOURCES,
  SLIDE_TYPES,
  buildDeck,
  isRasterImage,
  validateTemplate,
} from '../../../src/modules/reports/pptx-deck.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const weather = (extra = {}) => ({
  id: 'wth_1',
  projectId: 'prj_1',
  state: 'validated',
  period: { start: '2026-03-01', end: '2026-03-31', label: 'Mars 2026' },
  globalStatus: 'amber',
  computedGlobalStatus: 'amber',
  globalOverride: null,
  globalTrend: 'degrading',
  keyMessage: 'Retard sur le lot 2',
  summary: 'Commentaire',
  dimensions: [
    { code: 'planning', status: 'amber', justification: 'Retard du lot 2', trend: 'degrading' },
    { code: 'budget', status: 'green', justification: '', trend: 'stable' },
    { code: 'risks', status: 'red', justification: 'Risque critique', trend: 'stable' },
  ],
  decisionsRequested: [{ id: 'd1', text: 'Valider le budget', ownerId: 'res_a', dueDate: '2026-04-10' }],
  nextSteps: [{ id: 'n1', text: 'Recette', ownerId: null, dueDate: null }],
  risks: [{ id: 'r1', title: 'Fournisseur défaillant', criticality: 20, mitigation: 'Second fournisseur' }],
  indicators: {
    progress: { value: 40, expected: 50, gap: 10 },
    budget: { spentPercent: 40, committedPercent: 60 },
    schedule: {
      plannedEnd: '2026-12-31',
      daysToEnd: 200,
      daysOverdue: 0,
      lateTasks: 2,
      lateMilestones: 0,
      upcomingMilestones: [{ id: 'm1', name: 'Recette', date: '2026-05-01' }],
    },
    risks: { open: 3, critical: 1 },
    decisions: { pending: 1, oldestDays: 9 },
    actions: { overdue: 2, overdueRiskActions: 1, overdueMeetingActions: 1 },
  },
  ...extra,
});
const data = (extra = {}) => ({
  project: { name: 'Refonte du portail', code: 'PRJ-2026-001', sponsor: 'Sam Exemple', manager: 'Alex Exemple' },
  weather: weather(),
  date: '2026-04-02',
  author: 'Alex Exemple',
  version: 'V1',
  organisation: { name: 'Organisation Exemple', logo: null },
  previousStatus: 'green',
  owners: { res_a: 'Alex Exemple' },
  attention: [{ code: 'risks', status: 'red', text: 'Risque critique' }],
  actions: [{ title: 'Relancer le fournisseur', owner: 'Alex Exemple', dueDate: '2026-03-20' }],
  documents: [{ title: 'Charte du projet', version: '1.0', status: 'Publié' }],
  ...extra,
});

test('modèle standard : 10 diapositives dans l’ordre demandé, non modifiable, valide', () => {
  assert.deepEqual(
    DEFAULT_PRESENTATION_TEMPLATE.slides.map((s) => s.type),
    ['cover', 'global', 'dimensions', 'kpis', 'schedule', 'risks', 'decisions', 'attention', 'next', 'annexes'],
  );
  assert.deepEqual(validateTemplate(DEFAULT_PRESENTATION_TEMPLATE), {});
  assert.ok(Object.isFrozen(DEFAULT_PRESENTATION_TEMPLATE.slides));
  assert.ok(SLIDE_TYPES.length >= 11);
});

test('structure : titres, contenu et ordre des diapositives du modèle standard', () => {
  const deck = buildDeck(DEFAULT_PRESENTATION_TEMPLATE, data());
  assert.deepEqual(
    deck.slides.map((s) => s.type),
    ['cover', 'global', 'dimensions', 'kpis', 'schedule', 'risks', 'decisions', 'attention', 'next', 'annexes'],
  );
  assert.deepEqual(
    deck.slides.map((s) => s.number),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  const texts = (s) =>
    s.elements
      .filter((e) => e.kind === 'text')
      .map((e) => e.text)
      .join('\n');
  const [cover, global, dimensions, kpis] = deck.slides;
  assert.match(texts(cover), /Refonte du portail/);
  assert.match(texts(cover), /Mars 2026/);
  assert.match(texts(cover), /02\/04\/2026 · Alex Exemple · V1/);
  assert.match(texts(global), /Météo globale : Orange/);
  assert.match(texts(global), /Tendance : ↘ Dégradation \(précédente : Vert\)/);
  assert.match(texts(global), /Retard sur le lot 2/);
  assert.ok(global.elements.some((e) => e.kind === 'status' && e.status === 'amber'));
  const table = dimensions.elements.find((e) => e.kind === 'table');
  assert.deepEqual(
    table.rows.map((r) => r[0]),
    ['Planning', 'Budget', 'Risques'],
  );
  assert.deepEqual(
    table.rows.map((r) => r[1].status),
    ['amber', 'green', 'red'],
  );
  assert.match(table.rows[2][1].text, /■ Rouge/, 'forme + libellé : jamais la couleur seule');
  assert.equal(kpis.elements.filter((e) => e.kind === 'rect').length, 6, 'six indicateurs clés');
  assert.match(texts(kpis), /40 %/);
  assert.match(deck.slides[3].elements.find((e) => e.text?.includes('Attendu'))?.text ?? '', /Attendu : 50 %/);
  assert.equal(deck.slides.at(-1).elements.find((e) => e.role === 'footer').text, 'PRJ-2026-001 · Mars 2026');
  assert.equal(
    cover.elements.some((e) => e.role === 'footer'),
    false,
    'pas de pied de page sur la garde',
  );
});

test('sections vides masquées : la génération fonctionne même sans aucune donnée optionnelle', () => {
  const empty = weather({
    decisionsRequested: [],
    nextSteps: [],
    risks: [],
    indicators: {
      ...weather().indicators,
      schedule: { plannedEnd: null, daysToEnd: null, daysOverdue: 0, lateTasks: 0, lateMilestones: 0, upcomingMilestones: [] },
    },
  });
  const deck = buildDeck(DEFAULT_PRESENTATION_TEMPLATE, data({ weather: empty, attention: [], actions: [], documents: [] }));
  assert.deepEqual(
    deck.slides.map((s) => s.type),
    ['cover', 'global', 'dimensions', 'kpis'],
  );
  assert.deepEqual(
    deck.hidden.map((h) => [h.id, h.reason]),
    [
      ['s-schedule', 'aucune donnée'],
      ['s-risks', 'aucune donnée'],
      ['s-decisions', 'aucune donnée'],
      ['s-attention', 'aucune donnée'],
      ['s-next', 'aucune donnée'],
      ['s-annexes', 'aucune donnée'],
    ],
  );
  const bare = buildDeck(DEFAULT_PRESENTATION_TEMPLATE, {
    ...data(),
    weather: {
      ...empty,
      indicators: {},
      dimensions: [],
      risks: undefined,
      decisionsRequested: undefined,
      nextSteps: undefined,
      keyMessage: '',
      summary: '',
    },
    documents: undefined,
    attention: undefined,
    actions: undefined,
    owners: undefined,
  });
  assert.ok(bare.slides.length >= 4, 'aucune erreur avec des indicateurs absents');
  // Un modèle qui ne masque pas les sections vides les garde, avec un message explicite.
  const keep = buildDeck(
    { ...DEFAULT_PRESENTATION_TEMPLATE, slides: DEFAULT_PRESENTATION_TEMPLATE.slides.map((s) => ({ ...s, hideIfEmpty: false })) },
    data({ weather: empty, attention: [], actions: [], documents: [] }),
  );
  assert.equal(keep.slides.length, 10);
  assert.ok(keep.slides[4].elements.some((e) => e.kind === 'table' && e.rows[0][0] === 'Aucun jalon à venir'));
});

test('sélection des sections : seules les diapositives choisies sont construites', () => {
  const deck = buildDeck(DEFAULT_PRESENTATION_TEMPLATE, data(), { sections: ['s-cover', 's-global'] });
  assert.deepEqual(
    deck.slides.map((s) => s.id),
    ['s-cover', 's-global'],
  );
  assert.equal(deck.hidden.filter((h) => h.reason === 'section non sélectionnée').length, 8);
  assert.equal(buildDeck(DEFAULT_PRESENTATION_TEMPLATE, data(), { sections: [] }).slides.length, 0);
});

test('tables longues tronquées avec mention du reste ; dérogation de statut affichée', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `r${i}`, title: `Risque ${i}`, criticality: 10, mitigation: '' }));
  const deck = buildDeck(
    DEFAULT_PRESENTATION_TEMPLATE,
    data({
      weather: weather({
        risks: many,
        globalOverride: { status: 'amber', justification: 'Décision du comité' },
        computedGlobalStatus: 'red',
      }),
    }),
  );
  const table = deck.slides.find((s) => s.type === 'risks').elements.find((e) => e.kind === 'table');
  assert.equal(table.rows.length, 13);
  assert.equal(table.rows.at(-1)[0], '… et 8 autre(s)');
  assert.ok(deck.slides[1].elements.some((e) => /Dérogation au calcul \(Rouge\) : Décision du comité/.test(e.text ?? '')));
});

test('blocs du modèle : champs dynamiques, texte libre à variables fermées, liste, lien http(s), image', () => {
  const template = {
    ...DEFAULT_PRESENTATION_TEMPLATE,
    id: 't1',
    slides: [
      {
        id: 'x1',
        type: 'custom',
        title: 'Synthèse {{project.code}}',
        enabled: true,
        blocks: [
          { id: 'b1', type: 'text', text: 'Projet {{project.name}} — {{weather.status}}' },
          { id: 'b2', type: 'field', field: 'indicator.budget' },
          { id: 'b3', type: 'field', field: 'list.milestones' },
          { id: 'b4', type: 'link', url: 'https://exemple.test/plan', label: 'Plan détaillé' },
          { id: 'b5', type: 'image', image: PNG, alt: 'Schéma', x: 1, y: 5, w: 2, h: 1 },
          { id: 'b6', type: 'text', text: '<script>alert(1)</script> {{project.name}}' },
        ],
      },
    ],
  };
  assert.deepEqual(validateTemplate(template), {});
  const [slide] = buildDeck(template, data()).slides;
  assert.equal(slide.title, 'Synthèse PRJ-2026-001');
  const text = (needle) => slide.elements.find((e) => e.text?.includes(needle));
  assert.ok(text('Projet Refonte du portail — ▲ Orange'));
  assert.ok(text('40 %'));
  assert.ok(text('• Recette — 01/05/2026'));
  assert.equal(slide.elements.find((e) => e.link)?.link, 'https://exemple.test/plan');
  assert.equal(slide.elements.find((e) => e.kind === 'image')?.alt, 'Schéma');
  assert.equal(text('<script>').text, '<script>alert(1)</script> Refonte du portail', 'texte conservé tel quel : jamais interprété');
});

test('validation des modèles : champs inconnus, liens dangereux, images, couleurs, contrastes, doublons, plafonds', () => {
  const ok = { ...DEFAULT_PRESENTATION_TEMPLATE, id: 't', name: 'Mon modèle' };
  const withSlide = (slide) => ({ ...ok, slides: [{ id: 's1', type: 'custom', title: 'T', enabled: true, blocks: [], ...slide }] });
  assert.deepEqual(validateTemplate(ok), {});
  assert.ok(validateTemplate({ ...ok, name: ' ' }).name);
  assert.ok(validateTemplate({ ...ok, slides: [] }).slides);
  assert.ok(
    validateTemplate({ ...ok, slides: Array.from({ length: 41 }, (_, i) => ({ id: `s${i}`, type: 'custom', blocks: [] })) }).slides,
  );
  assert.ok(validateTemplate({ ...ok, slides: [ok.slides[0], ok.slides[0]] })['slides.1.id'], 'identifiant en double');
  assert.ok(validateTemplate(withSlide({ type: 'inconnu' }))['slides.0.type']);
  assert.ok(validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'script' }] }))['slides.0.blocks.0']);
  assert.ok(validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'field', field: 'project.password' }] }))['slides.0.blocks.0.field']);
  assert.ok(validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'field', field: 'list.secrets' }] }))['slides.0.blocks.0.field']);
  assert.ok(validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'text', text: '{{constructor}}' }] }))['slides.0.blocks.0.text']);
  assert.ok(
    validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'link', url: 'javascript:alert(1)', label: 'x' }] }))['slides.0.blocks.0.url'],
  );
  assert.ok(
    validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'link', url: 'https://ok.test', label: '' }] }))['slides.0.blocks.0.label'] ===
      undefined,
    'libellé repris de l’adresse',
  );
  assert.ok(validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'image', image: PNG, alt: '' }] }))['slides.0.blocks.0.alt']);
  assert.ok(
    validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'image', image: 'https://exemple.test/x.png', alt: 'x' }] }))[
      'slides.0.blocks.0.image'
    ],
    'pas d’image distante',
  );
  assert.ok(
    validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'image', image: 'data:image/svg+xml;base64,PHN2Zy8+', alt: 'x' }] }))[
      'slides.0.blocks.0.image'
    ],
    'SVG refusé en PowerPoint',
  );
  assert.ok(validateTemplate(withSlide({ blocks: [{ id: 'b', type: 'text', text: 'x', x: 99 }] }))['slides.0.blocks.0.x']);
  assert.ok(
    validateTemplate(withSlide({ blocks: Array.from({ length: 21 }, (_, i) => ({ id: `b${i}`, type: 'text', text: 'x' })) }))[
      'slides.0.blocks'
    ],
  );
  assert.ok(validateTemplate({ ...ok, theme: { ...ok.theme, primary: 'bleu' } })['theme.primary']);
  assert.match(validateTemplate({ ...ok, theme: { ...ok.theme, primary: '#ffff99' } })['theme.primary'], /trop claire/);
  assert.ok(validateTemplate({ ...ok, theme: { ...ok.theme, text: '#cccccc' } })['theme.text']);
  assert.ok(validateTemplate({ ...ok, theme: { ...ok.theme, logo: 'https://exemple.test/logo.png' } })['theme.logo']);
  assert.ok(validateTemplate({ ...ok, footer: '{{secret}}' }).footer);
  assert.equal(isRasterImage(PNG), true);
  assert.equal(isRasterImage('data:image/svg+xml;base64,AAAA'), false);
  assert.ok(FIELDS.length >= 20 && LIST_SOURCES.length === 8);
});
