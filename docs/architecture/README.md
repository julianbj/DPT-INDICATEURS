# Architecture

Dernière vérification contre le code : 2026-11-13.

## Vues

| Vue | Répond à |
|---|---|
| [Conteneurs](conteneurs.md) | De quoi le système est-il fait, que lit-il, que produit-il (rapport, pages nominative et publique), où passe la frontière de confidentialité ? |

## Glossaire

- **Table de faits** : une ligne par saisie retenue, déjà classée, avec son année-mois (`LigneFaits`, `src/indicateurs/modele.py`).
- **Bascule de pôle** : règle qui reclasse les saisies de collaborateurs désignés d'un pôle vers un autre (`config/bascules_pole.toml`).
- **Version nominative / publique** : les deux livrables HTML autonomes ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)), écrits par la génération dans les sous-dossiers `nominatif/` et `public/` du dossier de sortie (`src/indicateurs/livrables.py`). La version publique embarque une table agrégée, sans colonne nominative ([ADR-0004](../decisions/0004-version-publique-agregee.md), `src/indicateurs/publique.py`).
- **Libellé public de pôle** : code du pôle, `Autres pôles` ou libellé vide (groupe non diffusé), selon le nombre de collaborateurs distincts du pôle ce mois-là (seuil `k` = 3).
- **Bloc de données** : JSON intégré à chaque page (`<script type="application/json" id="donnees">`), table encodée par dictionnaires (`src/indicateurs/embarque.py`), décodé dans le navigateur par `affichage.js`.
- **Moteur d'agrégation** : script JS sans règle métier (`src/indicateurs/site/moteur.js`) qui filtre, regroupe, somme et compte les valeurs distinctes.
- **Scan anti-fuite** : contrôle bloquant du texte final de la page publique (`src/indicateurs/antifuite.py`).

Les termes métier détaillés et les services sont décrits dans les capacités [Sources et table de faits](../capacites/sources-et-table-de-faits.md) et [Restitution des indicateurs](../capacites/restitution-des-indicateurs.md).
