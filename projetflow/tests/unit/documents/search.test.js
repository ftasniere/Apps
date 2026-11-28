import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paginate, searchDocuments } from '../../../src/modules/documents/document-search.js';
import { newDocumentRecord } from '../../../src/modules/documents/document-model.js';

let n = 0;
const make = (extra) =>
  newDocumentRecord(
    { projectId: 'prj_1', type: 'charter', title: 'Doc', ...extra },
    { id: `doc_${(n += 1)}`, now: `2026-03-0${(n % 9) + 1}T10:00:00.000Z` },
  );
const docs = [
  make({
    title: 'Charte du projet Atlas',
    tags: ['gouvernance'],
    keywords: ['lancement'],
    phase: 'initiation',
    status: 'published',
    description: 'Cadre général',
    authorId: 'res_A',
    type: 'charter',
  }),
  make({
    title: 'Plan de communication',
    tags: ['comm'],
    phase: 'execution',
    status: 'draft',
    type: 'communication_plan',
    description: 'Parties prenantes',
  }),
  make({
    title: 'Compte rendu comité',
    tags: ['comité', 'gouvernance'],
    phase: 'execution',
    status: 'validated',
    type: 'minutes',
    indexedText: 'Le budget a été approuvé à l’unanimité',
    reviewers: ['res_R'],
  }),
  make({ title: 'Bilan', projectId: 'prj_2', status: 'archived', type: 'closure_report', confidentiality: 'restricted' }),
];
const titles = (result) => result.items.map((d) => d.title);

test('recherche plein texte : titre, description, tags, mots-clés et texte indexé, insensible aux accents et à la casse', () => {
  assert.deepEqual(titles(searchDocuments(docs, { text: 'ATLAS' })), ['Charte du projet Atlas']);
  assert.deepEqual(titles(searchDocuments(docs, { text: 'cadre general' })), ['Charte du projet Atlas']);
  assert.deepEqual(titles(searchDocuments(docs, { text: 'comite' })), ['Compte rendu comité']);
  assert.deepEqual(titles(searchDocuments(docs, { text: 'lancement' })), ['Charte du projet Atlas']);
  assert.deepEqual(
    titles(searchDocuments(docs, { text: 'unanimite budget' })),
    ['Compte rendu comité'],
    'tous les mots, dans n’importe quel ordre',
  );
  assert.equal(searchDocuments(docs, { text: 'introuvable' }).total, 0);
});

test('pertinence : un mot dans le titre passe avant le même mot dans la description', () => {
  const list = [make({ title: 'Annexe', description: 'budget détaillé' }), make({ title: 'Budget du projet', description: '' })];
  assert.equal(searchDocuments(list, { text: 'budget' }).items[0].title, 'Budget du projet');
});

test('filtres : projet, type, phase, statut, tag, mot-clé, relecteur, auteur, confidentialité', () => {
  const by = (filters) => titles(searchDocuments(docs, { filters }));
  assert.deepEqual(by({ projectIds: ['prj_2'], includeArchived: true }), ['Bilan']);
  assert.deepEqual(by({ types: ['minutes'] }), ['Compte rendu comité']);
  assert.equal(by({ phases: ['execution'] }).length, 2);
  assert.deepEqual(by({ statuses: ['published'] }), ['Charte du projet Atlas']);
  assert.equal(by({ tags: ['gouvernance'] }).length, 2);
  assert.deepEqual(by({ keywords: ['lancement'] }), ['Charte du projet Atlas']);
  assert.deepEqual(by({ reviewerId: 'res_R' }), ['Compte rendu comité']);
  assert.deepEqual(by({ authorId: 'res_A' }), ['Charte du projet Atlas']);
  assert.deepEqual(by({ confidentiality: ['restricted'], includeArchived: true }), ['Bilan']);
});

