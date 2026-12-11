# Limites de sécurité du mode local

1. **Pas de contrôle d'accès fort.** Les profils et mots de passe sont vérifiés dans le navigateur. Une personne qui a accès en écriture au dossier OneDrive ou au code peut modifier `users.json`, `rights.json` ou l'application. **Les droits OneDrive / SharePoint du dossier sont la vraie barrière** : seules les personnes habilitées doivent y avoir accès, et l'écriture doit être limitée aux gestionnaires et administrateurs.
2. **Mots de passe** : PBKDF2-SHA256, 600 000 itérations, sel par compte, comparaison à temps constant, temporisation après échec. Un attaquant qui copie `users.json` peut tenter une attaque hors ligne : imposer des phrases de passe longues.
3. **Journal d'audit** : chaîné par empreintes (toute modification d'un événement est détectée). Il n'est ni signé ni centralisé : la suppression complète d'un fichier mensuel n'est pas détectable.
4. **Pas de gestion multi-utilisateur concurrente** : les conflits OneDrive sont détectés (date de modification) mais pas fusionnés. Il faut recharger puis refaire la modification.
5. **Lanceur OCR** : `--allow-file-access-from-files` permet aux pages `file://` du **profil dédié** de lire d'autres fichiers locaux. Ne pas ouvrir d'autres fichiers HTML dans ce profil.
6. **Confidentialité** : aucune requête réseau (CSP `connect-src 'none'`), aucun stockage des documents. Le **journal des remplacements** et les **résultats d'extraction** exportés contiennent des données personnelles : ils doivent être stockés et supprimés selon la politique de l'organisation.
7. **Anonymisation automatique non garantie** : la détection repose sur des règles. La **validation manuelle est obligatoire** avant export. Les noms sans civilité ni libellé, les données manuscrites et les erreurs d'OCR peuvent échapper à la détection. Le contrôle final réduit ce risque sans l'éliminer.
8. **Mémoire** : les données sont effacées à la fermeture de l'onglet (événement `pagehide`). Un plantage du navigateur ou un vidage mémoire système échappent au contrôle de l'application.
9. **Postes maîtrisés** : navigateur à jour, session Windows personnelle, OneDrive professionnel, antivirus actif.
