# 0008 — XlsxWriter appelé directement pour les classeurs embarqués de la présentation

- Statut : acceptée
- Date : 2026-11-26

## Contexte
[ADR-0007](0007-exports.md) (accepté) a admis `python-pptx` avec ses dépendances transitives `lxml`, `Pillow`, `XlsxWriter` et `typing_extensions` (E2), en précisant dans sa table « Dépendances acceptées » qu'**aucune n'est appelée directement par le code du projet**. Le code livré s'en écarte sur un point, et ce choix n'a pas été acté par un ADR.

### Faits du dépôt
- `pyproject.toml` déclare `xlsxwriter>=3.3.3,<4` comme dépendance d'exécution directe, à côté de `python-pptx>=1.0.2,<1.1` (ajout du commit `0d473a5`, 2026-11-20). `uv.lock` résout XlsxWriter 3.3.3.
- `src/indicateurs/presentation_composition.py` importe `from xlsxwriter import Workbook` (avec un `# type: ignore[import-untyped]` justifié : XlsxWriter n'a ni annotations ni stubs) et définit :
  - `_ClasseurSansFormule`, sous-classe de `pptx.chart.xlsx.CategoryWorkbookWriter`, qui **remplace la méthode privée `_open_worksheet`** de python-pptx pour ouvrir le classeur avec `OPTIONS_CLASSEUR` (`strings_to_formulas`, `strings_to_urls` et `strings_to_numbers` à faux) et fixer ses propriétés (`set_properties` : champs vides, date de création prise sur l'horloge reçue) ;
  - `_DonneesGraphique`, sous-classe de `CategoryChartData`, qui **remplace la propriété privée `_workbook_writer`** pour utiliser cet écrivain.
- python-pptx 1.0.2 ouvre ce classeur par `Workbook(xlsx_file, {"in_memory": True})`, sans aucun moyen public de passer d'autres options ni de fixer les propriétés. Avec ses valeurs par défaut, XlsxWriter convertit une chaîne commençant par `=` (ou `{=`) en formule et une chaîne qui ressemble à une URL en lien hypertexte avec relation externe ; il date le classeur à l'horloge réelle.
- python-pptx ne contraint XlsxWriter qu'à `>=0.5.7` (métadonnées du paquet installé) : sans déclaration directe, rien ne borne la version qui fournit les options et `set_properties` dont le code dépend.
- Exigences qui imposent ce contrôle :
  - [SPEC-0011](../specs/0011-presentation-powerpoint-du-mois.md), section 6 : conversion en formule et en lien désactivée, **libellés non modifiés** ; critères CA-38 et CA-42, testés dans `tests/test_spec_0011_controles.py` ;
  - [modèle de menaces](../securite/menaces.md) : M-22 (chemin b : conversion désactivée, libellés gardés intacts, sans apostrophe ajoutée ; le résidu qui en découle est accepté par la décision n° 14) et M-27 (propriétés de chaque classeur embarqué fixées par l'outil ; SPEC-0011 section 6, critère P-2) ;
  - la section « Dépendances » de SPEC-0011 prévoit déjà l'exception : les dépendances transitives « ne sont pas appelées directement, sauf les options `strings_to_formulas` et `strings_to_urls` de XlsxWriter ». C'est ADR-0007 qui n'a pas été aligné.
- Aucun référentiel d'exigences importé (`docs/enf/essentiel.md`) : aucune exigence non fonctionnelle à confronter.

### Hypothèses
- Aucune version de python-pptx publiée à ce jour n'expose d'option publique pour l'écriture des classeurs embarqués (constaté sur 1.0.2, la version épinglée ; non vérifié au-delà).

## Options envisagées

### Option A — Acter l'usage direct de XlsxWriter, épinglé (retenue)
XlsxWriter devient une dépendance directe déclarée, bornée `>=3.3.3,<4`, appelée par le seul module `presentation_composition.py`, pour le seul classeur embarqué des graphiques. L'écrivain de classeur de python-pptx reste remplacé par sous-classe.
- **Coût d'implémentation** : nul, c'est le code actuel.
- **Coût de maintenance** : faible. Deux couplages à surveiller : l'API publique de XlsxWriter (options du constructeur, `set_properties`), stable sur la branche 3.x et bornée par `<4` ; et deux membres **privés** de python-pptx (`_open_worksheet`, `_workbook_writer`), que la borne `<1.1` protège et que les tests CA-38 et CA-42 détectent s'ils changent de comportement.
- **Risques** : une montée de version de python-pptx peut casser la sous-classe (échec visible des tests, pas de régression silencieuse : les tests relisent les classeurs embarqués). Une vulnérabilité de XlsxWriter se suit par `mise run audit` comme aujourd'hui.
- **Réversibilité** : bonne ; le code est localisé dans deux petites classes d'un seul module.

### Option B — Passer par la seule API publique de python-pptx et retirer la dépendance directe
Supprimer l'import de `xlsxwriter` et les deux sous-classes ; laisser python-pptx écrire les classeurs avec ses options par défaut ; retirer `xlsxwriter` de `pyproject.toml`.
- **Coût d'implémentation** : faible en code, mais **M-22 et M-27 ne sont plus tenus par l'écriture**. Pour les retrouver, il faut soit modifier les libellés avant de les passer au graphique (préfixe neutralisant), ce que SPEC-0011 section 6 et la mesure décidée pour M-22 écartent ; soit réécrire après coup chaque classeur embarqué (avec openpyxl, qui convertit lui aussi `=…` en formule par défaut, ou à la main), donc un second écrivain à maintenir.
- **Coût de maintenance** : plus élevé que A dans les deux variantes ; la variante « libellés modifiés » change ce que voit le lecteur.
- **Risques** : régression de sécurité (formule ou lien externe dans un classeur diffusé ; propriétés du classeur laissées aux valeurs par défaut de XlsxWriter, date de création à l'horloge réelle comprise, au lieu d'être fixées par l'outil) ; CA-38, CA-42 et le critère P-2 échouent tant qu'aucune mesure de substitution n'est en place ; la spec, aujourd'hui figée, devrait être rouverte par l'utilisateur.
- **Réversibilité** : bonne, mais au prix d'une seconde modification de la spec.

## Décision
**Option A.** L'appel direct de XlsxWriter est le seul moyen, avec python-pptx 1.0.2, de tenir M-22 et M-27 sans modifier les libellés ; le déclarer et le borner rend explicite une dépendance dont le code utilise des options que la contrainte de python-pptx (`>=0.5.7`) ne garantit pas.

Ce point précise [ADR-0007](0007-exports.md), qui reste valable pour tout le reste : dans sa table « Dépendances acceptées », XlsxWriter passe de « dépendance transitive non appelée » à « dépendance directe, appelée par `presentation_composition.py` seulement, pour écrire les classeurs embarqués des graphiques ». `lxml`, `Pillow` et `typing_extensions` restent transitives et non appelées.

## Conséquences
- **Plus simple** : la dépendance réelle est visible dans `pyproject.toml` et dans la section Stack ; l'audit et les montées de version la traitent comme une dépendance du projet.
- **Plus difficile** : une montée de python-pptx demande de vérifier les deux membres privés remplacés ; une montée de XlsxWriter vers 4.x demande de vérifier les options `strings_to_*` et `set_properties`.
- **Règles** :
  - XlsxWriter n'est appelé que dans `presentation_composition.py`, pour le classeur embarqué des graphiques ; tout autre usage (export Excel côté Python, par exemple) demande un nouvel ADR.
  - Les options `strings_to_formulas`, `strings_to_urls` et `strings_to_numbers` restent à faux ; les tests CA-38 et CA-42 de SPEC-0011 en sont le garde-fou et ne se modifient pas pour accompagner une montée de version.
  - Les bornes `python-pptx>=1.0.2,<1.1` et `xlsxwriter>=3.3.3,<4` ne s'élargissent qu'après passage de ces tests.
- **À surveiller** : une version de python-pptx qui exposerait les options du classeur ou ses propriétés permettrait de supprimer les sous-classes ; la dépendance directe resterait alors à réexaminer par un nouvel ADR.
- **Réversibilité** : si python-pptx devenait inutilisable, la variante sans dépendance d'[ADR-0007](0007-exports.md) (graphiques avec valeurs en cache, sans classeur embarqué) supprimerait aussi XlsxWriter.

## Questions ouvertes
1. Acceptation de la dépendance directe : XlsxWriter était déjà installé comme dépendance transitive (E2 d'[ADR-0007](0007-exports.md)), mais sa déclaration directe n'a pas fait l'objet d'un accord explicite tracé ; accepter cet ADR vaut cet accord.
