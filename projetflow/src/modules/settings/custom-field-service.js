/**
 * Définitions de champs personnalisés (Administrateur) : libellé, type, options, caractère obligatoire.
 * La clé et le type sont figés à la création (modifier le type invaliderait les valeurs déjà saisies) ;
 * un champ se désactive au lieu de se supprimer (les valeurs existantes restent lisibles).
 */
import { AppError } from '../../core/errors.js';

export const FIELD_TYPES = Object.freeze([
  { code: 'text', label: 'Texte' },
  { code: 'number', label: 'Nombre' },
  { code: 'date', label: 'Date' },
  { code: 'list', label: 'Liste de choix' },
]);
const KEY_PATTERN = /^[a-z][a-z0-9_]{1,31}$/;

const invalid = (errors) => new AppError('E_VALIDATION', Object.values(errors).join(' '), { details: { errors } });

export function validateDefinition(def, existing = []) {
  const errors = {};
  if (!KEY_PATTERN.test(def.key ?? ''))
    errors.key = 'La clé doit comporter 2 à 32 caractères : lettres minuscules, chiffres et souligné, en commençant par une lettre.';
  else if (existing.some((d) => d.key === def.key && d.id !== def.id)) errors.key = 'Cette clé est déjà utilisée.';
  if (!String(def.label ?? '').trim()) errors.label = 'Le libellé est obligatoire.';
  else if (def.label.length > 60) errors.label = 'Le libellé ne doit pas dépasser 60 caractères.';
  if (!FIELD_TYPES.some((t) => t.code === def.type)) errors.type = 'Type non autorisé.';
  if (def.type === 'list') {
    const options = def.options ?? [];
    if (!options.length) errors.options = 'Une liste de choix doit comporter au moins une option.';
    else if (options.some((o) => typeof o !== 'string' || !o.trim() || o.length > 100))
      errors.options = 'Chaque option doit être un texte non vide de 100 caractères maximum.';
    else if (new Set(options).size !== options.length) errors.options = 'Les options ne doivent pas se répéter.';
  }
  return errors;
}

export function createCustomFieldService({ repository, auth, audit }) {
  const actorId = () => auth.state().user?.id ?? null;

  async function log(action, def, extra = {}) {
    await audit.record({ action, actorId: actorId(), objectType: 'custom-field', objectId: def.id, ...extra });
  }

  return {
    list: ({ includeInactive = true } = {}) =>
      repository
        .list()
        .then((all) => all.filter((d) => includeInactive || d.active !== false).sort((a, b) => (a.order ?? 0) - (b.order ?? 0))),

    async create({ key, label, type, options, required = false }) {
      auth.assertCan('settings.global.update');
      const existing = await repository.list({ includeDeleted: true });
      const def = {
        key: String(key ?? '').trim(),
        label: String(label ?? '').trim(),
        type,
        entity: 'project',
        required: Boolean(required),
        active: true,
        order: existing.length,
        ...(type === 'list' ? { options: [...(options ?? [])] } : {}),
      };
      const errors = validateDefinition(def, existing);
      if (Object.keys(errors).length) throw invalid(errors);
      const { entity } = await repository.create(def);
      await log('customfield.create', entity, {
        newValue: { key: entity.key, label: entity.label, type: entity.type, required: entity.required },
      });
      return entity;
    },

    /** Libellé, options (liste), obligatoire, activation : la clé et le type ne changent jamais. */
    async update(id, patch) {
      auth.assertCan('settings.global.update');
      const all = await repository.list({ includeDeleted: true });
      const current = all.find((d) => d.id === id);
      if (!current) throw new AppError('E_NOT_FOUND', 'Champ personnalisé introuvable.');
      if ('key' in patch && patch.key !== current.key) throw invalid({ key: 'La clé d’un champ existant ne peut pas être modifiée.' });
      if ('type' in patch && patch.type !== current.type) throw invalid({ type: 'Le type d’un champ existant ne peut pas être modifié.' });
      const changes = {};
      for (const field of ['label', 'required', 'active', 'order'])
        if (field in patch) changes[field] = field === 'label' ? String(patch.label).trim() : patch[field];
      if (current.type === 'list' && 'options' in patch) changes.options = [...patch.options];
      const errors = validateDefinition({ ...current, ...changes }, all);
      if (Object.keys(errors).length) throw invalid(errors);
      const { entity, previous } = await repository.update(id, changes);
      await log('customfield.update', entity, {
        oldValue: Object.fromEntries(Object.keys(changes).map((k) => [k, previous[k]])),
        newValue: changes,
      });
      return entity;
    },

    setActive(id, active) {
      return this.update(id, { active });
    },
  };
}
