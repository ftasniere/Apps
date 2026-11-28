import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readyEnv } from '../../helpers/onedrive.js';
import { portfolioEnv } from '../../helpers/portfolio-env.js';
import { toUserMessage } from '../../../src/core/errors.js';
import { parseEnvelope } from '../../../src/data/envelope.js';

const clearCache = async (env) => {
  for (const key of await env.kvs.fileCache.keys()) await env.kvs.fileCache.delete(key);
};
const addTask = (id) => (draft) => draft.tasks.push({ id, name: `Tâche ${id}`, progress: 0 });
const disk = (env, name = 'tasks.json') => parseEnvelope(env.mockFs.getFileText(env.root, name));

test('M3 : structure invalide sans copie locale ⇒ erreur explicite (nom du fichier), jamais « erreur inattendue »', async () => {
  for (const content of [
    { schemaVersion: 1, revision: 3, projects: 'oups' },
    { schemaVersion: 1, revision: 3, projects: [null] },
  ]) {
    const env = await portfolioEnv();
    await clearCache(env);
    env.mockFs.setFile(env.root, 'projects.json', JSON.stringify(content));
    for (const call of [
      () => env.mgr.projects.service.list({}, {}),
      () => env.mgr.projects.service.kpis(),
      () => env.mgr.portfolio.overview({}),
    ]) {
      await assert.rejects(
        call(),
        (e) => e.code === 'E_DATA_CORRUPT' && /projects\.json/.test(toUserMessage(e)) && !/inattendue/.test(toUserMessage(e)),
      );
    }
  }
});

test('M3 : structure invalide avec copie locale saine ⇒ copie affichée, état « erreur » explicite', async () => {
  const env = await portfolioEnv();
  await env.mk();
  env.mockFs.setFile(env.root, 'projects.json', JSON.stringify({ schemaVersion: 1, revision: 9, projects: 'oups' }));
  assert.equal((await env.mgr.projects.service.list({}, {})).total, 1);
  assert.equal(env.engine.state().status, 'error');
  assert.match(env.engine.state().lastError.message, /projects\.json/);
});

test('M2 : fichier tronqué pendant une synchronisation ⇒ dernière copie saine en lecture, écriture mise en attente, reprise à la guérison', async () => {
  const env = await readyEnv();
  const { engine } = env.onedrive;
  await engine.update('tasks', addTask('t1'));
  const healthy = env.mockFs.getFileText(env.root, 'tasks.json');
  env.mockFs.setFile(env.root, 'tasks.json', healthy.slice(0, 40)); // synchronisation partielle
  const read = await engine.read('tasks');
  assert.equal(read.fromCache, true);
  assert.equal(read.envelope.tasks.length, 1, 'la dernière copie saine reste lisible');
  assert.equal(engine.state().status, 'error');
  assert.match(engine.state().lastError.message, /tasks\.json/);
  const outcome = await engine.update('tasks', addTask('t2'));
  assert.equal(outcome.status, 'queued');
  assert.equal(env.mockFs.getFileText(env.root, 'tasks.json'), healthy.slice(0, 40), 'le fichier illisible n’est jamais réécrit');
  assert.equal(engine.state().pending, 1);
  env.mockFs.setFile(env.root, 'tasks.json', healthy); // fin de la synchronisation
  await engine.flush();
  assert.deepEqual(
    disk(env).tasks.map((t) => t.id),
    ['t1', 't2'],
    'les deux écritures sont conservées',
  );
  assert.equal(engine.state().status, 'synced');
  assert.equal(engine.state().pending, 0);
});

test('M2 : sans copie locale (premier accès), l’erreur est explicite', async () => {
  const fresh = await readyEnv();
  await clearCache(fresh);
  fresh.mockFs.setFile(fresh.root, 'tasks.json', '{"schemaVersion":1,"revision":1,"tasks":[{"id"');
  await assert.rejects(fresh.onedrive.engine.read('tasks'), (e) => e.code === 'E_DATA_CORRUPT' && /tasks\.json/.test(e.userMessage));
});

