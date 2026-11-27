# Architecture

Dernière vérification contre le code : 2026-11-26.

## Vues

| Vue | Répond à |
|---|---|
| [Conteneurs](conteneurs.md) | De quoi le système est-il fait, que lit-il, que produit-il (rapport ; pages nominative et publique ; présentation PowerPoint du mois ; pages individuelles `_PERSONNEL`, avec archive et correspondance `_NOMINATIF` sous `--tous` ; exports image et Excel du navigateur), où passe la frontière de confidentialité ? |

## Glossaire

- **Table de faits** : une ligne par saisie retenue, déjà classée, avec son année-mois (`LigneFaits`, `src/indicateurs/modele.py`).
- **Bascule de pôle** : règle qui reclasse les saisies de collaborateurs désignés d'un pôle vers un autre (`config/bascules_pole.toml`).
- **Version nominative / publique** : les deux livrables HTML autonomes ([ADR-0003](../decisions/0003-livrable-fichier-html-unique.md)), écrits par la génération dans les sous-dossiers `nominatif/` et `public/` du dossier de sortie (`src/indicateurs/livrables.py`). La version publique embarque une table agrégée, sans colonne nominative ([ADR-0004](../decisions/0004-version-publique-agregee.md), `src/indicateurs/publique.py`).
- **Présentation du mois** : fichier PowerPoint de 5 diapositives aux graphiques natifs, construit sur la composition publique par la commande `mise run presentation` ([ADR-0007](../decisions/0007-exports.md), `src/indicateurs/presentation.py`).
- **Page individuelle** : HTML autonome d'un collaborateur interne (suffixe `_PERSONNEL`), avec ses lignes et la composition publique, produit par `mise run individuel` ; avec `--tous`, une archive et un fichier de correspondance suffixés `_NOMINATIF`, réservés à l'analyste ([ADR-0007](../decisions/0007-exports.md), `src/indicateurs/individuel.py`).
- **Exports du navigateur** : image PNG d'un graphique (téléchargée ou copiée dans le presse-papiers) et classeur `.xlsx` d'un tableau ou d'un panneau, produits par la page ouverte, sans fichier écrit par l'outil ; suffixés `_NOMINATIF` depuis la page nominative (SRV-013, SRV-014, `src/indicateurs/site/affichage.js`).
- **Libellé public de pôle** : code du pôle, `Autres pôles` ou libellé vide (groupe non diffusé), selon le nombre de collaborateurs distincts du pôle ce mois-là (seuil `k` = 3).
- **Bloc de données** : JSON intégré à chaque page (`<script type="application/json" id="donnees">`), table encodée par dictionnaires (`src/indicateurs/embarque.py`), décodé dans le navigateur par `affichage.js`.
- **Moteur d'agrégation** : script JS sans règle métier (`src/indicateurs/site/moteur.js`) qui filtre, regroupe, somme et compte les valeurs distinctes.
- **Scan anti-fuite** : contrôle bloquant, par zones, de ce qui sort de la zone nominative (`src/indicateurs/antifuite.py`) : texte final de la page publique (`livrables.py`), parties de la présentation, classeurs embarqués compris (`presentation_controle.py`), et chaque page individuelle, avec les termes des autres collaborateurs (`individuel.py`).

Les termes métier détaillés et les services sont décrits dans les capacités [Sources et table de faits](../capacites/sources-et-table-de-faits.md) et [Restitution des indicateurs](../capacites/restitution-des-indicateurs.md).
