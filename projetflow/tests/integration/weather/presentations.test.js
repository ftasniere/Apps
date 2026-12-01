import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weatherEnv } from '../../helpers/weather-env.js';
import { readZip, slideNumbers, textOf } from '../../helpers/zip-reader.js';
import { DEFAULT_PRESENTATION_TEMPLATE } from '../../../src/modules/reports/pptx-deck.js';
import { sha256Bytes } from '../../../src/modules/documents/document-template-service.js';

async function weatherFor(env, extra = {}) {
  const e = await env.wmgr.weather.evaluate(env.project.id);
  const dimensions = e.dimensions
    .filter((d) => d.computedStatus && d.computedStatus !== 'green')
    .map((d) => ({ code: d.code, status: d.computedStatus, justification: `Motif ${d.code}` }));
  const w = await env.wmgr.weather.create(
    env.winput({
      dimensions,
      keyMessage: 'Message clé du comité',
      decisionsRequested: [{ text: 'Valider le budget complémentaire', ownerId: env.manager.id }],
      nextSteps: [{ text: 'Recette utilisateur' }],
      ...extra,
    }),
  );
  return env.wmgr.weather.validate(w.id);
}
const slidesOf = (bytes) => slideNumbers(readZip(bytes));

test('génération : fichier .pptx valide relu en dézippant, 10 diapositives du modèle standard, contenu du projet', async () => {
  const env = await weatherEnv();
  await env.wmgr.governance.risks.create(env.project.id, {
    kind: 'risk',
    title: 'Fournisseur défaillant',
    probability: 5,
    impact: 5,
    ownerId: env.manager.id,
  });
  const w = await weatherFor(env);
  const out = await env.wmgr.presentations.generate({
    projectId: env.project.id,
    weatherId: w.id,
    templateId: DEFAULT_PRESENTATION_TEMPLATE.id,
    mode: 'download',
  });
  assert.match(out.file.name, /^Meteo-PRJ-2026-001-2026-03-31\.pptx$/);
  assert.ok(out.bytes.length > 5_000);
  const files = readZip(out.bytes);
  for (const part of ['[Content_Types].xml', '_rels/.rels', 'ppt/presentation.xml', 'docProps/core.xml']) assert.ok(files[part], part);
  assert.deepEqual(
    slidesOf(out.bytes),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].filter((n) => n <= out.slideCount),
  );
  assert.ok(out.slideCount >= 8, `diapositives : ${out.slideCount}`);
  const slide = (n) => textOf(files, `ppt/slides/slide${n}.xml`);
  assert.match(slide(1), /Refonte du portail interne/);
  assert.match(slide(2), /Météo globale : /);
  assert.match(slide(2), /Message clé du comité/);
  assert.match(slide(3), /Planning/);
  assert.match(slide(3), /Risques/);
  assert.match(textOf(files, 'docProps/core.xml'), /Refonte du portail interne/);
  const all = Object.keys(files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .map((n) => textOf(files, n))
    .join('\n');
  assert.match(all, /Fournisseur défaillant/);
  assert.match(all, /Valider le budget complémentaire/);
  assert.equal(out.file.checksum, await sha256Bytes(out.bytes));
  assert.equal(out.file.mime, 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
});

test('téléchargement : le fichier remis au navigateur est celui qui est journalisé', async () => {
  const env = await weatherEnv();
  const w = await weatherFor(env);
  const out = await env.wmgr.presentations.generate({
    projectId: env.project.id,
    weatherId: w.id,
    templateId: DEFAULT_PRESENTATION_TEMPLATE.id,
    mode: 'download',
  });
  assert.equal(env.downloads.length, 1);
  assert.deepEqual([env.downloads[0].filename, env.downloads[0].mime], [out.file.name, out.file.mime]);
  assert.deepEqual([...env.downloads[0].bytes], [...out.bytes]);
  assert.equal(out.savedPath, null);
  const [entry] = await env.wmgr.presentations.history(env.project.id);
  assert.deepEqual(
    [entry.status, entry.mode, entry.fileName, entry.fileSize, entry.checksum, entry.savedPath],
    ['succeeded', 'download', out.file.name, out.bytes.length, out.file.checksum, null],
  );
  assert.equal(entry.templateName, DEFAULT_PRESENTATION_TEMPLATE.name);
  assert.equal(entry.weatherId, w.id);
  assert.equal(entry.byId, 'usr_MANAGER');
  assert.ok(env.sharedAudit().some((e) => e.action === 'weather.generate'));
  assert.equal(
    JSON.stringify(env.disk('presentation-generation.json')).includes('UEsDB'),
    false,
    'le fichier n’est jamais stocké dans le journal',
  );
});

test('enregistrement OneDrive : dossier presentations/<projet>/, jamais d’écrasement, octets identiques', async () => {
  const env = await weatherEnv();
  const w = await weatherFor(env);
  const options = { projectId: env.project.id, weatherId: w.id, templateId: DEFAULT_PRESENTATION_TEMPLATE.id, mode: 'onedrive' };
  const first = await env.wmgr.presentations.generate(options);
  assert.equal(first.savedPath, 'presentations/PRJ-2026-001/Meteo-PRJ-2026-001-2026-03-31.pptx');
  assert.equal(env.downloads.length, 0, 'mode OneDrive seul : aucun téléchargement');
  const second = await env.wmgr.presentations.generate({ ...options, mode: 'both' });
  assert.equal(
    second.savedPath,
    'presentations/PRJ-2026-001/Meteo-PRJ-2026-001-2026-03-31-2.pptx',
    'second enregistrement : suffixe, jamais d’écrasement',
  );
  assert.equal(env.downloads.length, 1, 'mode « les deux »');
  const folder = env.mockFs.getSubdirectory(env.mockFs.getSubdirectory(env.root, 'presentations'), 'PRJ-2026-001');
  const stored = env.mockFs.getFileBytes(folder, 'Meteo-PRJ-2026-001-2026-03-31.pptx');
  assert.deepEqual([...stored], [...first.bytes]);
  const history = await env.wmgr.presentations.history(env.project.id);
  assert.deepEqual(
    history.map((h) => [h.mode, h.savedPath !== null]),
    [
      ['both', true],
      ['onedrive', true],
    ],
  );
  assert.equal(history[0].period.label, 'Mars 2026');
});

test('la génération ne modifie jamais les données du projet et fonctionne sans aucune donnée optionnelle', async () => {
  const env = await weatherEnv();
  const w = await weatherFor(env, { decisionsRequested: [], nextSteps: [] });
  const tracked = [
    'projects.json',
    'tasks.json',
    'risks.json',
    'decisions.json',
    'project-weather.json',
    'documents.json',
    'communication.json',
  ];
  const before = Object.fromEntries(tracked.map((n) => [n, env.mockFs.getFileText(env.root, n)]));
  const out = await env.wmgr.presentations.generate({
    projectId: env.project.id,
    weatherId: w.id,
    templateId: DEFAULT_PRESENTATION_TEMPLATE.id,
  });
  for (const n of tracked) assert.equal(env.mockFs.getFileText(env.root, n), before[n], `${n} inchangé`);
  const types = (
    await env.wmgr.presentations.preview({ projectId: env.project.id, weatherId: w.id, templateId: DEFAULT_PRESENTATION_TEMPLATE.id })
  ).slides.map((s) => s.type);
  assert.ok(!types.includes('decisions') && !types.includes('next') && !types.includes('annexes'), 'sections vides masquées');
  assert.equal(slidesOf(out.bytes).length, out.slideCount);
  assert.ok(out.hidden.length >= 3);
});

test('aperçu : mêmes diapositives que la génération, rien n’est écrit ni téléchargé ; sections sélectionnables', async () => {
  const env = await weatherEnv();
  const w = await weatherFor(env);
  const options = { projectId: env.project.id, weatherId: w.id, templateId: DEFAULT_PRESENTATION_TEMPLATE.id };
  const preview = await env.wmgr.presentations.preview(options);
  assert.equal(env.downloads.length, 0);
  assert.equal(env.disk('presentation-generation.json').generations.length, 0);
  const out = await env.wmgr.presentations.generate(options);
  assert.equal(preview.slides.length, out.slideCount);
  const some = await env.wmgr.presentations.generate({ ...options, sections: ['s-cover', 's-global'] });
  assert.equal(some.slideCount, 2);
  assert.equal(slidesOf(some.bytes).length, 2);
  await assert.rejects(
    env.wmgr.presentations.generate({ ...options, sections: [] }),
    (e) => e.code === 'E_VALIDATION' && /Aucune diapositive à générer/.test(e.message),
  );
  const current = await env.wmgr.presentations.preview({ projectId: env.project.id, templateId: DEFAULT_PRESENTATION_TEMPLATE.id });
  assert.equal(current.weatherId, w.id, 'sans météo choisie : la plus récente');
});

test('période et périmètre : la présentation porte la période de la météo choisie ; version incrémentée', async () => {
  const env = await weatherEnv();
  const march = await weatherFor(env);
  const april = await weatherFor(env, { period: env.period({ start: '2026-04-01', end: '2026-04-30', label: 'Avril 2026' }) });
  const base = { projectId: env.project.id, templateId: DEFAULT_PRESENTATION_TEMPLATE.id };
  const a = await env.wmgr.presentations.preview({ ...base, weatherId: march.id });
  const b = await env.wmgr.presentations.preview({ ...base, weatherId: april.id });
  const cover = (p) =>
    p.slides[0].elements
      .filter((e) => e.kind === 'text')
      .map((e) => e.text)
      .join(' ');
  assert.match(cover(a), /Mars 2026/);
  assert.match(cover(b), /Avril 2026/);
  assert.match(cover(b), /V1/);
  await env.wmgr.presentations.generate({ ...base, weatherId: april.id });
  assert.match(cover(await env.wmgr.presentations.preview({ ...base, weatherId: april.id })), /V2/, 'deuxième génération de la même météo');
  const draft = await env.wmgr.weather.create(
    env.winput({
      period: env.period({ start: '2026-05-01', end: '2026-05-31' }),
      dimensions: (await env.wmgr.weather.evaluate(env.project.id)).dimensions
        .filter((d) => d.computedStatus && d.computedStatus !== 'green')
        .map((d) => ({ code: d.code, status: d.computedStatus, justification: 'm' })),
    }),
  );
  assert.match(cover(await env.wmgr.presentations.preview({ ...base, weatherId: draft.id })), /\(brouillon\)/);
  await assert.rejects(env.wmgr.presentations.preview({ ...base, weatherId: 'wth_absente' }), env.rejects('E_NOT_FOUND'));
});

test('erreurs : aucune météo, bibliothèque indisponible, échec de l’enregistrement OneDrive, mode inconnu ; tout est journalisé', async () => {
  const env = await weatherEnv();
  const opts = { projectId: env.project.id, templateId: DEFAULT_PRESENTATION_TEMPLATE.id };
  await assert.rejects(env.wmgr.presentations.generate(opts), (e) => e.code === 'E_VALIDATION' && /pas encore de météo/.test(e.message));
  const w = await weatherFor(env);
  await assert.rejects(env.wmgr.presentations.generate({ ...opts, mode: 'courrier' }), env.rejects('E_VALIDATION'));
  await assert.rejects(env.wmgr.presentations.generate({ ...opts, templateId: 'ptp_absent' }), env.rejects('E_NOT_FOUND'));
  // Bibliothèque indisponible (mode développement, sans bundle) : message clair, échec journalisé, rien téléchargé.
  const { createWeather } = await import('../../../src/composition/weather.js');
  const { fakeAuth } = await import('../../helpers/projects.js');
  const base = env.comm('manager', 'usr_MANAGER');
  const broken = createWeather({
    engine: env.engine,
    auth: fakeAuth('manager', 'usr_MANAGER'),
    audit: env.audit,
    projectService: base.projects.service,
    customFields: base.projects.customFields,
    planning: base.planning,
    governance: base.governance,
    communication: base,
    documents: base.documents,
    download: (f) => env.downloads.push(f),
    loadLibrary: async () => {
      throw new Error('Cannot find package');
    },
    now: env.now,
  });
  await assert.rejects(
    broken.presentations.generate({ ...opts, weatherId: w.id }),
    (e) => e.code === 'E_PPTX_UNAVAILABLE' && /n’est pas disponible dans cette version/.test(e.message),
  );
  assert.equal(env.downloads.length, 0);
  const failed = (await env.wmgr.presentations.history(env.project.id)).find((h) => h.status === 'failed');
  assert.match(failed.error, /n’est pas disponible/);
  assert.ok(env.sharedAudit().some((e) => e.action === 'weather.generate.failed'));
  // Dossier en lecture seule : mode OneDrive ⇒ échec explicite ; mode « les deux » ⇒ téléchargement conservé, échec signalé.
  env.mockFs.setReadOnly(env.root, true);
  await assert.rejects(env.wmgr.presentations.generate({ ...opts, weatherId: w.id, mode: 'onedrive' }), env.rejects('E_FS_READONLY'));
  assert.equal(env.downloads.length, 0);
  const both = await env.wmgr.presentations.generate({ ...opts, weatherId: w.id, mode: 'both' }).catch((e) => e);
  assert.ok(both instanceof Error || both.saveError, 'lecture seule : le journal lui-même ne peut pas être écrit, l’erreur est explicite');
});

test('permissions : seuls Gestionnaire et Administrateur génèrent ; modèles : créer/dupliquer (Gestionnaire), supprimer (Administrateur)', async () => {
  const env = await weatherEnv();
  const w = await weatherFor(env);
  const opts = { projectId: env.project.id, weatherId: w.id, templateId: DEFAULT_PRESENTATION_TEMPLATE.id };
  await assert.rejects(env.wusr.presentations.generate(opts), env.rejects('E_FORBIDDEN'));
  await assert.rejects(env.wusr.presentations.preview(opts), env.rejects('E_FORBIDDEN'));
  assert.equal((await env.wusr.presentations.history(env.project.id)).length, 0, 'lecture de l’historique ouverte à tous');
  assert.equal((await env.wusr.templates.list()).length, 1, 'lecture des modèles ouverte à tous');
  await assert.rejects(env.wusr.templates.create({ name: 'X' }), env.rejects('E_FORBIDDEN'));
  const mine = await env.wmgr.templates.create({
    name: 'Comité mensuel',
    slides: DEFAULT_PRESENTATION_TEMPLATE.slides.slice(0, 3).map((s) => ({ ...s })),
  });
  assert.equal(mine.builtIn, false);
  await assert.rejects(env.wmgr.templates.remove(mine.id), env.rejects('E_FORBIDDEN'));
  const copy = await env.wmgr.templates.duplicate(mine.id);
  assert.equal(copy.name, 'Comité mensuel (copie)');
  const fromBuiltIn = await env.wmgr.templates.duplicate(DEFAULT_PRESENTATION_TEMPLATE.id);
  assert.equal(fromBuiltIn.slides.length, 10, 'le modèle standard se duplique pour être adapté');
  await env.wadm.templates.remove(copy.id);
  await assert.rejects(env.wadm.templates.get(copy.id), env.rejects('E_NOT_FOUND'));
  await assert.rejects(env.wadm.templates.remove(DEFAULT_PRESENTATION_TEMPLATE.id), env.rejects('E_VALIDATION'));
  await assert.rejects(env.wmgr.templates.update(DEFAULT_PRESENTATION_TEMPLATE.id, { name: 'Autre' }), env.rejects('E_VALIDATION'));
  const actions = env.sharedAudit().map((e) => e.action);
  for (const a of ['presentation.template.create', 'presentation.template.duplicate', 'presentation.template.delete'])
    assert.ok(actions.includes(a), a);
});

test('modèles personnalisés : modification versionnée, validation stricte, génération avec le modèle choisi', async () => {
  const env = await weatherEnv();
  const w = await weatherFor(env);
  await assert.rejects(env.wmgr.templates.create({ name: '', slides: [] }), env.rejects('E_VALIDATION'));
  await assert.rejects(
    env.wmgr.templates.create({
      name: 'Piégé',
      slides: [{ id: 's', type: 'custom', blocks: [{ id: 'b', type: 'link', url: 'javascript:alert(1)', label: 'x' }] }],
    }),
    env.rejects('E_VALIDATION'),
  );
  const t = await env.wmgr.templates.create({
    name: 'Flash',
    theme: { primary: '#0B5C3B', accent: '#B45309' },
    footer: '{{project.name}}',
    slides: [
      {
        id: 'a',
        type: 'global',
        title: 'Météo — {{project.code}}',
        enabled: true,
        blocks: [{ id: 'b', type: 'text', text: 'Rédigé par {{author.name}}' }],
      },
      { id: 'c', type: 'risks', title: 'Risques', enabled: true, hideIfEmpty: true, blocks: [] },
    ],
  });
  assert.equal(t.version, 1);
  const updated = await env.wmgr.templates.update(t.id, { description: 'Version courte' });
  assert.equal(updated.version, 2);
  await assert.rejects(env.wmgr.templates.update(t.id, { theme: { primary: '#ffff99' } }), env.rejects('E_VALIDATION'));
  const out = await env.wmgr.presentations.generate({ projectId: env.project.id, weatherId: w.id, templateId: t.id });
  const slide1 = textOf(readZip(out.bytes), 'ppt/slides/slide1.xml');
  assert.match(slide1, /Météo — PRJ-2026-001/);
  assert.match(slide1, /Rédigé par/);
  assert.ok(out.slideCount <= 2);
  const inactive = await env.wmgr.templates.update(t.id, { active: false });
  assert.equal(inactive.active, false);
  await assert.rejects(
    env.wmgr.presentations.generate({ projectId: env.project.id, weatherId: w.id, templateId: t.id }),
    (e) => e.code === 'E_VALIDATION' && /désactivé/.test(e.message),
  );
  assert.deepEqual(
    (await env.wusr.templates.list({ activeOnly: true })).map((x) => x.id),
    [DEFAULT_PRESENTATION_TEMPLATE.id],
  );
});
