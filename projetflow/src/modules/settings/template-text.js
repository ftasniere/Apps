/**
 * Passage entre un modèle de projet et sa saisie « une ligne par élément » (champs séparés par « | »).
 * Fonctions PURES : l'éditeur affiche et relit ce texte ; la validation métier reste celle de `template-rules.js`.
 *   phases      : clé | nom
 *   tâches      : clé | nom | phase | durée | prédécesseurs (clé[:TYPE[:décalage]], séparés par des virgules)
 *   jalons      : clé | nom | tâches précédentes (clés séparées par des virgules)
 *   risques     : clé | titre | risk ou opportunity | probabilité | impact | stratégie
 *   documents   : clé | titre | type
 */
const rows = (text) =>
  String(text ?? '')
    .split(new RegExp('\\r?\\n'))
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split('|').map((c) => c.trim()));
const list = (v) =>
  String(v ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
const num = (v) => (v === undefined || v === '' ? undefined : Number(v));
const opt = (v) => (v === undefined || v === '' ? undefined : v);
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

export const parsePhases = (text) => rows(text).map(([key, name]) => ({ key, name }));
export const parseTasks = (text) =>
  rows(text).map(([key, name, phaseKey, duration, deps]) =>
    strip({
      key,
      name,
      phaseKey: opt(phaseKey),
      durationDays: num(duration),
      dependsOn: list(deps).map((d) => {
        const [depKey, type, lag] = d.split(':');
        return strip({ key: depKey, type: opt(type), lagDays: num(lag) });
      }),
    }),
  );
export const parseMilestones = (text) => rows(text).map(([key, name, after]) => ({ key, name, afterTasks: list(after) }));
export const parseRisks = (text) =>
  rows(text).map(([key, title, kind, probability, impact, strategy]) =>
    strip({ key, title, kind, probability: num(probability), impact: num(impact), strategy: opt(strategy) }),
  );
export const parseDocuments = (text) => rows(text).map(([key, title, type]) => strip({ key, title, type: opt(type) }));

export const formatPhases = (items = []) => items.map((p) => `${p.key} | ${p.name}`).join('\n');
export const formatTasks = (items = []) =>
  items
    .map(
      (t) =>
        `${t.key} | ${t.name} | ${t.phaseKey ?? ''} | ${t.durationDays ?? ''} | ${(t.dependsOn ?? []).map((d) => [d.key, d.type, d.lagDays].filter((x) => x !== undefined).join(':')).join(', ')}`,
    )
    .join('\n');
export const formatMilestones = (items = []) => items.map((m) => `${m.key} | ${m.name} | ${(m.afterTasks ?? []).join(', ')}`).join('\n');
export const formatRisks = (items = []) =>
  items.map((r) => `${r.key} | ${r.title} | ${r.kind} | ${r.probability} | ${r.impact} | ${r.strategy ?? ''}`).join('\n');
export const formatDocuments = (items = []) => items.map((d) => `${d.key} | ${d.title} | ${d.type ?? ''}`).join('\n');
