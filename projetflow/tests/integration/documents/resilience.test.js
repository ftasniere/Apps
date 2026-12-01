/**
 * Erreurs OneDrive et mode hors ligne pour la documentation projet. Équivalences (pas de HTTP : accès par dossier synchronisé) :
 * 401 → autorisation du navigateur retirée ; 403 → dossier en lecture seule ; 404 → fichier absent ; 409 → fichier verrouillé ou
 * modifié par un autre poste (conflit) ; réseau → fichier illisible (hors ligne). 429 n'a pas d'équivalent (aucun appel HTTP).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentsEnv } from '../../helpers/documents-env.js';
import { toUserMessage } from '../../../src/core/errors.js';
import { parseEnvelope, sealEnvelope } from '../../../src/data/envelope.js';

const state = (env) => env.engine.state();

test('401 : autorisation retirée ⇒ l’écriture est mise en file (« autorisation requise »), puis écrite à la réautorisation', async () => {
  const env = await documentsEnv();
  env.mockFs.setPermission(env.root, 'prompt');
  const doc = await env.mgr.service.create(env.input({ title: 'Hors autorisation' }));
  assert.equal(doc.title, 'Hors autorisation');
  assert.deepEqual([state(env).status, state(env).pending > 0], ['permission', true]);
  assert.equal(env.disk('documents.json').documents.length, 0, 'rien n’est écrit sans autorisation');
  assert.equal((await env.mgr.service.list({})).total, 1, 'le brouillon reste consultable (copie locale en file)');
  env.mockFs.setPermission(env.root, 'granted');
  await env.engine.flush();
  assert.equal(state(env).status, 'synced');
  assert.equal(env.disk('documents.json').documents[0].title, 'Hors autorisation');
});

test('403 : dossier en lecture seule ⇒ erreur explicite, état « lecture seule », rien en file ; la consultation reste possible', async () => {
  const env = await documentsEnv();
  const doc = await env.mgr.service.create(env.input());
  env.mockFs.setReadOnly(env.root, true);
  await assert.rejects(env.mgr.service.update(doc.id, { title: 'Refusé' }), env.rejects('E_FS_READONLY'));
  assert.equal(state(env).status, 'readonly');
  assert.equal(await env.onedrive.queue.count(), 0);
  assert.equal((await env.usr.service.get(doc.id)).title, 'Charte du projet');
});

test('404 : fichier de données absent ⇒ message explicite (jamais « erreur inattendue »), puis lecture normale une fois le fichier de retour', async () => {
  const env = await documentsEnv();
  await env.mgr.service.create(env.input({ title: 'Existant' }));
  env.mockFs.fail({ op: 'read', name: 'documents.json', error: 'NotFoundError', times: 1 });
  await env.engine.read('documents').then(
    () => assert.fail('une erreur explicite est attendue'),
    (error) => {
      assert.equal(error.code, 'E_FS_NOT_FOUND');
      assert.equal(toUserMessage(error), 'Fichier ou dossier introuvable.');
    },
  );
  assert.equal((await env.usr.service.list({})).total, 1);
});

test('409 : fichier verrouillé ⇒ mise en file immédiate (hors ligne), reprise automatique à la libération', async () => {
  const env = await documentsEnv();
  env.mockFs.fail({ op: 'any', name: 'documents.json', error: 'InvalidStateError', times: 1000 });
  env.sleeps.length = 0;
  const doc = await env.mgr.service.create(env.input({ title: 'Verrouillé' }));
  assert.deepEqual(env.sleeps, [], 'aucune attente de retry pendant l’action (R5)');
  assert.equal(state(env).status, 'offline');
  env.mockFs.clearFailures();
  await env.engine.flush();
  assert.equal(state(env).status, 'synced');
  assert.equal(env.disk('documents.json').documents[0].id, doc.id);
});

test('409 : même document modifié par un autre poste ⇒ conflit explicite, jamais d’écrasement silencieux', async () => {
  const env = await documentsEnv();
  const doc = await env.mgr.service.create(env.input({ title: 'Titre initial' }));
  env.mockFs.fail({ op: 'any', name: 'documents.json', error: 'InvalidStateError', times: 1000 });
  await env.mgr.service.update(doc.id, { title: 'Titre local' }); // en file
  env.mockFs.clearFailures();
  const remote = env.disk('documents.json');
  remote.documents[0].title = 'Titre distant';
  env.mockFs.setFile(env.root, 'documents.json', JSON.stringify(await sealEnvelope(remote, { now: env.clock.t, updatedBy: 'usr_AUTRE' })));
  await env.engine.flush();
  assert.equal(state(env).status, 'conflict');
  assert.equal(state(env).conflicts, 1);
  assert.equal(env.disk('documents.json').documents[0].title, 'Titre distant', 'la version distante n’est pas écrasée');
});

test('réseau : fichier momentanément illisible ⇒ la bibliothèque s’affiche depuis la copie locale, état « hors ligne »', async () => {
  const env = await documentsEnv();
  await env.mgr.service.create(env.input({ title: 'En cache' }));
  env.mockFs.fail({ op: 'read', name: 'documents.json', error: 'NotReadableError', times: 1000 });
  const list = await env.usr.service.list({});
  assert.deepEqual(
    list.items.map((d) => d.title),
    ['En cache'],
  );
  assert.equal(state(env).status, 'offline');
});

test('hors ligne : métadonnées, brouillons et commentaires s’accumulent en file puis sont tous écrits', async () => {
  const env = await documentsEnv();
  env.mockFs.fail({ op: 'any', name: 'documents.json', error: 'InvalidStateError', times: 100000 });
  const a = await env.mgr.service.create(env.input({ title: 'Brouillon A' }));
  await env.mgr.service.update(a.id, { description: 'Écrit hors ligne' });
  await env.mgr.service.addComment(a.id, { text: 'Commentaire hors ligne' });
  const b = await env.mgr.service.create(env.input({ title: 'Brouillon B' }));
  assert.equal(await env.onedrive.queue.count(), 1, 'écritures successives d’un même fichier fusionnées');
  assert.equal(env.disk('documents.json').documents.length, 0);
  assert.equal((await env.mgr.service.list({})).total, 2, 'consultation immédiate depuis la file locale');
  env.mockFs.clearFailures();
  await env.engine.flush();
  const stored = env.disk('documents.json').documents;
  assert.deepEqual(stored.map((d) => d.title).sort(), ['Brouillon A', 'Brouillon B']);
  assert.equal(stored.find((d) => d.id === a.id).comments[0].text, 'Commentaire hors ligne');
  assert.ok(b.id);
});

test('migration réelle : documents.json v1 (références des modèles de projet) relu en v2 puis réécrit en v2 à la première écriture', async () => {
  const env = await documentsEnv();
  const v1 = {
    ...env.disk('documents.json'),
    schemaVersion: 1,
    documents: [
      { id: 'doc_OLD', projectId: env.project.id, title: 'Cahier des charges', type: 'spec', status: 'draft', fromTemplate: 'tpl_1' },
    ],
  };
  delete v1.templates;
  delete v1.documentSettings;
  env.mockFs.setFile(env.root, 'documents.json', JSON.stringify(await sealEnvelope(v1, { now: env.clock.t, updatedBy: 'usr_X' })));
  const list = await env.usr.service.list({});
  assert.deepEqual(
    list.items.map((d) => [d.id, d.version, d.confidentiality, d.title]),
    [['doc_OLD', '1.0', 'internal', 'Cahier des charges']],
  );
  assert.equal(
    parseEnvelope(env.mockFs.getFileText(env.root, 'documents.json')).schemaVersion,
    1,
    'lecture seule : le fichier n’est pas réécrit',
  );
  await env.mgr.service.create(env.input({ title: 'Nouveau' }));
  const written = env.disk('documents.json');
  assert.equal(written.schemaVersion, 2);
  assert.deepEqual(written.documents.map((d) => d.id).includes('doc_OLD'), true, 'aucune perte');
  assert.ok(Array.isArray(written.templates) && Array.isArray(written.documentSettings));
});
