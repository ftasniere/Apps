import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ENTITIES,
  FIELD_TYPES,
  validateDefinition,
  validateValues,
  computeFormulas,
  optionsOf,
  displayValue,
  visibleDefinitions,
} from '../../../src/modules/settings/custom-field-rules.js';

const def = (extra = {}) => ({
  id: `cfd_${extra.key ?? 'x'}`,
  entity: 'project',
  key: 'cost_center',
  label: 'Centre de coût',
  type: 'text',
  active: true,
  ...extra,
});
const ctx = {
  resourceIds: new Set(['res_1']),
  valueLists: [
    {
      id: 'lst_1',
      name: 'Domaines',
      values: [
        { code: 'rh', label: 'RH' },
        { code: 'fin', label: 'Finance' },
      ],
    },
  ],
};
const errs = (d, existing = []) => validateDefinition(d, existing, ctx);

test('entités et types de champs disponibles', () => {
  assert.deepEqual(
    ENTITIES.map((e) => e.code),
    ['project', 'task', 'risk', 'resource', 'decision', 'document', 'communication', 'stakeholder', 'meeting', 'weather', 'methodology'],
  );
  assert.deepEqual(
    FIELD_TYPES.map((t) => t.code),
    ['text', 'number', 'date', 'list', 'boolean', 'user', 'link', 'formula'],
  );
});

test('création d’un champ texte valide ; clé, libellé, entité et unicité par entité', () => {
  assert.deepEqual(errs(def()), {});
  assert.ok(errs(def({ key: 'Mauvaise Clé' })).key);
  assert.ok(errs(def({ label: '' })).label);
  assert.ok(errs(def({ entity: 'budget' })).entity);
  assert.ok(errs(def({ type: 'couleur' })).type);
  const existing = [def({ id: 'cfd_other', key: 'cost_center' })];
  assert.ok(errs(def({ id: 'cfd_new' }), existing).key, 'même clé, même entité');
  assert.deepEqual(errs(def({ id: 'cfd_new', entity: 'task' }), existing), {}, 'même clé sur une autre entité : autorisé');
});

test('création d’un champ liste : options en ligne ou liste de valeurs partagée', () => {
  assert.deepEqual(errs(def({ type: 'list', options: ['RH', 'Finance'] })), {});
  assert.deepEqual(errs(def({ type: 'list', listId: 'lst_1' })), {});
  assert.ok(errs(def({ type: 'list' })).options);
  assert.ok(errs(def({ type: 'list', options: ['A', 'A'] })).options);
  assert.match(errs(def({ type: 'list', listId: 'lst_inconnue' })).listId, /liste de valeurs/i);
  assert.deepEqual(optionsOf(def({ type: 'list', listId: 'lst_1' }), ctx.valueLists), [
    { code: 'rh', label: 'RH' },
    { code: 'fin', label: 'Finance' },
  ]);
  assert.deepEqual(optionsOf(def({ type: 'list', options: ['RH'] }), []), [{ code: 'RH', label: 'RH' }]);
});

test('création d’un champ conditionnel : visible / obligatoire selon un autre champ', () => {
  const known = [def({ key: 'domaine', type: 'list', options: ['RH', 'Finance'] })];
  const conditional = def({ key: 'budget_rh', type: 'number', visibleWhen: { field: 'domaine', op: 'eq', value: 'RH' } });
  assert.deepEqual(errs(conditional, known), {});
  assert.match(errs(def({ key: 'budget_rh', visibleWhen: { field: 'fantome', op: 'eq', value: 1 } }), known).visibleWhen, /champ inconnu/i);
  assert.ok(
    errs(def({ key: 'budget_rh', visibleWhen: { field: 'budget_rh', op: 'notEmpty' } }), known).visibleWhen,
    'pas d’auto-référence',
  );
  assert.deepEqual(
    errs(def({ key: 'justif', requiredWhen: { field: 'status', op: 'eq', value: 'at_risk' } }), known),
    {},
    'champs standards du projet utilisables',
  );
  assert.ok(errs(def({ key: 'justif', requiredWhen: { field: 'status', op: 'pareil', value: 'x' } }), known).requiredWhen);
});

