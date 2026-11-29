import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHANNELS,
  COMM_STATUSES,
  TRANSITIONS,
  canTransition,
  buildMatrix,
  quadrantOf,
  coverage,
  occurrences,
  prepareDelivery,
  fingerprintOf,
  isLate,
  isEmail,
  MESSAGE_VARIABLES,
  MESSAGE_BLOCKS,
} from '../../../src/modules/communication/communication-model.js';
import { validateBody, renderBody, vocabularyOf } from '../../../src/modules/documents/document-template-engine.js';

test('cycle de vie : la diffusion n’est atteignable que depuis « validé » ou « programmé »', () => {
  const codes = COMM_STATUSES.map((s) => s.code);
  assert.deepEqual(codes, ['draft', 'in_review', 'validated', 'scheduled', 'sent', 'archived']);
  const reachSent = codes.filter((from) => canTransition(from, 'sent'));
  assert.deepEqual(reachSent, ['validated', 'scheduled']);
  assert.equal(canTransition('draft', 'sent'), false);
  assert.equal(canTransition('in_review', 'sent'), false);
  assert.deepEqual(TRANSITIONS.archived, [], 'un document archivé est terminal');
  for (const to of Object.values(TRANSITIONS).flat()) assert.ok(codes.includes(to), to);
});

test('matrice : le seuil sépare les quatre quadrants, la grille ignore les parties prenantes supprimées', () => {
  assert.equal(quadrantOf({ influence: 5, interest: 5 }), 'manage_closely');
  assert.equal(quadrantOf({ influence: 5, interest: 2 }), 'keep_satisfied');
  assert.equal(quadrantOf({ influence: 2, interest: 5 }), 'keep_informed');
  assert.equal(quadrantOf({ influence: 2, interest: 2 }), 'monitor');
  assert.equal(quadrantOf({ influence: 3, interest: 3 }), 'manage_closely', 'seuil inclus');
  assert.equal(quadrantOf({ influence: 3, interest: 3 }, 4), 'monitor', 'seuil réglable');
  const people = [
    { id: 'a', influence: 5, interest: 5 },
    { id: 'b', influence: 5, interest: 5 },
    { id: 'c', influence: 1, interest: 2 },
    { id: 'd', influence: 4, interest: 1, deletedAt: '2026-01-01T00:00:00Z' },
  ];
  const matrix = buildMatrix(people);
  assert.equal(matrix.cells.length, 25);
  assert.equal(matrix.total, 3);
  assert.deepEqual(
    matrix.cells.find((c) => c.influence === 5 && c.interest === 5).items.map((s) => s.id),
    ['a', 'b'],
  );
  assert.deepEqual(
    matrix.quadrants.monitor.map((s) => s.id),
    ['c'],
  );
  assert.deepEqual(matrix.quadrants.keep_satisfied, []);
});

test('couverture : seules les communications envoyées dans la fréquence attendue comptent', () => {
  const people = [
    { id: 's1', name: 'A', communicationFrequency: 'weekly' },
    { id: 's2', name: 'B', communicationFrequency: 'weekly' },
    { id: 's3', name: 'C', communicationFrequency: 'once' },
    { id: 's4', name: 'D', communicationFrequency: 'monthly' },
    { id: 's5', name: 'Supprimé', communicationFrequency: 'weekly', deletedAt: '2026-01-01T00:00:00Z' },
  ];
  const comms = [
    { status: 'sent', sentAt: '2026-03-01T09:00:00Z', stakeholders: ['s1', 's3'] },
    { status: 'sent', sentAt: '2026-02-01T09:00:00Z', stakeholders: ['s2'] },
    { status: 'validated', sentAt: null, stakeholders: ['s4'] },
  ];
  const result = coverage(people, comms, '2026-03-05');
  assert.deepEqual(
    result.rows.map((r) => [r.id, r.covered]),
    [
      ['s1', true],
      ['s2', false],
      ['s3', true],
      ['s4', false],
    ],
  );
  assert.deepEqual([result.covered, result.total, result.rate], [2, 4, 50]);
  assert.equal(coverage([], [], '2026-03-05').rate, null, 'aucune partie prenante : pas de taux');
});

test('récurrence : occurrences calculées, bornées par la date de fin et par un plafond', () => {
  const weekly = { scheduledAt: '2026-03-02T09:00:00Z', recurrence: { frequency: 'weekly', until: '2026-03-23' } };
  assert.deepEqual(occurrences(weekly, '2026-03-01', '2026-12-31'), ['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23']);
  assert.deepEqual(occurrences(weekly, '2026-03-10', '2026-03-20'), ['2026-03-16']);
  const monthly = { scheduledAt: '2026-01-31T09:00:00Z', recurrence: { frequency: 'monthly' } };
  assert.equal(occurrences(monthly, '2026-01-01', '2026-06-30').length, 6);
  assert.deepEqual(
    occurrences(monthly, '2026-01-01', '2026-04-30'),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'],
    'jamais reporté au mois suivant',
  );
  assert.deepEqual(
    occurrences({ scheduledAt: '2026-11-30T09:00:00Z', recurrence: { frequency: 'quarterly' } }, '2026-11-01', '2027-12-31'),
    ['2026-11-30', '2027-02-28', '2027-05-30', '2027-08-30', '2027-11-30'],
  );
  assert.deepEqual(occurrences({ scheduledAt: '2026-03-02T09:00:00Z' }, '2026-03-01', '2026-03-31'), ['2026-03-02']);
  assert.deepEqual(occurrences({ recurrence: { frequency: 'weekly' } }, '2026-03-01', '2026-03-31'), [], 'sans date : rien');
  assert.equal(
    occurrences({ scheduledAt: '2020-01-01T00:00:00Z', recurrence: { frequency: 'weekly' } }, '2020-01-01', '2030-01-01').length,
    120,
  );
});

