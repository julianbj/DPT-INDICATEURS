---
id: ECR-NNN
titre: Nom de l'écran
capacite:                # nom de la note de docs/capacites/, sans .md ; exigé dès qu'une capacité existe
statut: actif            # actif | retiré
---

- Rôle : ce que l'utilisateur vient y faire.
- Accès : profils autorisés ; ce que voit un utilisateur non autorisé.
- États : chargement, vide, erreur de service.

| Donnée | Libellé | Type et format | Obligatoire | Mode | Source ou destination | Contrôles |
|---|---|---|---|---|---|---|
| `nom` | Nom | texte, 1 à 80 caractères | oui | saisie | entrée du service d'enregistrement | CS-1 |
| `total` | Total TTC | montant, 2 décimales | — | affichage | sortie du service de lecture | — |

| Action | Disponible si | Déclenche | Suite |
|---|---|---|---|
| Ouverture de l'écran | — | service de lecture | — |
| Valider | tous les contrôles passent | service d'enregistrement | RN-1 |

## Contrôles de surface
Contrôles faits sur l'écran, avant tout appel de service. Le service revérifie toujours ce que l'écran contrôle.

| Id | Donnée | Règle | Moment | Message |
|---|---|---|---|---|
| **CS-1** | `nom` | obligatoire, 80 caractères au plus | à la soumission | « Le nom est obligatoire. » |

## Règles de navigation
Tous les départs de cet écran, y compris les retours, les annulations, les erreurs et les accès refusés.

| Id | Événement | Condition | Vers |
|---|---|---|---|
| **RN-1** | Valider | l'enregistrement réussit | reste sur l'écran, avec message de confirmation |

## Historique
Une ligne par spécification qui a créé ou modifié l'écran.

| Spec | Changement |
|---|---|
| SPEC-NNNN | Création |
