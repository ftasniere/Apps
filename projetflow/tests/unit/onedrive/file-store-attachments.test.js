import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readyEnv } from '../../helpers/onedrive.js';

test('writeAttachment : crée les sous-dossiers, enregistre les octets, ne remplace jamais un fichier existant', async () => {
  const env = await readyEnv();
  const { fileStore } = env.onedrive;
  const bytes = Uint8Array.from([1, 2, 3, 250]);
  const first = await fileStore.writeAttachment(['documents', 'PRJ-1'], 'charte.docx', bytes);
  assert.deepEqual([first.name, first.path], ['charte.docx', 'documents/PRJ-1/charte.docx']);
  const second = await fileStore.writeAttachment(['documents', 'PRJ-1'], 'charte.docx', Uint8Array.from([9]));
  assert.equal(second.name, 'charte-2.docx');
  const third = await fileStore.writeAttachment(['documents', 'PRJ-1'], 'charte.docx', 'texte');
  assert.equal(third.name, 'charte-3.docx');
  const folder = env.mockFs.getSubdirectory(env.mockFs.getSubdirectory(env.root, 'documents'), 'PRJ-1');
  assert.deepEqual([...env.mockFs.getFileBytes(folder, 'charte.docx')], [1, 2, 3, 250], 'premier fichier intact');
  assert.equal(env.mockFs.getFileText(folder, 'charte-3.docx'), 'texte');
});

test('writeAttachment : noms invalides (traversée de dossier, séparateurs, vide) refusés ; erreurs du dossier remontées', async () => {
  const env = await readyEnv();
  const { fileStore } = env.onedrive;
  for (const [dirs, name] of [
    [['..'], 'a.txt'],
    [['documents/../x'], 'a.txt'],
    [['documents'], '../a.txt'],
    [['documents'], 'a/b.txt'],
    [[''], 'a.txt'],
    [['documents'], ''],
  ])
    await assert.rejects(fileStore.writeAttachment(dirs, name, 'x'), (e) => e.code === 'E_VALIDATION', `${dirs.join('/')}|${name}`);
  env.mockFs.setReadOnly(env.root, true);
  await assert.rejects(fileStore.writeAttachment(['documents'], 'ok.txt', 'x'), (e) => e.code === 'E_FS_READONLY');
});
