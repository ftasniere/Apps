/** Catégories de notifications (réglables par chaque personne : une catégorie peut être masquée). */
export const NOTIFICATION_CATEGORIES = Object.freeze(
  [
    { code: 'document_validation', label: 'Documents à valider ou publier' },
    { code: 'communication_validation', label: 'Communications à valider ou diffuser' },
    { code: 'meeting_prepare', label: 'Réunions à préparer' },
    { code: 'action_late', label: 'Actions en retard' },
    { code: 'risk_critical', label: 'Risques critiques' },
    { code: 'decision_pending', label: 'Décisions en attente' },
    { code: 'weather_update', label: 'Météo à mettre à jour' },
    { code: 'methodology_review', label: 'Fiches méthode à revoir' },
    { code: 'project_alert', label: 'Autres alertes de projet' },
    { code: 'event', label: 'Événements (demandes, décisions, publications)' },
    { code: 'delivery', label: 'Envois à confirmer' },
  ].map((c) => Object.freeze(c)),
);
export const categoryLabel = (code) => NOTIFICATION_CATEGORIES.find((c) => c.code === code)?.label ?? code;
