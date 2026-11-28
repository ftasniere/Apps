/** Les 10 modèles standards proposés à l'import (« Importer les modèles standards »). Corps en Markdown restreint + variables fermées. */
const head = (title) =>
  `# ${title} — {{projet.nom}}\n\nProjet : {{projet.code}} · Version {{document.version}} · {{date.jour}}\nOrganisation : {{organisation.nom}}\n`;

export const STANDARD_TEMPLATES = Object.freeze(
  [
    {
      type: 'charter',
      name: 'Charte projet',
      description: 'Cadre, objectifs, sponsor et jalons du projet.',
      body: `${head('Charte projet')}
## Contexte et objectifs
{{projet.description}}

## Gouvernance
- Sponsor : {{projet.sponsor}}
- Chef de projet : {{projet.chef}}

## Calendrier
- Début prévu : {{projet.debut}}
- Fin prévue : {{projet.fin}}
{{#jalons}}
- {{nom}} : {{date}}
{{/jalons}}

## Budget
- Prévu : {{projet.budget.prevu}}
`,
    },
    {
      type: 'business_case',
      name: 'Business case',
      description: 'Justification, bénéfices attendus et budget.',
      body: `${head('Business case')}
## Problème à résoudre
{{projet.description}}

## Budget
- Prévu : {{projet.budget.prevu}}
- Engagé : {{projet.budget.engage}}

## Risques principaux
{{#risques}}
- {{titre}} (criticité {{criticite}})
{{/risques}}

## Recommandation
`,
    },
    {
      type: 'project_plan',
      name: 'Plan de projet',
      description: 'Phases, jalons, organisation et risques.',
      body: `${head('Plan de projet')}
## Périmètre
{{projet.description}}

## Organisation
- Sponsor : {{projet.sponsor}}
- Chef de projet : {{projet.chef}}

## Jalons
{{#jalons}}
- {{nom}} : {{date}}
{{/jalons}}

## Risques
{{#risques}}
- {{titre}} ({{statut}})
{{/risques}}
`,
    },
    {
      type: 'communication_plan',
      name: 'Plan de communication',
      description: 'Cibles, messages et calendrier de communication.',
      body: `${head('Plan de communication')}
## Objectifs de communication
## Parties prenantes et messages
## Calendrier
- Début du projet : {{projet.debut}}
- Fin du projet : {{projet.fin}}
## Responsable
- {{projet.chef}}
`,
    },
    {
      type: 'minutes',
      name: 'Compte rendu',
      description: 'Compte rendu de réunion.',
      body: `${head('Compte rendu')}
## Participants
## Points abordés
## Décisions
{{#decisions}}
- {{sujet}} ({{statut}}, {{date}})
{{/decisions}}

## Actions
`,
    },
    {
      type: 'progress_report',
      name: 'Rapport d’avancement',
      description: 'Avancement, budget consommé, risques et jalons.',
      body: `${head('Rapport d’avancement')}
## Synthèse
- Phase : {{projet.phase}}
- Statut : {{projet.statut}}
- Avancement : {{projet.avancement}}

## Budget
- Prévu : {{projet.budget.prevu}}
- Engagé : {{projet.budget.engage}}
- Consommé : {{projet.budget.consomme}}

## Jalons
{{#jalons}}
- {{nom}} : {{date}}
{{/jalons}}

## Risques
{{#risques}}
- {{titre}} (criticité {{criticite}}, {{statut}})
{{/risques}}
`,
    },
    {
      type: 'decision_record',
      name: 'PV de décision',
      description: 'Décisions prises et leur contexte.',
      body: `${head('PV de décision')}
## Décisions
{{#decisions}}
- {{sujet}} — {{statut}} ({{date}})
{{/decisions}}

## Signataires
- Sponsor : {{projet.sponsor}}
`,
    },
    {
      type: 'risk_register',
      name: 'Registre des risques',
      description: 'Liste des risques du projet.',
      body: `${head('Registre des risques')}
## Risques
{{#risques}}
- {{titre}} — criticité {{criticite}} — {{statut}}
{{/risques}}
`,
    },
    {
      type: 'deliverable',
      name: 'Livrable',
      description: 'Fiche de livrable.',
      body: `${head('Livrable')}
## Description
## Critères d’acceptation
## Responsable
- {{projet.chef}}
`,
    },
    {
      type: 'closure_report',
      name: 'Bilan de clôture',
      description: 'Bilan final : résultats, budget, enseignements.',
      body: `${head('Bilan de clôture')}
## Résultats
- Statut : {{projet.statut}}
- Avancement : {{projet.avancement}}

## Budget
- Prévu : {{projet.budget.prevu}}
- Consommé : {{projet.budget.consomme}}

## Décisions marquantes
{{#decisions}}
- {{sujet}} ({{date}})
{{/decisions}}

## Enseignements
`,
    },
  ].map((t) => Object.freeze({ ...t, format: 'docx' })),
);