test('empreinte : change avec le contenu, pas avec l’ordre des destinataires', async () => {
  const base = {
    id: 'com_1',
    type: 'info_note',
    title: 'Titre',
    audience: 'sponsor',
    channel: 'email',
    content: 'Texte',
    stakeholders: ['b', 'a'],
  };
  const first = await fingerprintOf(base);
  assert.match(first, /^sha256:[0-9a-f]{64}$/);
  assert.equal(await fingerprintOf({ ...base, stakeholders: ['a', 'b'] }), first);
  for (const patch of [
    { content: 'Texte modifié' },
    { title: 'Autre' },
    { channel: 'teams' },
    { audience: 'users' },
    { stakeholders: ['a'] },
  ])
    assert.notEqual(await fingerprintOf({ ...base, ...patch }), first, JSON.stringify(patch));
});

test('retard : seule une communication non envoyée dont la date est passée est en retard', () => {
  assert.equal(isLate({ status: 'validated', scheduledAt: '2026-03-01T10:00:00Z' }, '2026-03-02'), true);
  assert.equal(isLate({ status: 'validated', scheduledAt: '2026-03-02T10:00:00Z' }, '2026-03-02'), false);
  assert.equal(isLate({ status: 'sent', scheduledAt: '2026-03-01T10:00:00Z' }, '2026-03-02'), false);
  assert.equal(isLate({ status: 'draft' }, '2026-03-02'), false);
});

test('préparation de diffusion : lien mailto encodé, adresses en copie cachée, jamais d’envoi', () => {
  const comm = { channel: 'email', title: 'Point & suite : 50 %', content: 'Ligne 1\nLigne 2 <b>gras</b>' };
  const out = prepareDelivery(comm, ['a@exemple.test', 'a@exemple.test', 'pas-une-adresse', ' b@exemple.test ']);
  assert.equal(out.mode, 'mailto');
  assert.deepEqual(out.recipients, ['a@exemple.test', 'b@exemple.test']);
  assert.ok(out.mailto.startsWith('mailto:?subject='));
  assert.ok(out.mailto.includes('bcc=a%40exemple.test%2Cb%40exemple.test'));
  assert.ok(!out.mailto.includes('<b>'), 'aucun caractère brut dans le lien');
  assert.equal(new URL(out.mailto).protocol, 'mailto:');
  const long = prepareDelivery({ ...comm, content: 'x'.repeat(5000) }, []);
  assert.equal(long.truncated, true);
  assert.ok(long.mailto.length < 2500);
  assert.equal(prepareDelivery({ ...comm, channel: 'teams' }, []).mode, 'copy');
  assert.equal(prepareDelivery({ ...comm, channel: 'intranet' }, []).mailto, undefined);
  assert.equal(CHANNELS.find((c) => c.code === 'email').delivery, 'mailto');
  assert.equal(isEmail('x@y.fr'), true);
  assert.equal(isEmail('x@y'), false);
  assert.equal(isEmail('x y@z.fr'), false);
});

test('vocabulaire des modèles de message : variables fermées, aucune expression, blocs répétés', () => {
  const vocab = vocabularyOf(MESSAGE_VARIABLES, MESSAGE_BLOCKS);
  assert.deepEqual(
    validateBody('Réunion {{reunion.titre}} le {{reunion.date}}\n{{#actions}}- {{titre}} ({{responsable}})\n{{/actions}}', vocab),
    [],
  );
  assert.ok(validateBody('{{projet.budget.prevu}}', vocab).length, 'variable du module Documents hors vocabulaire');
  assert.ok(validateBody('{{constructor}}', vocab).length);
  assert.ok(validateBody('{{#actions}}{{sujet}}{{/actions}}', vocab).length, 'variable d’un autre bloc');
  const data = { reunion: { titre: '<script>alert(1)</script>' }, actions: [{ titre: 'A', responsable: 'Alex', echeance: '2026-03-02' }] };
  const text = renderBody('{{reunion.titre}}\n{{#actions}}- {{titre}} / {{responsable}}\n{{/actions}}', data, vocab);
  assert.equal(text, '<script>alert(1)</script>\n- A / Alex', 'valeur conservée comme texte, jamais interprétée');
});
