# Changelog

Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) ; versions : [SemVer](https://semver.org/lang/fr/).

## [1.0.0] — non publiée

Première version de la refonte. Elle remplace l'ancien outil (site HTML produit par `scripts/export_data.py` et `maj_donnees.bat`), retiré du dépôt. Mode d'emploi : [docs/guide-utilisation.md](docs/guide-utilisation.md).

### Ajouts
- `mise run generer` : contrôle des trois exports Sciforma (charges, planif, budget OBC), table de faits, puis deux pages HTML autonomes, nominative et publique, écrites en tout ou rien, avec un rapport sans nom.
- Six vues : Département, CDV, Projet, OBC, Collaborateur et Prestataire (ces deux dernières dans la version nominative seulement), thèmes clair et sombre.
- Export de chaque graphique en image (PNG, télécharger ou copier) et de chaque tableau ou panneau en Excel, depuis la page, sans connexion.
- `mise run presentation` (`--mois AAAA-MM`, `--cumul`) : présentation PowerPoint du mois, 5 diapositives à graphiques natifs et notes d'analyse, sur les données publiques.
- `mise run individuel` (`--collaborateur <identifiant>` ou `--tous`) : une page personnelle par collaborateur interne, avec « Mes indicateurs », « Mon équipe » et « Notre département » ; avec `--tous`, archive et fichier de correspondance.
- Aperçus sur jeu synthétique : `mise run presentation:apercu`, `mise run individuel:apercu`.
- Table des bascules de pôle (`config/bascules_pole.toml`) et liste d'exceptions du scan (`config/exceptions_antifuite.toml`), avec leurs exemples versionnés.

### Modifications par rapport à l'ancien outil
- Une saisie porte son année et son mois : au-delà de douze mois d'historique, deux mois de même numéro ne s'additionnent plus.
- Les règles de classement existent en un seul exemplaire (Python) ; la page ne fait qu'agréger.
- Les contrôles de cohérence arrêtent la commande au lieu d'afficher un message de console.
- Libellé « CDV numérotées » à la place de « CDV (1-9) ».

### Sécurité
- Version publique agrégée : pôles de moins de 3 collaborateurs regroupés mois par mois ; mois où le département compte moins de 3 collaborateurs non publiés.
- Scan anti-fuite bloquant de la page publique, de la présentation et de chaque page individuelle.
- Messages et rapport sans nom ni identifiant ; les sources sont désignées par leur rôle, jamais par leur nom de fichier, y compris quand la lecture échoue.
- Bornes contre les fichiers piégés : 200 Mo par fichier, contrôlés avant ouverture ; taille décompressée et taux de compression ; 10 000 000 cellules par feuille ; formules refusées dans les colonnes lues.
- Écriture atomique des livrables ; sorties, configuration réelle et fichiers `_NOMINATIF` ou `_PERSONNEL` ignorés par Git.

### Incompatibilités
- L'ancien site (`site/`), ses scripts et `maj_donnees.bat` n'existent plus. Marche à suivre : déposer les exports dans `import_charges/`, `import_planif/` et `import_OBC/`, puis lancer `mise run generer` (guide, sections 2 et 3).
- Les noms des fichiers produits changent : `Indicateurs_ARCH_<AAAA-MM>_NOMINATIF.html` et `…_PUBLIC.html`, dans `sortie/nominatif/` et `sortie/public/`.
