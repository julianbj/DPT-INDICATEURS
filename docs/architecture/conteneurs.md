# Conteneurs

Vue C4 de niveau 2 : de quoi DPT-INDICATEURS est fait, ce qu'il lit et ce qu'il produit. Elle décrit ce qui existe dans le code ([ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md), Conséquences). Vérifiée contre le code le 2026-11-13 (branche `chore/refonte-architecture`).

À ce jour, la génération n'écrit aucun fichier. Elle s'arrête à un objet `Resultat` en mémoire et à un rapport sur le terminal.

```mermaid
flowchart LR
    analyste(["Analyste [personne]<br/>dépose les exports, lance la génération, lit le rapport"])
    sciforma["Sciforma [progiciel, externe]<br/>produit les exports Excel"]

    subgraph nominatif["Zone nominative : poste de l'analyste (données personnelles)"]
        direction LR
        subgraph sources["Sources, ignorées par git"]
            charges[("import_charges/ [xlsx]<br/>saisies de temps par collaborateur")]
            planif[("import_planif/ [xlsx]<br/>planification des projets")]
            obc[("import_OBC/ [xlsx]<br/>budget par objet de coût")]
            bascules[("config/bascules_pole.toml [TOML, hors dépôt]<br/>bascules de pôle, désigne des personnes")]
        end
        tache["Tâche generer [mise]<br/>lance uv run python -m indicateurs"]
        generation["Génération indicateurs [Python 3.15, openpyxl]<br/>applique toutes les règles, contrôle, construit Resultat en mémoire"]
        stdout["Sortie standard [texte]<br/>rapport d'exécution sans nom"]
        stderr["Sortie d'erreur [texte]<br/>avertissements et erreurs bloquantes, masqués"]
    end

    analyste -->|"exporte [interface Sciforma]"| sciforma
    analyste -->|"dépose les exports [copie de fichiers]"| sources
    analyste -->|"lance mise run generer [shell]"| tache
    tache -->|"exécute [processus uv]"| generation
    generation -->|"lit le .xlsx le plus récent [fichier, openpyxl]"| charges
    generation -->|"lit [fichier, openpyxl]"| planif
    generation -->|"lit [fichier, openpyxl]"| obc
    generation -->|"lit [fichier, tomllib]"| bascules
    generation -->|"écrit le rapport [flux texte]"| stdout
    generation -->|"écrit avertissements et erreurs [flux texte]"| stderr
    analyste -->|"lit [terminal]"| stdout

    classDef externe fill:#eeeeee,stroke:#666666,color:#333333
    class sciforma externe
```

**Légende.** Rectangles arrondis : personnes. Cylindres : fichiers lus. Gris : système externe. Les flèches vont dans le sens de l'appel : la génération *lit* les sources. Le `subgraph` « Zone nominative » marque la frontière de confidentialité : tout ce qu'il contient reste sur le poste de l'analyste.

## Éléments

| Élément | Technologie | Responsabilité | Code ou emplacement | Justification |
|---|---|---|---|---|
| Analyste | personne | Exporte depuis Sciforma, dépose les fichiers, maintient la table des bascules, lance la génération | — | [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md) |
| Sciforma | progiciel externe | Source des exports Excel | hors du système | [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) |
| `import_charges/`, `import_planif/`, `import_OBC/` | dossiers de `.xlsx` | Exports déposés ; le plus récent de chaque dossier est retenu | racine du dépôt (option `--racine`), ignorés par git (`.gitignore` : `import_*/`) | [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md) |
| `config/bascules_pole.toml` | TOML | Règles de bascule de pôle ; désigne des collaborateurs | hors dépôt (`.gitignore`) ; exemple synthétique versionné : `config/bascules_pole.exemple.toml` | [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md), [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) |
| Tâche `generer` | mise | Point d'entrée : `uv run python -m indicateurs --racine . --bascules config/bascules_pole.toml` | `mise.toml` | [ADR-0001](../decisions/0001-mise-point-d-entree.md) |
| Génération `indicateurs` | Python 3.15, openpyxl, bibliothèque standard (`tomllib`, `zipfile`, `hashlib`) | Seule couche porteuse de règles métier : sélectionne et contrôle les sources, construit la table de faits, le budget OBC et les indicateurs indépendants des filtres, applique les contrôles bloquants ; rend un `Resultat` en mémoire (table, budget, indicateurs, rapport) | `src/indicateurs/` | [ADR-0000](../decisions/0000-stack-technique.md), [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) |
| Sortie standard | texte | Rapport d'exécution, sans nom ni identifiant ; code de sortie 0 | `src/indicateurs/commande.py` (`ecrire_rapport`) | SRV-005, [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md) |
| Sortie d'erreur | texte | `Avertissement : …` au fil de l'eau, `Erreur : …` puis code de sortie 1 ; libellés citant une personne masqués | `src/indicateurs/commande.py` (`main`), `src/indicateurs/masquage.py` | SRV-005, [SPEC-0001](../specs/0001-lecture-des-sources-et-table-de-faits.md) |