test('M4 : les indicateurs restent exacts avec la copie saine et l’erreur est signalée par l’état de synchronisation', async () => {
  const env = await portfolioEnv();
  const project = await env.mk();
  await env.mgr.governance.risks.create(project.id, { kind: 'risk', title: 'Critique', probability: 5, impact: 5 });
  assert.equal((await env.mgr.projects.service.kpis()).criticalRisks, 1);
  env.mockFs.setFile(env.root, 'risks.json', '{"schemaVersion":1,"revision":9,"risks":[');
  assert.equal((await env.mgr.projects.service.kpis()).criticalRisks, 1);
  assert.equal(env.engine.state().status, 'error');
});

test('M4 : sans copie locale saine, l’erreur est propagée (aucune valeur fausse)', async () => {
  const env = await portfolioEnv();
  await env.mk();
  const fresh = await portfolioEnv();
  await fresh.mk();
  await clearCache(fresh);
  fresh.mockFs.setFile(fresh.root, 'decisions.json', '{"schemaVersion":1,"decisions":"oups"}');
  await assert.rejects(fresh.mgr.projects.service.kpis(), (e) => e.code === 'E_DATA_CORRUPT' && /decisions\.json/.test(toUserMessage(e)));
});

test('M4 : la fiche projet signale les données indisponibles au lieu de les afficher vides', async () => {
  const env = await portfolioEnv();
  const project = await env.mk();
  await clearCache(env);
  env.mockFs.setFile(env.root, 'documents.json', '{"schemaVersion":1,"documents":42}');
  const related = await env.mgr.projects.service.related(project.id);
  assert.deepEqual(related.unavailable, ['documents']);
  assert.deepEqual(related.documents, []);
  assert.ok(Array.isArray(related.risks));
});

test('M10 : une écriture en attente garde l’état « hors ligne » même si la lecture d’un autre fichier réussit', async () => {
  const env = await readyEnv();
  const { engine } = env.onedrive;
  env.mockFs.fail({ op: 'write', name: 'tasks.json', error: 'InvalidStateError', times: 50 });
  const outcome = await engine.update('tasks', addTask('t1'));
  assert.equal(outcome.status, 'queued');
  assert.equal(engine.state().status, 'offline');
  await engine.read('settings'); // lecture réussie d'un autre fichier : ne prouve pas que l'écriture en attente passera
  assert.equal(engine.state().status, 'offline', 'jamais « À jour » tant qu’une écriture attend');
  assert.equal(engine.state().pending, 1);
  env.mockFs.clearFailures();
  await engine.flush();
  assert.equal(engine.state().status, 'synced');
  assert.equal(disk(env).tasks.length, 1);
});

test('R8 : un conflit non résolu n’empêche pas une lecture réussie d’effacer l’état « autorisation requise »', async () => {
  const env = await readyEnv();
  const { engine, queue } = env.onedrive;
  env.mockFs.setPermission(env.root, 'prompt');
  await engine.update('tasks', addTask('t1')); // mis en file : autorisation retirée ⇒ « autorisation requise »
  assert.equal(engine.state().status, 'permission');
  env.mockFs.setPermission(env.root, 'granted');
  const [entry] = await queue.list();
  // L'écriture devient un conflit (état terminal tant que l'utilisateur ne l'a pas résolu) : elle n'attend plus d'être écrite.
  await queue.update(entry.id, { status: 'conflict', conflict: { reason: 'test', base: null, mine: null, theirs: null, conflicts: [] } });
  await engine.notify();
  await engine.read('settings'); // lecture réussie : plus aucune écriture ordinaire n'attend
  await queue.remove(entry.id); // le conflit est résolu
  await engine.notify();
  assert.equal(engine.state().status, 'synced', 'plus d’état « autorisation requise » fantôme');
});

test('R8 bis : un fichier verrouillé reste signalé « hors ligne » tant qu’il n’est pas relu, même si les autres fichiers se lisent bien', async () => {
  const env = await readyEnv();
  const { engine } = env.onedrive;
  await engine.update('tasks', addTask('t1'));
  env.mockFs.fail({ op: 'read', name: 'tasks.json', error: 'NotReadableError', times: 1000 });
  const shown = await engine.read('tasks'); // repli sur la copie locale
  assert.equal(shown.fromCache, true);
  assert.equal(engine.state().status, 'offline');
  await engine.read('settings'); // un autre fichier se lit : ne prouve pas que tasks.json l'est
  assert.equal(engine.state().status, 'offline');
  env.mockFs.clearFailures();
  await engine.refresh(); // le contrôle périodique relit tasks.json
  assert.equal(engine.state().status, 'synced');
});
