import { expect, it } from 'vitest';
import { partageMemoire } from '../src/depot/fsMemoire';
import { essaiEcritures, essaiVerrous, essaiVisibilite, listerParticipants, participer } from '../src/diag/campagne';
import { pause } from '../src/depot/outils';

it('mène une campagne complète avec trois postes simulés', async () => {
  const partage = partageMemoire(100);
  const arret = new AbortController();
  const postes = ['a', 'b', 'c'].map((s) =>
    participer(partage.client(), { session: s, poste: s, agent: 'test' }, arret.signal, () => {}),
  );
  const fs = partage.client();
  await pause(300);
  const p = await listerParticipants(fs);
  expect(p).toHaveLength(3);
  const rien = () => {};
  const v = await essaiVisibilite(fs, p, 3, rien);
  expect(v.medianeMs).toBeGreaterThanOrEqual(200);
  const verrous = await essaiVerrous(fs, p, 3, 800, 500, rien);
  expect(verrous.doublesAttributions).toBe(0);
  const e = await essaiEcritures(fs, p, 2, 800, rien);
  expect(e).toMatchObject({ versionsAttendues: 6, versionsPerdues: 0, conflitsDetectes: 2 });
  arret.abort();
  await Promise.all(postes);
}, 60_000);