### Modules de la génération et services

La capacité [Sources et table de faits](../capacites/sources-et-table-de-faits.md) définit les services. `generation.generer` les enchaîne dans cet ordre et `commande.main` les expose. Il n'y a pas de vue Composants séparée : l'enchaînement est linéaire et tient dans `src/indicateurs/generation.py`.

| Service | Modules | Rôle |
|---|---|---|
| SRV-001 Sélectionner les fichiers sources | `selection.py`, `classeurs.py` (`controler_archive`) | Fichier le plus récent par dossier, date, SHA-256 ; contrôle de l'archive avant ouverture |
| SRV-002 Construire la table de faits | `charges.py`, `bascules.py`, `regles.py`, `controles.py` (`controler_table`) | Lecture des charges, bascules de pôle, règles de classement (fonctions pures), contrôles bloquants |
| SRV-003 Lire le budget OBC | `budget.py` | Budget interne, AT et total par objet de coût |
| SRV-004 Calculer les indicateurs indépendants des filtres | `calculs.py`, `planif.py`, `controles.py` (`controler_indicateurs`) | Dernier mois, lignes projet et alertes, planif « sans aucune saisie », base de projection OBC |
| SRV-005 Contrôler les sources (commande) | `commande.py`, `__main__.py` | Arguments, rapport sur la sortie standard, messages sur la sortie d'erreur, code de sortie |
| *(transverse)* | `classeurs.py`, `masquage.py`, `modele.py`, `generation.py` | Accès aux cellules et contrôle des formules ; masquage des libellés qui citent un collaborateur ; types partagés (`LigneFaits`, `Resultat`, `Rapport`, `ErreurBloquante`) ; orchestration |

## Frontière de confidentialité

- **Nominatif** : les exports, la table des bascules et le `Resultat` en mémoire (colonnes `id_collaborateur` et `nom` de `LigneFaits`) restent sur le poste de l'analyste, hors dépôt git.
- **Sorties de la commande** : elles sont déjà sans nom ni identifiant (SRV-005, `masquage.py`), parce qu'un agent IA peut les lire (limite L3 du [modèle de menaces](../securite/menaces.md)).
- **Diffusion** : la diffusion hors du poste (fichier HTML nominatif et version publique sans nom, limite L5) est décidée par [ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md) et [ADR-0003](../decisions/0003-livrable-fichier-html-unique.md), mais elle n'est pas encore codée. Elle entrera dans cette vue avec son code. La composition de la version publique reste à décider : voir la menace M-15 du [modèle de menaces](../securite/menaces.md).

## Points à confirmer

- **Origine du budget OBC** : l'onglet lu par `charges.py` et `planif.py` s'appelle `Sciforma`, mais le code ne dit pas si l'export de `import_OBC/` provient aussi de Sciforma.
- **Dossier de sortie des HTML** : il n'est pas défini. `.gitignore` n'ignore que `/Indicateurs_*.html` et `site/data_*.js` (menace M-21).
- **Emplacement du gabarit et des ressources** dans le dépôt, et sort de l'ancien `site/` : à fixer par la spec du squelette du site.
- **Plateforme des utilisateurs** (postes Windows, Edge ou Chrome, lanceur double-clic) : hypothèse de l'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md), décision différée.
- **Exports PowerPoint, Excel et export individuel** : non représentés, ce sont des décisions différées de l'[ADR-0002](../decisions/0002-refonte-table-de-faits-python-et-site-statique.md).
