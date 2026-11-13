# Architecture

Dernière vérification contre le code : 2026-11-13.

## Vues

| Vue | Répond à |
|---|---|
| [Conteneurs](conteneurs.md) | De quoi le système est-il fait, que lit-il, que produit-il, où passe la frontière de confidentialité ? |

## Glossaire

- **Table de faits** : une ligne par saisie retenue, déjà classée, avec son année-mois (`LigneFaits`, `src/indicateurs/modele.py`).
- **Bascule de pôle** : règle qui reclasse les saisies de collaborateurs désignés d'un pôle vers un autre (`config/bascules_pole.toml`).
- **Version nominative / publique** : les deux livrables HTML, avec et sans noms, décidés par [ADR-0003](../decisions/0003-livrable-fichier-html-unique.md) mais pas encore codés.

Les termes métier détaillés et les services sont décrits dans la capacité [Sources et table de faits](../capacites/sources-et-table-de-faits.md).
