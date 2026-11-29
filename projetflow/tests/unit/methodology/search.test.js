import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, searchCards, paginate, suggest, matchesFilters } from '../../../src/modules/methodology/methodology-search.js';

const card = (n, extra = {}) => ({
  id: `mth_${n}`,
  code: `FM-${String(n).padStart(3, '0')}`,
  title: `Fiche ${n}`,
  shortDescription: '',
  longDescription: [],
  phase: 'planning',
  category: 'risks',
  type: 'method',
  language: 'fr',
  status: 'published',
  keywords: [],
  tags: [],
  objectives: [],
  steps: [],
  roles: [],
  references: [],
  targetRoles: [],
  deliverables: [],
  tools: [],
  standards: [],
  updatedAt: `2026-03-${String(n).padStart(2, '0')}T09:00:00Z`,
  usageStats: {},
  ...extra,
});
const risk = card(1, {
  title: 'Registre des risques',
  keywords: ['risque', 'registre'],
  tags: ['Criticité'],
  category: 'risks',
  objectives: ['Identifier les menaces'],
  references: [{ standard: 'pmbok', reference: 'Chapitre 11' }],
  standards: ['pmbok'],
  targetRoles: ['project_manager'],
  deliverables: ['risk_register'],
});
const agile = card(2, {
  title: 'Rétrospective agile',
  phase: 'improvement',
  category: 'agility',
  type: 'good_practice',
  keywords: ['rétro', 'équipe'],
  tags: ['Scrum'],
  shortDescription: 'Améliorer le fonctionnement de l’équipe',
  standards: ['agile'],
  targetRoles: ['team'],
});
const charter = card(3, {
  title: 'Charte de projet',
  phase: 'framing',
  category: 'governance',
  type: 'document_template',
  keywords: ['charte', 'cadrage'],
  longDescription: [{ type: 'paragraph', text: 'Le sponsor valide la charte avant le lancement.' }],
  steps: [{ id: 's1', title: 'Rédiger les objectifs', description: 'Avec le comité' }],
  status: 'draft',
});
const all = [risk, agile, charter];
const ids = (cards, criteria) => searchCards(cards, criteria).items.map((i) => i.card.id);

test('syntaxe : ET implicite, OU, exclusion (-mot et SAUF), phrase exacte, mots d’outil ignorés', () => {
  assert.deepEqual(
    parseQuery('risque registre').groups.map((g) => g.length),
    [1, 1],
  );
  assert.deepEqual(
    parseQuery('risque OU incident').groups.map((g) => g.length),
    [2],
  );
  assert.deepEqual(
    parseQuery('risque OU incident charte').groups.map((g) => g.length),
    [2, 1],
  );
  assert.deepEqual(parseQuery('risque -agile').exclude, ['agile']);
  assert.deepEqual(parseQuery('risque SAUF agile').exclude, ['agile']);
  assert.deepEqual(parseQuery('"registre des risques"').groups[0][0].terms, ['registre des risques']);
  assert.deepEqual(parseQuery('risque ET registre').groups.length, 2, 'ET explicite = implicite');
  assert.deepEqual(parseQuery('OU risque').groups.length, 1, 'OU initial ignoré');
  assert.deepEqual(parseQuery('   ').groups, []);
  assert.deepEqual(parseQuery('-').groups.length, 1, '« - » seul est un mot ordinaire');
});

test('plein texte : titre, mots-clés, tags, objectifs, références, description, contenu et étapes ; sans accent ni casse', () => {
  assert.deepEqual(ids(all, { text: 'RISQUES' }), ['mth_1']);
  assert.deepEqual(ids(all, { text: 'retro' }), ['mth_2'], 'accent ignoré : « rétro »');
  assert.deepEqual(ids(all, { text: 'scrum' }), ['mth_2'], 'tag');
  assert.deepEqual(ids(all, { text: 'menaces' }), ['mth_1'], 'objectif');
  assert.deepEqual(ids(all, { text: 'chapitre 11' }), ['mth_1'], 'référence');
  assert.deepEqual(ids(all, { text: 'fonctionnement' }), ['mth_2'], 'description courte');
  assert.deepEqual(ids(all, { text: 'sponsor lancement' }), ['mth_3'], 'contenu long, tous les mots exigés');
  assert.deepEqual(ids(all, { text: 'objectifs comité' }), ['mth_3'], 'étapes');
  assert.deepEqual(ids(all, { text: 'FM-002' }), ['mth_2'], 'code');
  assert.deepEqual(ids(all, { text: 'inexistant' }), []);
  assert.equal(ids(all, {}).length, 3, 'sans requête : tout');
});

