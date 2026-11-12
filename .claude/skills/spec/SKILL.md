---
name: spec
description: Rédige ou révise la spécification d'une fonctionnalité dans docs/specs/, avec les fiches d'écran (docs/ecrans/) et les capacités (docs/capacites/) qu'elle fait évoluer. Utiliser quand l'utilisateur décrit une fonctionnalité à construire, demande une spec, des critères d'acceptation, la description d'un écran, de ses données, de ses contrôles de surface ou de sa navigation, une capacité, ou avant de commencer une branche feat/.
---
# Rédiger une spécification

Conventions complètes : `docs/specs/README.md`. Gabarit : `docs/specs/_gabarit.md`.

1. **Comprendre.** Lis `CLAUDE.md`, les specs et ADR existants, et le code concerné. Vérifie qu'aucune spec ne couvre déjà le besoin ; si oui, propose de la réviser plutôt que d'en créer une. Une spec `validée` ou `implémentée` est figée : tu ne peux pas la modifier. Pour la réviser, demande à l'utilisateur de la repasser lui-même en `brouillon` ; pour une évolution d'une fonctionnalité déjà livrée, écris plutôt une nouvelle spec qui cite l'ancienne.
2. **Numéroter.** Prends le plus grand numéro de `docs/specs/` plus un. Fichier : `NNNN-titre-en-kebab-case.md`, `id: SPEC-NNNN`, `statut: brouillon`, date du jour.
3. **Rédiger, proportionnellement.** Problème, Objectifs et Critères d'acceptation sont obligatoires. Remplis les autres sections seulement quand elles ont un contenu réel ; supprime les sections vides plutôt que de les remplir de généralités.
4. **Critères d'acceptation.** Chacun est numéroté (`**CA-1**`), décrit un seul comportement observable, et peut être vérifié par un test automatisé. Forme conseillée : « dans telle situation, tel résultat ». Évite « rapide », « simple », « robuste » sans seuil mesurable.
5. **Capacité.** Rattache la spec à une capacité : `capacite: <nom>` dans le frontmatter, où `<nom>` est une note de `docs/capacites/`. Si aucune ne convient, propose-en une nouvelle à l'utilisateur (gabarit `docs/capacites/_gabarit.md`) plutôt que de forcer le rattachement. Sans dossier `docs/capacites/`, laisse le champ vide.
6. **Écrans.** Les écrans ne se décrivent pas dans la spec : chacun a sa fiche dans `docs/ecrans/` (conventions : `docs/specs/README.md`, gabarit : `docs/ecrans/_gabarit.md`), qui décrit son état courant.
   - Cherche d'abord les écrans existants (`ls docs/ecrans/`, `docs/synthese.md`) : une fonctionnalité modifie plus souvent un écran qu'elle n'en crée.
   - **Écran modifié** : mets à jour sa fiche, sur la branche de la fonctionnalité. Une donnée, un contrôle `**CS-n**` ou une règle `**RN-n**` ajouté prend le numéro suivant ; un élément retiré garde son numéro, barré. Ajoute une ligne à son Historique.
   - **Écran créé** : `docs/ecrans/ECR-NNN-titre-en-kebab-case.md`, où NNN suit le plus grand numéro existant ; `statut: actif`, même capacité que la spec sauf raison contraire.
   - Chaque donnée affichée cite le service qui la fournit, chaque donnée saisie celui qui la reçoit. Un contrôle de surface porte son moment et son message exact ; une règle qui dépend de données du serveur est un critère d'acceptation. Chaque action a une issue : annulation, retour, erreur de service et accès refusé compris.
   - Un service nouveau se déclare `**SRV-NNN**` dans le tableau Services de la note de sa capacité ; son contrat détaillé suit le skill `contrat-service`.
   - Dans la spec, la section Écrans liste les écrans créés ou modifiés, avec le changement en une ligne ; la section Services fait de même.
   Dans un projet resté à l'ancienne forme (écrans `### ECR-n` dans les specs), signale à l'utilisateur la commande `mise run docs:migrate` au lieu de mélanger les deux formes.
7. **Ne rien inventer.** Toute règle métier, tout libellé, format ou message que l'utilisateur n'a pas donné est une hypothèse : formule-la dans « Questions ouvertes », jamais comme une exigence.
8. **Sécurité.** Si la fonctionnalité touche l'authentification, les droits, des données personnelles ou sensibles, ou ouvre un point d'entrée, signale qu'un modèle de menaces est à faire avant validation (agent `security-reviewer`) ; ses mesures deviennent des critères d'acceptation.
9. **Repérer les décisions structurantes.** Si la fonctionnalité impose un choix technique durable (stockage, protocole, dépendance majeure), signale qu'un ADR est nécessaire (skill `architecture`) ; une fois l'ADR écrit, ajoute sa référence dans `adr`.
10. **Lier.** Dans le corps de la spec et des fiches d'écran, cite une autre spec, un ADR ou un écran par un lien relatif dont le texte est l'identifiant : `[ADR-0003](../decisions/0003-titre.md)`, `[ECR-012](../ecrans/ECR-012-titre.md)`. Le champ `adr` du frontmatter garde des identifiants nus.
11. **Vérifier.** `mise run specs` doit passer.

Ne passe jamais une spec en `validée` : c'est la décision de l'utilisateur. Termine en lui présentant le fichier, les fiches d'écran et notes de capacité créées ou modifiées (leur diff fait partie de ce qu'il valide), les questions ouvertes à trancher, et en lui demandant de valider.
