import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminWithData, until } from '../../helpers/app.js';
import { projectInput } from '../../helpers/project-fixtures.js';
import { parseEnvelope, sealEnvelope } from '../../../src/data/envelope.js';

test('C1 : un lien javascript: présent dans le fichier (modifié hors application) n’est jamais cliquable', async () => {
  const env = await adminWithData();
  const { project } = await env.service.create(projectInput(env.manager.id, { plannedStart: '2026-03-02', plannedEnd: '2026-12-31' }));
  const gov = env.app.governance;
  const meeting = await gov.meetings.create(project.id, {
    title: 'Comité de pilotage',
    date: '2026-03-10',
    attachments: [{ name: 'Compte rendu', link: 'https://exemple.org/cr.pdf' }],
  });
  // Fichier altéré hors application : la validation du service est contournée.
  const file = parseEnvelope(env.mockFs.getFileText(env.folder, 'decisions.json'));
  const stored = file.meetings.find((m) => m.id === meeting.id);
  stored.attachments[0] = { ...stored.attachments[0], name: 'Piège', link: 'javascript:alert(document.cookie)' };
  env.mockFs.setFile(env.folder, 'decisions.json', JSON.stringify(await sealEnvelope(file, { now: env.clock.t, updatedBy: 'usr_AUTRE' })));

  env.app.router.navigate(`/projets/${project.id}/gouvernance/comite`);
  const main = env.root.querySelector('main');
  await until(() => /Piège/.test(main.textContent), { label: 'pièce jointe affichée' });
  assert.match(main.textContent, /lien non autorisé/);
  assert.equal(main.querySelectorAll('a[href^="javascript"]').length, 0, 'aucun lien javascript: dans le DOM');
  assert.equal(
    [...main.querySelectorAll('a')].some((a) => /^javascript:/i.test(a.getAttribute('href') ?? '')),
    false,
  );
  env.app.stop();
});
