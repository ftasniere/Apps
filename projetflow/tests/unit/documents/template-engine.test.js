import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCKS,
  VARIABLES,
  parseBlocks,
  renderBody,
  toHtml,
  toMarkdown,
  validateBody,
} from '../../../src/modules/documents/document-template-engine.js';

const data = {
  projet: {
    nom: 'Refonte <portail>',
    code: 'PRJ-1',
    chef: 'Alex',
    sponsor: 'Sam',
    debut: '02/03/2026',
    fin: '31/12/2026',
    phase: 'Initialisation',
    avancement: '40 %',
    statut: 'En cours',
    description: 'Cadre',
    budget: { prevu: '10 000,00 EUR', engage: '4 000,00 EUR', consomme: '2 000,00 EUR' },
  },
  document: { titre: 'Charte', version: '1.0' },
  organisation: { nom: 'Acme' },
  date: { jour: '15/04/2026' },
  risques: [{ titre: 'Fournisseur', criticite: '16 · Critique', statut: 'Ouvert' }],
  decisions: [{ sujet: 'Hébergeur', statut: 'Approuvée', date: '10/04/2026' }],
  jalons: [{ nom: 'Go', date: '01/06/2026' }],
};

test('les variables disponibles couvrent le projet, le sponsor, le chef de projet, les dates, la phase, l’avancement, le budget, risques, décisions et jalons', () => {
  const names = VARIABLES.map((v) => v.name);
  for (const n of [
    'projet.nom',
    'projet.code',
    'projet.sponsor',
    'projet.chef',
    'projet.debut',
    'projet.fin',
    'projet.phase',
    'projet.avancement',
    'projet.budget.prevu',
    'document.titre',
    'date.jour',
  ])
    assert.ok(names.includes(n), n);
  assert.deepEqual(Object.keys(BLOCKS).sort(), ['decisions', 'jalons', 'risques']);
});

test('validation : variable inconnue, bloc inconnu ou non fermé, imbrication et variable de bloc hors bloc sont refusés', () => {
  assert.deepEqual(validateBody('Projet {{projet.nom}} ({{projet.code}})'), []);
  assert.match(validateBody('{{inconnue}}')[0], /inconnue/);
  assert.match(validateBody('{{#risques}}{{titre}}')[0], /fermé|fin/i);
  assert.match(validateBody('{{#alien}}x{{/alien}}')[0], /alien/);
  assert.match(validateBody('{{#risques}}{{#decisions}}x{{/decisions}}{{/risques}}')[0], /imbriqu/i);
  assert.match(validateBody('{{titre}}')[0], /titre/, 'variable d’élément hors bloc');
  assert.match(validateBody('{{/risques}}')[0], /ouvert|début/i);
  assert.ok(validateBody('x'.repeat(30_000)).some((m) => /dépasser/.test(m)));
});

test('rendu : variables substituées, blocs répétés, valeur absente → tiret, jamais d’exécution', () => {
  const text = renderBody(
    '# {{document.titre}} v{{document.version}}\n\nProjet : {{projet.nom}}\n\n{{#risques}}- {{titre}} ({{criticite}})\n{{/risques}}\n{{#jalons}}- {{nom}} : {{date}}\n{{/jalons}}\nInconnu : {{projet.sponsor}}',
    data,
  );
  assert.match(text, /^# Charte v1\.0/);
  assert.match(text, /- Fournisseur \(16 · Critique\)/);
  assert.match(text, /- Go : 01\/06\/2026/);
  assert.equal(renderBody('{{projet.budget.prevu}}', { projet: { budget: {} } }), '—', 'valeur absente');
  assert.equal(renderBody('{{#risques}}x{{/risques}}', { risques: [] }), '', 'bloc vide');
  // Une valeur n'est jamais réinterprétée : elle ne peut ni ouvrir un bloc ni injecter une variable.
  assert.equal(
    renderBody('{{projet.nom}}', { projet: { nom: '{{#risques}}{{/risques}}' }, risques: [{ titre: 'X' }] }),
    '{{#risques}}{{/risques}}',
  );
  assert.doesNotMatch(renderBody('{{projet.nom}}', { projet: { nom: 'a\nb' } }), /\n/, 'les retours à la ligne d’une valeur sont aplatis');
});

test('HTML généré : tout contenu est échappé, aucun script ni gestionnaire, CSP restrictive intégrée', () => {
  const blocks = parseBlocks(
    renderBody('# {{projet.nom}}\n\n- {{projet.description}}', {
      projet: { nom: '<img src=x onerror=alert(1)>', description: '</li><script>alert(1)</script>' },
    }),
  );
  const html = toHtml(blocks, { title: 'Titre <b>', lang: 'fr' });
  assert.doesNotMatch(html, /<script|<img/i);
  assert.doesNotMatch(html, /<[^>]*\son\w+\s*=/i, 'aucun gestionnaire d’événement dans une balise');
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /<title>Titre &lt;b&gt;<\/title>/);
});

test('Markdown : analyse en blocs (titres, listes, paragraphes) et reconstitution', () => {
  const blocks = parseBlocks('# Titre\n\n## Sous-titre\n\nUn paragraphe\nsur deux lignes.\n\n- un\n- deux\n\n### Détail');
  assert.deepEqual(
    blocks.map((b) => [b.type, b.text]),
    [
      ['h1', 'Titre'],
      ['h2', 'Sous-titre'],
      ['p', 'Un paragraphe sur deux lignes.'],
      ['li', 'un'],
      ['li', 'deux'],
      ['h3', 'Détail'],
    ],
  );
  assert.match(toMarkdown(blocks), /^# Titre\n\n## Sous-titre/);
});
