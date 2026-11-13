# 0003 — Livrable : un fichier HTML unique et autonome par version

- Statut : accepté
- Date : 2026-11-12

## Contexte
[ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md) fixe un site statique ouvert par double-clic (`file://`, hors ligne), en version nominative et en version publique, sans trancher sa forme physique. L'ancien outil livrait un dossier `site/` : deux pages HTML, une feuille de style, des scripts applicatifs, quatre bibliothèques vendorisées et un fichier de données par version. Il fallait copier le dossier entier, et une page séparée de ses fichiers annexes s'affichait vide sans message.

## Options envisagées
- **Dossier avec fichiers annexes** (comme l'ancien `site/`) : pages HTML légères, bibliothèques partagées entre les deux versions ; mais diffusion fragile (copie partielle, chemins relatifs, partage réseau), et le fichier de données reste un fichier à part qu'on peut confondre entre versions.
- **Un fichier HTML unique par version**, tout intégré (CSS, Chart.js et son plugin, moteur d'agrégation, affichage, table de faits) : un seul fichier à envoyer, impossible de mélanger les données d'une version avec la page de l'autre ; en contrepartie, chaque fichier embarque les bibliothèques (~220 Ko) et pèse plus lourd.

## Décision
La génération produit **un fichier HTML unique et autonome par version** (nominative, publique) : aucune ressource externe, ni locale ni réseau. Tout ce qu'il contient est intégré au moment de la génération par le gabarit (bibliothèque standard, [ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md)). Les sources (CSS, JS du moteur et de l'affichage, bibliothèques vendorisées) restent des fichiers séparés dans le dépôt, testables et lisibles ; seul le livrable les assemble.

Toute chaîne intégrée dans une balise `<script>` est neutralisée contre une séquence `</script` littérale.

## Conséquences
- Diffusion : un fichier par version, envoyable par messagerie ou déposable sur un partage.
- Taille : bibliothèques (~220 Ko) + table de faits (~300 Ko par an d'historique selon [ADR-0002](0002-refonte-table-de-faits-python-et-site-statique.md)) ; même seuil de vigilance (~10 Mo).
- Les fichiers générés ne sont pas commités (ils contiennent des données réelles) : ils sont produits dans un dossier de sortie ignoré par git.
- L'export individuel par collaborateur, s'il est repris, suit naturellement le même principe (décision différée de l'ADR-0002).
