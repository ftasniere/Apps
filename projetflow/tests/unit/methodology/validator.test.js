import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCard, validateTaxonomyList } from '../../../src/modules/methodology/methodology-validator.js';
import {
  DEFAULT_TAXONOMY,
  canTransition,
  canSeeCard,
  compareVersions,
  diffVersions,
  nextVersion,
  nextReviewDate,
  snapshotOf,
  blocksToText,
  TRANSITIONS,
  reviewDue,
} from '../../../src/modules/methodology/methodology-model.js';

const taxonomy = Object.fromEntries(Object.entries(DEFAULT_TAXONOMY).map(([k, v]) => [k, [...v]]));
const base = (extra = {}) => ({
  id: 'mth_1',
  title: 'Registre des risques',
  status: 'draft',
  phase: 'planning',
  category: 'risks',
  type: 'method',
  language: 'fr',
  ...extra,
});
const check = (extra, ctx = { taxonomy }) => validateCard(base(extra), ctx);

test('minimum requis : titre, phase, catégorie, type et statut ; valeurs de la taxonomie', () => {
  assert.equal(check({}).valid, true);
  for (const field of ['title', 'phase', 'category', 'type']) assert.ok(check({ [field]: '' }).errors[field], field);
  assert.ok(check({ status: 'inconnu' }).errors.status);
  assert.ok(check({ phase: 'weekend' }).errors.phase);
  assert.ok(check({ category: 'magie' }).errors.category);
  assert.ok(check({ type: 'autre' }).errors.type);
  assert.ok(check({ maturityLevel: 'dieu' }).errors.maturityLevel);
  assert.ok(check({ language: 'xx' }).errors.language);
  assert.ok(check({ title: 'x'.repeat(161) }).errors.title);
  assert.equal(check({ phase: 'weekend' }, {}).valid, true, 'sans taxonomie fournie : non contrôlé');
});

test('listes, étapes, rôles et blocs : types, tailles et doublons contrôlés ; jamais de HTML interprété', () => {
  assert.ok(check({ targetRoles: ['inconnu'] }).errors.targetRoles);
  assert.ok(check({ standards: ['pmbok', 'pmbok'] }).errors.standards);
  assert.ok(check({ objectives: [''] }).errors.objectives);
  assert.ok(check({ rules: Array.from({ length: 51 }, () => 'x') }).errors.rules);
  assert.ok(check({ keywords: ['x'.repeat(41)] }).errors.keywords);
  assert.ok(check({ steps: [{ id: 's', title: '' }] }).errors['steps.0.title']);
  assert.ok(check({ roles: [{ role: '' }] }).errors['roles.0.role']);
  assert.ok(check({ longDescription: [{ type: 'html', text: '<b>x</b>' }] }).errors['longDescription.0'], 'type de bloc inconnu : refusé');
  assert.ok(check({ longDescription: [{ type: 'list', items: [''] }] }).errors['longDescription.0']);
  assert.ok(check({ longDescription: [{ type: 'paragraph', text: '' }] }).errors['longDescription.0']);
  assert.equal(
    check({ longDescription: [{ type: 'paragraph', text: '<script>alert(1)</script>' }] }).valid,
    true,
    'du texte, conservé tel quel (échappé au rendu)',
  );
  assert.equal(
    blocksToText([
      { type: 'heading', text: 'T' },
      { type: 'list', items: ['a', 'b'] },
    ]),
    'T\n- a\n- b',
  );
});