test('filtres combinés (ET) et avec recherche', () => {
  assert.deepEqual(titles(searchDocuments(docs, { text: 'gouvernance', filters: { phases: ['execution'], types: ['minutes'] } })), [
    'Compte rendu comité',
  ]);
  assert.equal(searchDocuments(docs, { filters: { phases: ['execution'], statuses: ['published'] } }).total, 0);
});

test('archivés et supprimés sont exclus par défaut ; l’option les inclut', () => {
  const all = [...docs, make({ title: 'Supprimé', status: 'deleted', deletedAt: '2026-03-01T00:00:00Z' })];
  assert.equal(searchDocuments(all, {}).total, 3);
  assert.equal(searchDocuments(all, { filters: { includeArchived: true } }).total, 4);
  assert.equal(searchDocuments(all, { filters: { includeArchived: true, includeDeleted: true } }).total, 5);
});

test('statut affiché : un document publié expiré se trouve avec le filtre « obsolète »', () => {
  const list = [make({ title: 'Ancien', status: 'published', expiresAt: '2026-01-01' })];
  assert.equal(searchDocuments(list, { filters: { statuses: ['obsolete'] } }, { today: '2026-06-01' }).total, 1);
  assert.equal(searchDocuments(list, { filters: { statuses: ['published'] } }, { today: '2026-06-01' }).total, 0);
});

test('filtre par période (date de mise à jour) et par objet lié, documents orphelins', () => {
  const list = [
    make({ title: 'A', updatedAt: '2026-03-01T10:00:00.000Z', linkedEntities: [{ type: 'risk', id: 'rsk_1' }] }),
    make({ title: 'B', updatedAt: '2026-04-15T10:00:00.000Z' }),
  ];
  assert.deepEqual(titles(searchDocuments(list, { filters: { from: '2026-04-01', to: '2026-04-30' } })), ['B']);
  assert.deepEqual(titles(searchDocuments(list, { filters: { linked: { type: 'risk', id: 'rsk_1' } } })), ['A']);
  assert.deepEqual(titles(searchDocuments(list, { filters: { orphans: true } })), ['B']);
});

test('tris : titre, date, version, type, statut ; direction', () => {
  const list = [
    make({ title: 'b', version: '1.10', type: 'minutes' }),
    make({ title: 'a', version: '1.9', type: 'charter' }),
    make({ title: 'c', version: '2.0', type: 'closure_report' }),
  ];
  const order = (key, direction = 'asc') => titles(searchDocuments(list, { sort: { key, direction } }));
  assert.deepEqual(order('title'), ['a', 'b', 'c']);
  assert.deepEqual(order('title', 'desc'), ['c', 'b', 'a']);
  assert.deepEqual(order('version'), ['a', 'b', 'c']);
  assert.equal(order('type').length, 3);
});

test('pagination : pages et « afficher plus »', () => {
  const many = Array.from({ length: 55 }, (_, i) => make({ title: `Doc ${String(i).padStart(2, '0')}` }));
  const p1 = paginate(searchDocuments(many, { sort: { key: 'title', direction: 'asc' } }).items, { page: 1, size: 20 });
  assert.deepEqual([p1.items.length, p1.total, p1.remaining, p1.hasMore], [20, 55, 35, true]);
  const p3 = paginate(searchDocuments(many, { sort: { key: 'title', direction: 'asc' } }).items, { page: 3, size: 20 });
  assert.deepEqual([p3.items.length, p3.remaining, p3.hasMore], [15, 0, false]);
});

test('performance : 5 000 documents recherchés et filtrés en moins de 300 ms', () => {
  const big = Array.from({ length: 5000 }, (_, i) =>
    make({
      title: `Document ${i}`,
      tags: [`t${i % 50}`],
      indexedText: `texte numéro ${i} budget`,
      phase: i % 2 ? 'execution' : 'initiation',
    }),
  );
  const t = performance.now();
  const result = searchDocuments(big, { text: 'budget 4999', filters: { phases: ['execution'] } });
  const ms = performance.now() - t;
  assert.equal(result.total, 1);
  assert.ok(ms < 300, `${Math.round(ms)} ms`);
});
