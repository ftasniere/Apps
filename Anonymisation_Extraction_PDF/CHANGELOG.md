# Journal des modifications

## 2.0.1

- **Détection des personnes** : la règle « civilité » (M., Mme, Dr…) ne franchit plus les retours à la ligne. `M. Martin⏎Adresse : …` n'est plus lu comme la personne « Martin Adresse ». Les mots de formulaire (Adresse, Patient, Tél., Courriel…) sont retirés en fin de nom et ne sont plus propagés dans le document.
- **Courriels** : les lettres accentuées (et autres lettres Unicode) sont acceptées dans la partie locale et le domaine. `prénom.nom@exemple.fr` est masqué en entier au lieu de laisser « pré » visible.
- **Accessibilité** : le focus clavier et la position de défilement de la page sont conservés quand l'interface est redessinée (cocher une donnée, changer un filtre ou un mode).