test('opérateurs : OU élargit, exclusion retire, phrase exacte, combinaison', () => {
  assert.deepEqual(ids(all, { text: 'risque OU rétro' }).sort(), ['mth_1', 'mth_2']);
  assert.deepEqual(ids(all, { text: 'équipe -rétro' }), [], 'exclusion appliquée');
  assert.deepEqual(ids(all, { text: 'projet -risque' }), ['mth_3']);
  assert.deepEqual(ids(all, { text: 'projet SAUF charte' }), []);
  assert.deepEqual(ids(all, { text: '"charte de projet"' }), ['mth_3']);
  assert.deepEqual(ids(all, { text: '"projet de charte"' }), [], 'ordre des mots d’une phrase respecté');
  assert.deepEqual(ids(all, { text: 'risque OU charte -rétro' }).sort(), ['mth_1', 'mth_3']);
  assert.deepEqual(ids(all, { text: '(' }), [], 'caractère isolé : aucun résultat, aucune erreur');
});

test('filtres par phase, catégorie, type, rôle, livrable, norme, tag, langue, statut ; combinés avec le texte', () => {
  const f = (filters, text = '') => ids(all, { text, filters });
  assert.deepEqual(f({ phases: ['framing'] }), ['mth_3']);
  assert.deepEqual(f({ phases: ['improvement', 'framing'] }).sort(), ['mth_2', 'mth_3']);
  assert.deepEqual(f({ categories: ['agility'] }), ['mth_2']);
  assert.deepEqual(f({ types: ['document_template'] }), ['mth_3']);
  assert.deepEqual(f({ roles: ['project_manager'] }), ['mth_1']);
  assert.deepEqual(f({ deliverables: ['risk_register'] }), ['mth_1']);
  assert.deepEqual(f({ standards: ['pmbok'] }), ['mth_1'], 'norme déclarée ou citée dans les références');
  assert.deepEqual(f({ standards: ['agile'] }), ['mth_2']);
  assert.deepEqual(f({ tags: ['scrum'] }), ['mth_2'], 'tag sans casse');
  assert.deepEqual(f({ statuses: ['draft'] }), ['mth_3']);
  assert.deepEqual(f({ languages: ['en'] }), []);
  assert.deepEqual(f({ categories: ['risks'], phases: ['planning'] }, 'registre'), ['mth_1'], 'combinaison');
  assert.deepEqual(f({ categories: ['agility'] }, 'registre'), [], 'filtre et texte cumulés');
  assert.equal(matchesFilters(card(9, { relatedPhases: ['closure'] }), { phases: ['closure'] }), true, 'phase secondaire');
  assert.equal(matchesFilters(card(9, { reviewDue: true }), { reviewDue: true }), true);
});

test('tri : pertinence (titre avant contenu), titre, date, catégorie, popularité (partagée + locale)', () => {
  const a = card(1, { title: 'Autre', longDescription: [{ type: 'paragraph', text: 'planning détaillé' }] });
  const b = card(2, { title: 'Planning', category: 'planning' });
  const c = card(3, { title: 'Zèbre', category: 'budget', usageStats: { tasks: 5, duplications: 2 } });
  assert.deepEqual(ids([a, b, c], { text: 'planning' }), ['mth_2', 'mth_1'], 'un mot du titre pèse plus que le contenu');
  assert.deepEqual(ids([c, b, a], { sort: 'title' }), ['mth_1', 'mth_2', 'mth_3']);
  assert.deepEqual(ids([a, b, c], { sort: 'updatedAt' }), ['mth_3', 'mth_2', 'mth_1']);
  assert.deepEqual(ids([a, b, c], { sort: 'updatedAt', direction: 'asc' }), ['mth_1', 'mth_2', 'mth_3']);
  assert.deepEqual(ids([a, b, c], { sort: 'category' }), ['mth_3', 'mth_2', 'mth_1']);
  assert.deepEqual(ids([a, b, c], { sort: 'popularity' })[0], 'mth_3');
  assert.deepEqual(ids([a, b, c], { sort: 'popularity', localViews: { mth_1: 50 } })[0], 'mth_1', 'consultations locales prises en compte');
});

test('pagination progressive et suggestions par préfixe', () => {
  const many = Array.from({ length: 45 }, (_, i) => card(i + 1));
  const first = paginate(many, { page: 1, size: 20 });
  assert.deepEqual([first.items.length, first.total, first.shown, first.remaining, first.hasMore], [20, 45, 20, 25, true]);
  const last = paginate(many, { page: 3, size: 20 });
  assert.deepEqual([last.items.length, last.hasMore, last.remaining], [5, false, 0]);
  const out = suggest(all, 'RÉG', { labels: { risks: 'Risques', governance: 'Gouvernance' } });
  assert.deepEqual(
    out.map((s) => [s.text, s.kind]),
    [
      ['registre', 'keyword'],
      ['Registre des risques', 'title'],
    ],
    'préfixe d’abord, sans accent',
  );
  assert.deepEqual(suggest(all, 'r'), [], 'au moins deux caractères');
  assert.ok(suggest(all, 'scr').some((s) => s.text === 'Scrum' && s.kind === 'tag'));
  assert.ok(suggest(all, 'gouv', { labels: { governance: 'Gouvernance' } }).some((s) => s.kind === 'category'));
  assert.equal(suggest([card(1, { title: 'Risque' }), card(2, { title: 'risque' })], 'ris').length, 1, 'dédupliquées');
});