test('règles de champ : booléens, valeurs par défaut', () => {
  assert.ok(errs(def({ showInList: 'oui' })).showInList);
  assert.ok(errs(def({ required: 1 })).required);
  assert.deepEqual(errs(def({ showInList: true, filterable: true, exportable: false, required: true })), {});
});

test('champ formule : expression valide, références numériques de la même entité, pas de cycle, jamais obligatoire', () => {
  const base = [def({ key: 'prix', type: 'number' }), def({ key: 'qte', type: 'number' }), def({ key: 'nom', type: 'text' })];
  assert.deepEqual(errs(def({ key: 'total', type: 'formula', expression: '[prix] * [qte]' }), base), {});
  assert.match(errs(def({ key: 'total', type: 'formula', expression: '[prix] *' }), base).expression, /incomplète|attendu/i);
  assert.match(errs(def({ key: 'total', type: 'formula', expression: '[inconnu] + 1' }), base).expression, /inconnu/i);
  assert.match(errs(def({ key: 'total', type: 'formula', expression: '[nom] + 1' }), base).expression, /numérique/i);
  assert.ok(errs(def({ key: 'total', type: 'formula', expression: '[prix]', required: true }), base).required);
  const cyc = [...base, def({ key: 'a_f', type: 'formula', expression: '[b_f] + 1' })];
  assert.match(errs(def({ key: 'b_f', type: 'formula', expression: '[a_f] + 1' }), cyc).expression, /circulaire/i);
  assert.match(errs(def({ key: 'alerte', type: 'formula', expression: 'alert(1)' }), base).expression, /inconnue/i);
});

test('valeurs : champ obligatoire', () => {
  const defs = [def({ required: true })];
  assert.ok(validateValues('project', {}, defs, ctx)['custom.cost_center']);
  assert.ok(validateValues('project', { cost_center: '  ' }, defs, ctx)['custom.cost_center']);
  assert.deepEqual(validateValues('project', { cost_center: 'CC-1' }, defs, ctx), {});
});

test('valeurs : types texte, nombre, date, liste, oui/non, utilisateur, lien', () => {
  const defs = [
    def({ key: 't_txt', type: 'text' }),
    def({ key: 't_num', type: 'number' }),
    def({ key: 't_date', type: 'date' }),
    def({ key: 't_list', type: 'list', listId: 'lst_1' }),
    def({ key: 't_inline', type: 'list', options: ['A', 'B'] }),
    def({ key: 't_bool', type: 'boolean' }),
    def({ key: 't_user', type: 'user' }),
    def({ key: 't_link', type: 'link' }),
  ];
  const ok = {
    t_txt: 'x',
    t_num: 3.5,
    t_date: '2026-03-09',
    t_list: 'rh',
    t_inline: 'A',
    t_bool: false,
    t_user: 'res_1',
    t_link: 'https://exemple.test/doc',
  };
  assert.deepEqual(validateValues('project', ok, defs, ctx), {});
  const bad = {
    t_txt: 'x'.repeat(501),
    t_num: 'abc',
    t_date: '09/03/2026',
    t_list: 'inconnu',
    t_inline: 'C',
    t_bool: 'oui',
    t_user: 'res_X',
    t_link: 'javascript:alert(1)',
  };
  const errors = validateValues('project', bad, defs, ctx);
  for (const key of Object.keys(bad)) assert.ok(errors[`custom.${key}`], key);
  assert.ok(validateValues('project', { t_link: 'ftp://exemple.test' }, defs, ctx)['custom.t_link']);
  assert.ok(validateValues('project', { t_num: Number.NaN }, defs, ctx)['custom.t_num']);
});

