---
titre: Sources et table de faits
domaine:
---

## But
Lire les trois exports Excel du département (charges Sciforma, planification, budget OBC), leur appliquer toutes les règles métier et produire une table de faits classée, ainsi que les indicateurs qui ne dépendent d'aucun filtre. C'est la seule couche qui porte des règles métier ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md)) ; tout ce qui s'affiche ensuite agrège ces données sans rien décider.

## Périmètre
- Sélection du fichier source le plus récent de chaque dossier.
- Lecture des colonnes par nom, conversion des valeurs, arrêt explicite sur toute anomalie de structure ou de valeur.
- Règles de classement d'une ligne de saisie : exclusion « Générique », bascules de pôle, colonnes reconstruites, groupe d'activité, CDV, catégorie, prestataire, poste OBC.
- Budget annuel validé par objet de coût.
- Indicateurs indépendants des filtres : lignes projet et leurs saisies, alertes, liste planif « sans aucune saisie », base de projection OBC.
- Contrôles de cohérence bloquants et rapport d'exécution.
- Hors de cette capacité : la page HTML, sa version publique, le scan anti-fuite des noms et le moteur d'agrégation JS (capacité [Restitution des indicateurs](restitution-des-indicateurs.md)), les exports.

## Services
Services Python appelés par la commande de génération (tâche `mise run generer`). Les contrats détaillés vivent dans le code (`src/indicateurs/`) et dans [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md) et [SPEC-0002](../specs/0002-indicateurs-independants-des-filtres.md).

| Id | Service | Entrée | Sortie | Erreurs |
|---|---|---|---|---|
| **SRV-001** | Sélectionner les fichiers sources | dossier racine des sources | pour chaque source (charges, planif, budget OBC) : chemin, date de modification et empreinte SHA-256 du fichier retenu ; avertissements de dates proches et de date de modification future | dossier absent ; aucun `.xlsx` exploitable ; fichier retenu de plus de 200 Mo, refusé avant toute ouverture, ou ayant grossi au-delà entre le contrôle et la lecture bornée (M-4) ; accès au fichier refusé par le système (droits, verrou, fichier disparu), message neutre qui nomme la source par son rôle, sans nom ni chemin de fichier |
| **SRV-002** | Construire la table de faits | fichier de charges retenu, table des bascules de pôle (`config/bascules_pole.toml`, hors dépôt) | table de faits (une ligne par saisie, classée) et compteurs du rapport (dont période couverte, collaborateurs distincts, empreinte de la table des bascules) ; avertissement si un identifiant visé est absent des données | classeur trop volumineux (taille décompressée, taux de compression, ou feuille de plus de 10 000 000 cellules) ou invalide ; formule dans une colonne lue ; onglet ou colonne absent ; valeur non convertible ; champ obligatoire vide ; table des bascules introuvable ou mal formée ; contrôle de cohérence en échec |
| **SRV-003** | Lire le budget OBC | fichier budget retenu | budget interne, AT et total par objet de coût ; avertissement si la ligne de total diffère | classeur trop volumineux ou invalide ; formule dans une colonne lue ; nombre d'onglets différent de un ; colonne absente ; montant non reconnu |
| **SRV-004** | Calculer les indicateurs indépendants des filtres | table de faits, fichier planif retenu | dernier mois des données, lignes projet (première et dernière saisie, alerte), liste planif « sans aucune saisie », base de projection OBC ; avertissements (dernier mois postérieur à l'export de charges, libellé planif citant une personne, feuille non convertible) | classeur planif trop volumineux ou invalide ; formule dans une colonne lue ; onglet ou colonne planif absent ; `WBS` en nombre ou à deux points ou plus ; contrôle de cohérence en échec |
| **SRV-005** | Contrôler les sources (commande) | dossier racine des sources | rapport d'exécution sur la sortie standard, avertissements et erreurs sur la sortie d'erreur, sans nom ni identifiant de collaborateur (libellés, noms d'onglets, en-têtes et noms des fichiers sources qui en contiennent masqués ; messages émis avant que les noms soient connus neutres : source nommée par son rôle, colonne ou onglet attendu, jamais un nom réel de fichier, d'onglet ou d'en-tête ; de même pour une erreur système de lecture d'une source, sans chemin ni trace d'exécution) ; code de sortie 0 si tout passe | code de sortie non nul à la première erreur bloquante |

## Règles durables
- **Une seule implémentation des règles**, en Python : aucune règle de classement n'est réécrite ailleurs.
- **Aucune valeur illisible n'est traitée comme 0** : une valeur attendue non convertible arrête la génération ou, quand une spec le prévoit explicitement, est écartée et signalée à part.
- **Un contrôle de cohérence en échec est bloquant** : message explicite, code de sortie non nul, aucune sortie partielle.
- **Le temps de référence est celui des données** (dernier mois présent), jamais la date du jour.
- **Chaque saisie porte son année et son mois** (`AAAA-MM`).
- **Les exports sources ne sont jamais modifiés par l'outil** : aucun fichier des dossiers `import_*/` n'est supprimé, déplacé, renommé ni modifié ; l'utilisateur range ou efface lui-même les anciens exports ([SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md), décision de sécurité n° 1).
- **Données réelles hors dépôt** ; les tests n'utilisent que des jeux synthétiques, construits dans un dossier temporaire.
- **Aucun nom ni identifiant de collaborateur sur les sorties de la commande** : rapport et messages n'en citent aucun ; aucun nom réel de fichier, d'onglet ou d'en-tête n'y apparaît non masqué ([SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md), section 7).
