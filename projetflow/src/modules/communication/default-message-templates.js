/** Modèles de message standards (importables) : variables fermées uniquement, aucune expression. */
const sign = '\nCordialement,\n{{communication.responsable}}';
export const STANDARD_MESSAGE_TEMPLATES = Object.freeze(
  [
    {
      type: 'minutes',
      name: 'Compte rendu de réunion',
      subject: 'Compte rendu : {{reunion.titre}} du {{reunion.date}}',
      body: `# Compte rendu — {{reunion.titre}}

Projet : {{projet.nom}} ({{projet.code}})
Date : {{reunion.date}} à {{reunion.heure}} · Lieu : {{reunion.lieu}}
Animateur : {{reunion.animateur}} · Secrétaire : {{reunion.secretaire}}

## Participants
{{#participants}}
- {{nom}} ({{presence}})
{{/participants}}

## Points abordés
{{#points}}
- {{titre}} : {{notes}}
{{/points}}

## Décisions
{{#decisions}}
- {{sujet}} ({{statut}}, {{date}})
{{/decisions}}

## Actions
{{#actions}}
- {{titre}} — {{responsable}}, avant le {{echeance}}
{{/actions}}
`,
    },
    {
      type: 'info_note',
      name: 'Note d’information',
      subject: 'Information : {{communication.objet}}',
      body: `# {{communication.objet}}

Projet {{projet.nom}} — {{date.jour}}

Message à compléter pour {{communication.audience}}.${sign}
`,
    },
    {
      type: 'progress_report',
      name: 'Rapport d’avancement',
      subject: 'Avancement du projet {{projet.nom}}',
      body: `# Avancement — {{projet.nom}}

- Phase : {{projet.phase}}
- Statut : {{projet.statut}}
- Avancement : {{projet.avancement}}

## Jalons
{{#jalons}}
- {{nom}} : {{date}}
{{/jalons}}

## Risques suivis
{{#risques}}
- {{titre}} (criticité {{criticite}}, {{statut}})
{{/risques}}${sign}
`,
    },
    {
      type: 'decision',
      name: 'Communication d’une décision',
      subject: 'Décision : {{decision.sujet}}',
      body: `# Décision — {{decision.sujet}}

Projet {{projet.nom}}

- Statut : {{decision.statut}}
- Date : {{decision.date}}
- Résultat : {{decision.resultat}}${sign}
`,
    },
    {
      type: 'alert',
      name: 'Alerte de risque',
      subject: 'Alerte : {{risque.titre}}',
      body: `# Alerte — {{risque.titre}}

Projet {{projet.nom}}

- Criticité : {{risque.criticite}}
- Statut : {{risque.statut}}
- Responsable : {{risque.responsable}}${sign}
`,
    },
    {
      type: 'invitation',
      name: 'Invitation à une réunion',
      subject: 'Invitation : {{reunion.titre}} le {{reunion.date}}',
      body: `# Invitation — {{reunion.titre}}

Projet {{projet.nom}}

- Date : {{reunion.date}} à {{reunion.heure}}
- Lieu ou lien : {{reunion.lieu}}
- Animateur : {{reunion.animateur}}

## Ordre du jour
{{#points}}
- {{titre}}
{{/points}}${sign}
`,
    },
    {
      type: 'newsletter',
      name: 'Newsletter projet',
      subject: 'Newsletter du projet {{projet.nom}}',
      body: `# Newsletter — {{projet.nom}}

{{date.jour}} · {{organisation.nom}}

## Où en est-on ?
- Phase : {{projet.phase}}
- Avancement : {{projet.avancement}}

## Prochains jalons
{{#jalons}}
- {{nom}} : {{date}}
{{/jalons}}${sign}
`,
    },
    {
      type: 'announcement',
      name: 'Annonce',
      subject: '{{communication.objet}}',
      body: `# {{communication.objet}}

Projet {{projet.nom}}

Annonce à compléter.${sign}
`,
    },
  ].map((t) => Object.freeze(t)),
);