test('références, liens et fiches liées : normes connues, liens http(s) seulement, fiches et modèles existants', () => {
  assert.ok(check({ references: [{ standard: 'inconnu', reference: 'p.3' }] }).errors['references.0.standard']);
  assert.ok(check({ references: [{ standard: 'pmbok', reference: '' }] }).errors['references.0.reference']);
  assert.ok(check({ references: [{ standard: 'pmbok', reference: 'p.3', url: 'javascript:alert(1)' }] }).errors['references.0.url']);
  assert.ok(check({ linkedDocuments: [{ title: 'Guide', url: 'file:///etc/passwd' }] }).errors['linkedDocuments.0.url']);
  assert.ok(check({ linkedDocuments: [{ title: '', url: 'https://exemple.test' }] }).errors['linkedDocuments.0.title']);
  assert.equal(
    check({
      linkedDocuments: [{ title: 'Guide', url: 'https://exemple.test/guide' }],
      references: [{ standard: 'pmbok', reference: 'p.3', url: 'https://exemple.test' }],
    }).valid,
    true,
  );
  assert.ok(check({ relatedMethodCards: ['mth_1'] }).errors.relatedMethodCards, 'une fiche ne se lie pas à elle-même');
  assert.ok(check({ relatedMethodCards: ['mth_9'] }, { taxonomy, cardIds: new Set(['mth_1']) }).errors.relatedMethodCards);
  assert.ok(check({ linkedTemplates: ['mtt_9'] }, { taxonomy, templateIds: new Set() }).errors.linkedTemplates);
  assert.ok(check({ authorId: 'res_x' }, { taxonomy, resourceIds: new Set() }).errors.authorId);
  assert.ok(check({ reviewDueAt: '2026-02-30' }).errors.reviewDueAt);
});

test('taxonomie : codes, libellés, doublons, au moins un élément actif pour phases, catégories et types', () => {
  assert.deepEqual(validateTaxonomyList('phases', [{ code: 'framing', label: 'Cadrage' }]), {});
  assert.ok(validateTaxonomyList('phases', [{ code: 'Bad Code', label: 'x' }])['0.code']);
  assert.ok(
    validateTaxonomyList('phases', [
      { code: 'a1', label: 'x' },
      { code: 'a1', label: 'y' },
    ])['1.code'],
  );
  assert.ok(validateTaxonomyList('phases', [{ code: 'a1', label: '' }])['0.label']);
  assert.ok(validateTaxonomyList('categories', [{ code: 'a1', label: 'x', active: false }]).items, 'au moins un actif');
  assert.deepEqual(validateTaxonomyList('tags', []), {}, 'les tags peuvent être vides');
  assert.ok(validateTaxonomyList('secrets', []).list);
  assert.ok(validateTaxonomyList('tags', 'x').items);
});

test('cycle de vie : transitions autorisées, visibilité par profil, version, revue périodique', () => {
  assert.equal(canTransition('draft', 'published'), false, 'pas de publication directe');
  assert.equal(canTransition('validated', 'published'), true);
  assert.equal(canTransition('published', 'draft'), true, 'dépublication');
  assert.deepEqual(TRANSITIONS.deleted, []);
  for (const status of ['draft', 'in_review', 'to_validate', 'validated', 'archived'])
    assert.equal(canSeeCard({ status }, 'user'), false, status);
  for (const status of ['published', 'obsolete']) assert.equal(canSeeCard({ status }, 'user'), true, status);
  assert.equal(canSeeCard({ status: 'draft' }, 'manager'), true);
  assert.equal(canSeeCard({ status: 'deleted' }, 'manager'), false);
  assert.equal(canSeeCard({ status: 'deleted' }, 'admin'), true);
  assert.equal(canSeeCard({ status: 'published', deletedAt: '2026-01-01' }, 'user'), false);
  assert.deepEqual([nextVersion('1.0'), nextVersion('1.9'), nextVersion('1.4', 'major')], ['1.1', '1.10', '2.0']);
  assert.equal(compareVersions('1.10', '1.9') > 0, true);
  assert.equal(nextReviewDate('2026-03-31', 12), '2027-03-31');
  assert.equal(nextReviewDate('2026-01-31', 1), '2026-03-03', 'débordement de mois toléré (revue : date indicative)');
  assert.equal(reviewDue({ status: 'published', reviewDueAt: '2026-01-01' }, '2026-02-01'), true);
  assert.equal(reviewDue({ status: 'draft', reviewDueAt: '2026-01-01' }, '2026-02-01'), false);
  const a = snapshotOf(base({ keywords: ['a'], lock: { x: 1 }, comments: [1] }), { at: 'T' });
  assert.equal('lock' in a.fields || 'comments' in a.fields, false, 'verrou et commentaires hors versions');
  assert.deepEqual(
    diffVersions(a, snapshotOf(base({ keywords: ['b'] }), { at: 'T' })).map((d) => d.field),
    ['keywords'],
  );
});
