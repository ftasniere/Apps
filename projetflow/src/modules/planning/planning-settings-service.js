/** Réglages du planning (Administrateur) : colonnes/statuts des tâches (workflow) et jours fériés. */
import { AppError } from '../../core/errors.js';
import { isIsoDate } from '../projects/project-validator.js';
import { DEFAULT_WORKFLOW, validateWorkflow } from './kanban-service.js';

export function createPlanningSettingsService({ workflows, holidays, taskRepository, auth, audit }) {
  const actorId = () => auth.state().user?.id ?? null;
  const taskWorkflow = async () => (await workflows.list()).find((w) => w.scope === 'task');

  return {
    /** Statuts du workflow des tâches ; valeurs par défaut tant que l'Administrateur n'en a pas enregistré. */
    async getWorkflow() {
      return (await taskWorkflow())?.statuses ?? [...DEFAULT_WORKFLOW];
    },

    async saveWorkflow(statuses) {
      auth.assertCan('settings.global.update');
      const errors = validateWorkflow(statuses);
      if (errors.statuses) throw new AppError('E_VALIDATION', errors.statuses, { details: { errors } });
      const codes = new Set(statuses.map((s) => s.code));
      const { tasks } = await taskRepository.snapshot();
      const orphaned = tasks.filter((t) => !t.deletedAt && t.kind !== 'phase' && !codes.has(t.status));
      if (orphaned.length) {
        const used = [...new Set(orphaned.map((t) => t.status))].join(', ');
        throw new AppError('E_VALIDATION', `Impossible de retirer un statut encore utilisé (${used}) par ${orphaned.length} tâche(s).`, {
          details: { errors: { statuses: used } },
        });
      }
      const clean = statuses.map(({ code, label, category, wipLimit }) => ({
        code,
        label: label.trim(),
        category,
        ...(wipLimit ? { wipLimit } : {}),
      }));
      const current = await taskWorkflow();
      const before = current?.statuses ?? [...DEFAULT_WORKFLOW];
      if (current) await workflows.update(current.id, { statuses: clean });
      else await workflows.create({ scope: 'task', name: 'Workflow des tâches', statuses: clean });
      await audit.record({
        action: 'workflow.update',
        actorId: actorId(),
        objectType: 'workflow',
        objectId: current?.id ?? 'task',
        oldValue: { statuses: before.map((s) => s.code) },
        newValue: { statuses: clean.map((s) => s.code) },
      });
      return clean;
    },

    listHolidays: () => holidays.list().then((all) => all.sort((a, b) => (a.date < b.date ? -1 : 1))),

    async addHoliday({ date, label }) {
      auth.assertCan('settings.global.update');
      if (!isIsoDate(date))
        throw new AppError('E_VALIDATION', 'Date invalide : format attendu AAAA-MM-JJ.', {
          details: { errors: { date: 'Date invalide.' } },
        });
      const name = String(label ?? '').trim();
      if (!name || name.length > 60)
        throw new AppError('E_VALIDATION', 'Le libellé est obligatoire (60 caractères maximum).', {
          details: { errors: { label: 'Libellé invalide.' } },
        });
      if ((await holidays.list()).some((h) => h.date === date))
        throw new AppError('E_VALIDATION', 'Ce jour férié existe déjà.', { details: { errors: { date: 'Doublon.' } } });
      const { entity } = await holidays.create({ date, label: name });
      await audit.record({
        action: 'holiday.create',
        actorId: actorId(),
        objectType: 'holiday',
        objectId: entity.id,
        newValue: { date, label: name },
      });
      return entity;
    },

    async removeHoliday(id) {
      auth.assertCan('settings.global.update');
      const found = (await holidays.list()).find((h) => h.id === id);
      if (!found) throw new AppError('E_NOT_FOUND', 'Jour férié introuvable.');
      await holidays.remove(id);
      await audit.record({
        action: 'holiday.delete',
        actorId: actorId(),
        objectType: 'holiday',
        objectId: id,
        oldValue: { date: found.date, label: found.label },
      });
    },
  };
}
