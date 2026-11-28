/** Réglages de gouvernance (échelles, seuils, délais d'alerte) : lecture pour tous, écriture Administrateur. */
import { diffObjects } from '../../core/diff.js';
import { validationError } from './common.js';
import { fitsScale, resolveMatrix, validateMatrix } from './risk-matrix.js';

const clean = (m) => ({
  probability: m.probability.map(({ level, label }) => ({ level, label: String(label).trim() })),
  impact: m.impact.map(({ level, label }) => ({ level, label: String(label).trim() })),
  levels: m.levels.map(({ code, label, min }) => ({ code, label: String(label).trim(), min })),
  alertLevel: m.alertLevel,
  alerts: { ...m.alerts },
});

export function createGovernanceSettingsService({ repo, riskRepo, auth, audit }) {
  const actorId = () => auth.state().user?.id ?? null;
  return {
    async get() {
      return resolveMatrix(await repo.get());
    },

    async save(input) {
      auth.assertCan('settings.global.update');
      const next = clean(input);
      const errors = validateMatrix(next);
      if (Object.keys(errors).length) throw validationError(errors, 'La matrice');
      // Réduire l'échelle ne doit jamais rendre incohérent un risque encore suivi.
      const { risks } = await riskRepo.snapshot();
      const orphaned = risks.filter((r) => !r.deletedAt && r.status !== 'closed' && !fitsScale(next, r.probability, r.impact));
      if (orphaned.length) {
        throw validationError(
          { probability: `Impossible de réduire l’échelle : ${orphaned.length} risque(s) non clos utilisent un niveau supprimé.` },
          'La matrice',
        );
      }
      const before = await this.get();
      await repo.save(next);
      const { oldValue, newValue } = diffObjects(before, next);
      await audit.record({
        action: 'governance.settings.update',
        actorId: actorId(),
        objectType: 'governance',
        objectId: 'matrix',
        oldValue,
        newValue,
      });
      return next;
    },
  };
}