test('valeurs : champ conditionnel masqué ⇒ ni exigé ni conservé ; visible ⇒ contrôlé', () => {
  const defs = [
    def({ key: 'domaine', type: 'list', options: ['RH', 'Finance'] }),
    def({
      key: 'budget_rh',
      type: 'number',
      requiredWhen: { field: 'domaine', op: 'eq', value: 'RH' },
      visibleWhen: { field: 'domaine', op: 'eq', value: 'RH' },
    }),
  ];
  assert.deepEqual(validateValues('project', { domaine: 'Finance' }, defs, ctx), {});
  assert.ok(validateValues('project', { domaine: 'RH' }, defs, ctx)['custom.budget_rh']);
  assert.deepEqual(validateValues('project', { domaine: 'RH', budget_rh: 10 }, defs, ctx), {});
  assert.deepEqual(
    visibleDefinitions(defs, { custom: { domaine: 'Finance' } }).map((d) => d.key),
    ['domaine'],
  );
  assert.deepEqual(
    visibleDefinitions(defs, { custom: { domaine: 'RH' } }).map((d) => d.key),
    ['domaine', 'budget_rh'],
  );
});

test('valeurs : obligatoire conditionnel sur un champ standard (ex. statut)', () => {
  const defs = [def({ key: 'justif', requiredWhen: { field: 'status', op: 'eq', value: 'at_risk' } })];
  assert.deepEqual(validateValues('project', {}, defs, ctx, { entityValues: { status: 'in_progress' } }), {});
  assert.ok(validateValues('project', {}, defs, ctx, { entityValues: { status: 'at_risk' } })['custom.justif']);
});

test('valeurs : champs désactivés et valeurs historiques ne cassent jamais l’enregistrement', () => {
  const inactive = def({ key: 'ancien', required: true, active: false });
  assert.deepEqual(validateValues('project', {}, [inactive], ctx), {}, 'un champ désactivé n’est plus exigé');
  assert.deepEqual(validateValues('project', { ancien: 'reste' }, [inactive], ctx), {}, 'sa valeur existante est tolérée');
  assert.ok(validateValues('project', { fantome: 1 }, [inactive], ctx)['custom.fantome'], 'clé jamais définie : refusée');
  const list = def({ key: 'domaine', type: 'list', options: ['RH'] });
  assert.ok(validateValues('project', { domaine: 'Achats' }, [list], ctx)['custom.domaine']);
  assert.deepEqual(
    validateValues('project', { domaine: 'Achats' }, [list], ctx, { previous: { domaine: 'Achats' } }),
    {},
    'option retirée mais valeur inchangée',
  );
});

test('valeurs : seuls les champs de l’entité concernée s’appliquent', () => {
  const defs = [def({ key: 'cout', entity: 'task', required: true })];
  assert.deepEqual(validateValues('project', {}, defs, ctx), {});
  assert.ok(validateValues('task', {}, defs, ctx)['custom.cout']);
});

test('formules calculées à l’enregistrement ; une valeur fournie est ignorée', () => {
  const defs = [
    def({ key: 'prix', type: 'number' }),
    def({ key: 'qte', type: 'number' }),
    def({ key: 'total', type: 'formula', expression: '[prix] * [qte]' }),
  ];
  assert.deepEqual(computeFormulas({ prix: 10, qte: 3, total: 999 }, defs), { prix: 10, qte: 3, total: 30 });
  assert.deepEqual(computeFormulas({ prix: 10 }, defs), { prix: 10 }, 'référence vide : pas de valeur');
  const chain = [...defs, def({ key: 'ttc', type: 'formula', expression: '[total] * 1,2' })];
  assert.equal(computeFormulas({ prix: 10, qte: 1 }, chain).ttc, 12);
});

test('affichage lisible d’une valeur', () => {
  assert.equal(displayValue(def({ type: 'boolean' }), true, ctx), 'Oui');
  assert.equal(displayValue(def({ type: 'boolean' }), false, ctx), 'Non');
  assert.equal(displayValue(def({ type: 'list', listId: 'lst_1' }), 'rh', ctx), 'RH');
  assert.equal(
    displayValue(def({ type: 'user' }), 'res_1', { ...ctx, resourceNames: new Map([['res_1', 'Alex Exemple']]) }),
    'Alex Exemple',
  );
  assert.equal(displayValue(def({ type: 'text' }), undefined, ctx), '—');
  assert.equal(displayValue(def({ type: 'number' }), 12.5, ctx), '12,5');
});
