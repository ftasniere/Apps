export const CRITERES = [
  { id: 1, titre: 'Ouverture en file://, depuis le partage et depuis le poste (Chrome et Edge)' },
  { id: 2, titre: 'Accès retrouvé en un clic après réouverture du navigateur' },
  { id: 3, titre: 'Politiques d’entreprise : écriture autorisée sur les postes cibles' },
  { id: 4, titre: 'Délai de visibilité mesuré' },
  { id: 5, titre: 'Verrou : aucune double attribution (viser 1 000 essais, 2 à 10 postes)' },
  { id: 6, titre: 'Écritures concurrentes : tous les conflits détectés, aucune version perdue' },
  { id: 7, titre: 'Coupure réseau ou fermeture pendant l’écriture : rien de corrompu, saisie récupérable' },
  { id: 8, titre: '50 sessions, 10 000 fiches : temps mesurés' },
];

export interface Mesure { essai: string; date: string; poste: string; resultat: Record<string, unknown> }
export interface Constat { verdict: '' | 'conforme' | 'non conforme'; commentaire: string }

export function rapport(mesures: Mesure[], constats: Record<number, Constat>, agent: string) {
  const l = ['# Rapport de validation du prototype', '', `Édité le ${new Date().toLocaleString('fr-FR')}`, '', `Navigateur : ${agent}`, ''];
  l.push('## Critères', '', '| # | Critère | Verdict | Commentaire |', '|---|---|---|---|');
  const net = (s: string) => s.replace(/[|\r\n]+/g, ' ');
  for (const c of CRITERES)
    l.push(`| ${c.id} | ${c.titre} | ${constats[c.id]?.verdict || 'non évalué'} | ${net(constats[c.id]?.commentaire ?? '')} |`);
  l.push('', '## Mesures', '');
  for (const m of mesures) {
    l.push(`### ${m.essai} — ${m.poste}, ${new Date(m.date).toLocaleString('fr-FR')}`, '');
    for (const [k, v] of Object.entries(m.resultat)) l.push(`- ${k} : ${v === true ? 'oui' : v === false ? 'NON' : v}`);
    l.push('');
  }
  return l.join('\n');
}
