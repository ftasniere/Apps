/** Réglages de gouvernance (settings.json › governance : un seul enregistrement `matrix`). Écriture : Administrateur. */
import { MATRIX_ID } from '../../modules/governance/risk-matrix.js';
import { createDomainRepository } from './domain-repository.js';

export function createGovernanceSettingsRepository(shared) {
  const repo = createDomainRepository({
    ...shared,
    domain: 'settings',
    collections: ['governance'],
    writePermission: 'settings.global.update',
  });
  return {
    async get() {
      const { governance } = await repo.snapshot();
      return governance.find((g) => g.id === MATRIX_ID);
    },
    save: (matrix) =>
      repo.transact((draft, { stamp, actor }) => {
        const next = { ...matrix, id: MATRIX_ID, updatedAt: stamp, updatedBy: actor };
        const index = draft.governance.findIndex((g) => g.id === MATRIX_ID);
        if (index === -1) draft.governance.push(next);
        else draft.governance[index] = next;
      }),
  };
}
