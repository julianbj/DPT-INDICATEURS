# Inventaire exhaustif — `KPI_2026_en cours.xlsx`

Document généré par lecture seule stricte du classeur (openpyxl `read_only=True`
+ parsing direct du XML interne du `.xlsx`, aucune écriture / `save()` sur le
fichier source). Objectif : recenser tout ce que contient le classeur Excel
(onglets, TCD, graphiques, formules, mises en forme conditionnelle, plages
nommées) avant d'étendre le site statique.

Le classeur contient **14 onglets**, tous visibles (aucun onglet masqué),
**18 tableaux croisés dynamiques**, **12 graphiques**, **6 segments
(slicers)** rattachés à **7 caches de segment**, **3 tableaux Excel**
(ListObjects), **1 seule règle de mise en forme conditionnelle** dans tout le
classeur, **8 plages/noms définis**, et un **modèle de données Power Pivot**
embarqué (`xl/model/item.data`) utilisé par 4 des 6 caches de TCD pour des
mesures `DISTINCTCOUNT` (« Total distinct de Projets », « Total distinct de
Etudes »). Aucune macro VBA (`xl/vbaProject.bin` absent).

## Sommaire des onglets (ordre du classeur)

1. [TCD_Collab](#1-tcd_collab)
2. [TCD_CDV](#2-tcd_cdv)
3. [CDV évolution](#3-cdv-évolution)
4. [CDV8 (Socle)](#4-cdv8-socle)
5. [TCD_Activités](#5-tcd_activités)
6. [TCD_OBC sans projet hors socle](#6-tcd_obc-sans-projet-hors-socle)
7. [OBC évolution](#7-obc-évolution)
8. [TCD_OBC avec projet hors socle](#8-tcd_obc-avec-projet-hors-socle)
9. [Projets](#9-projets)
10. [Projets au mois](#10-projets-au-mois)
11. [Nb_projets_par_CDV](#11-nb_projets_par_cdv)
12. [Aucune saisie](#12-aucune-saisie)
13. [Historisation Sciforma](#13-historisation-sciforma)
14. [Remarque](#14-remarque)

Éléments transverses documentés à la fin : [plages nommées et
slicers](#éléments-transverses), [modèle de données Power Pivot](#modèle-de-données-power-pivot),
puis la section [Écarts vs site actuel](#écarts-vs-site-actuel).

---

## 13. Historisation Sciforma

*(Documentée en premier malgré sa position dans le classeur : c'est la
source de vérité alimentant, directement ou via le cache de TCD `cacheId=3`,
la quasi-totalité des autres onglets.)*

- **Rôle** : donnée brute, une ligne = un couple (mois, collaborateur ou
  prestataire, activité). 2 639 lignes (2 638 lignes de données + en-tête),
  15 colonnes (A:O). Exposée comme **tableau Excel nommé `SourceSciforma`**
  (`xl/tables/table3.xml`, plage `A1:O2639`), qui sert de source au cache de
  TCD `cacheId=3` (`worksheetSource name="SourceSciforma"`, `recordCount=2638` —
  cohérent avec la vérification de `scripts/export_data.py`).
- **Colonnes** (nom exact / rôle métier) :
  | Col | Nom | Rôle |
  |---|---|---|
  | A | MOIS | Numéro de mois (1 à 5 sur les données actuelles) |
  | B | OBJET DE COÛT | Regroupement budgétaire : soit un objet « socle » (ARCURB, MANAGE, VEITEC, TRFDIGIT, PRARCH, EPA_ARCHREF, ARCHREF, ISGOVE, OPESEC, QUAMET, ACC-CESU), soit directement un code projet (`Pxx-xxx`) pour les lignes projet — 84 valeurs distinctes au total |
  | C | OPERATION | **Correction (vérifié sur les 2638 lignes, pas un échantillon) : NON vide** — 1137/2638 lignes (43 %) renseignées, le reste vide. Contient soit un code projet (`Pxx-xxx`, dupliqué de la colonne Activité), soit une note libre de type « DeP-2026-107427: 14 UO 11 995,20€ Nicolas Donato 01/01/ au 31/03 » (allocation d'unités d'œuvre à un prestataire nommé). Non référencé par aucun TCD ni formule du classeur — inerte pour les calculs, mais pas structurellement vide. |
  | D | Pôle Ogur | Axe de regroupement RH : `A.5.0.0`, `A.5.1.0`, `A.5.2.0`, `A.5.2.1`, `A.5.2.2`, `A.5.3.0`, ou vide (7 valeurs) |
  | E | Activité CAEI | **Correction : jamais vide (0/2638)**, 12 catégories métier fixes : `ADMMGT`, `AGIESI`, `ARCURB`, `CORMAI`, `ISGOVE`, `MANAGE`, `OPESEC`, `PERMAI`, `PILMOA`, `PROINI`, `QUAMET`, `VEITEC` (chacune avec un libellé long, ex. « OPESEC -- Exploitation et administration de la sécurité »). Champ non repris par `export_data.py` (colonne ignorée dans `load_rows`) alors qu'il est systématiquement renseigné — à date, le site identifie les lignes OPESEC via `objetCout == "OPESEC"`, qui corrèle exactement avec `Activité CAEI` commençant par « OPESEC » (vérifié précédemment dans ce projet) ; ce champ serait une alternative tout aussi fiable, et plus lisible, pour la même détection. |
  | F | Nb JH interne | Jours-homme internes |
  | G | Nb JH AT | Jours-homme AT (prestataires/assistance technique) |
  | H | Secteur | **Correction : NON vide** — 2304/2638 lignes (87 %) renseignées, seulement 3 valeurs distinctes (« [A.5.1.0] DAAIS STRATEGIE D'EVOLUTION DU SI ET URBANISATION », « [A.5.2.0] DAAIS ACCOMPAGNEMENT ET CONFORMITE », « [A.5.3.0] DAAIS BUR MAITRISE DE L'ARCHITECTURE ET COMMUNAUTE DES ARCHITECTES ») — le libellé long du Pôle Ogur (colonne D), redondant avec elle. Non référencé par aucun TCD ni formule. |
  | I | Nom | Collaborateur ou prestataire (« Prestataire, xxx_at_nnnn ») — 62 valeurs |
  | J | Activité | Intitulé libre de l'activité/projet (le plus riche des champs, 308 valeurs) |
  | K | Parent | Regroupement CDV/transverse (32 valeurs : les 9 CDV numérotées, RAF Arcurb/Manage/Veitec/Trfdigit/Socle, AMA/AME, RI-1..5, PIN-1..3, VRD, TRF, AIE, Activités type RUN / diverses / post-projets / CDV à renseigner) |
  | L | PRARCH /Hors socle | **Calculé** (formule, voir ci-dessous) |
  | M | Socle CDV8 | **Calculé** (formule, voir ci-dessous) |
  | N | Projets | **Calculé** (formule, voir ci-dessous) |
  | O | Etudes | **Calculé** (formule, voir ci-dessous) |

- **Formules de calcul (appliquées identiquement sur les 2 638 lignes, L2:O2639)** :
  - `L2` : `=IF(AND(COUNTIF(B2,"P??-???")=1,LEN(B2)=7),"Hors Socle",IF(ISNUMBER(SEARCH("PRARCH",B2)),"PRARCH",""))`
    → Si l'OBJET DE COÛT (colonne B) ressemble à un code projet `Pxx-xxx` (7 caractères), classe la ligne « Hors Socle » ; si B contient « PRARCH », classe « PRARCH » ; sinon vide. C'est la classification structurante « socle vs hors socle vs PRARCH » utilisée par la Vue Socle du site.
  - `M2` : `=IF(LEFT(J2,3)="8-4","Socle","")`
    → Si l'Activité (colonne J) commence par « 8-4 » (code du socle CDV8/« Socle EDITIQUE »), marque « Socle », sinon vide. Alimente le graphique **Focus CDV 8** (Socle vs autres activités) — actuellement non repris dans le site.
  - `N2` : `=IF(COUNTIF(J2,"P??-*"),J2,"")`
    → Si l'Activité correspond au motif d'un code projet (`Pxx-` en tête), recopie l'intitulé complet ; sinon vide. C'est le marqueur « ligne = projet ».
  - `O2` : `=IF(COUNTIF(J2,"?-3*"),J2,"")`
    → Si l'Activité correspond au motif `?-3*` (un chiffre de CDV suivi de « -3 », ex. « 8-3 Étude Observabilité… »), recopie l'intitulé ; sinon vide. C'est le marqueur « ligne = étude » (nombre d'études demandé pour la Vue Projet).
  - Ces 4 colonnes sont **entièrement recalculables** à partir de B et J seules ; `scripts/export_data.py` les relit déjà telles quelles (colonnes `classification`/`socle`/`type`) sans avoir besoin de réimplémenter la logique COUNTIF — bon signal de robustesse, mais implique que si quelqu'un modifie B ou J sans que Excel recalcule (fichier ouvert en lecture seule pendant l'export), les valeurs mises en cache lues par `data_only=True` doivent rester synchronisées : le script les relit bien en `data_only=True`, donc c'est cohérent.
- **Table Excel** : `_FilterDatabase` (nom caché, `localSheetId=12`) pointe vers `'Historisation Sciforma'!$A$1:$L$1077` — plage **obsolète** (seulement 12 colonnes sur 15, et 1077 lignes sur 2639) : reliquat d'un ancien filtre AutoFiltre Excel, sans effet sur l'export (qui lit `ws.iter_rows` sur toute la plage), mais signale que le classeur a grossi depuis la dernière fois que ce filtre a été positionné.
- **Filtre actif sur le tableau `SourceSciforma`** : `autoFilter` avec `filterColumn colId="10"` (colonne **Parent**) filtrée sur seulement 3 valeurs (« PIN-1 Instances DSI », « PIN-2 Instances hors DSI… », « PIN-3 Travaux sur la COG ») — état d'affichage Excel figé dans le fichier (lignes potentiellement masquées à l'ouverture), sans incidence sur une lecture openpyxl (qui ignore l'état masqué).
- **Aucune mise en forme conditionnelle** sur cet onglet.
- **Pas de validation de données** (liste déroulante) détectée sur cet onglet ni sur aucun autre onglet du classeur.

---

## 1. TCD_Collab

- **Rôle** : TCD (tableau croisé dynamique) — classement des collaborateurs par pôle Ogur.
- **TCD** (`pivotTable1.xml`, cache `cacheId=3` → `SourceSciforma`) :
  - Lignes : **Pôle Ogur** → **Nom** → **Parent** → **Activité** (hiérarchie à 4 niveaux, `x=3,8,10,9`).
  - Colonnes : Valeurs.
  - Valeurs : Somme de Nb JH interne, Somme de Nb JH AT (`subtotal=sum`).
  - Plage : `A3:C64`.
  - **Le détail va jusqu'à l'activité individuelle** (ex. sous chaque collaborateur du pôle A.5.2.1, on voit les prestataires et, sous les prestataires, les projets eux-mêmes avec leur JH AT) — plus fin que le simple classement collaborateur du site.
- **Graphique** : aucun (drawing1.xml sans relation `chart`).
- **Slicer** : « Nom 1 » (cache `Segment_Nom1`, champ source = `Nom`) — filtre interactif Excel par collaborateur, sans équivalent direct nécessaire côté site (le site a sa propre UI de filtre).
- **Formules** : aucune (uniquement des valeurs de TCD).
- **Valeur totale de contrôle** : Total général affiché = 369,1 JH interne / 86 JH AT, très inférieur aux 943,75/319,8 de `TCD_CDV`/`TCD_Activités` — cet onglet ne montre donc, dans l'état enregistré du classeur, qu'un sous-ensemble filtré (le slicer « Nom 1 » a probablement une sélection de collaborateurs restreinte au moment du dernier enregistrement, plutôt que « Tous »). À réinitialiser dans Excel avant de s'y fier pour un contrôle de cohérence global.

## 2. TCD_CDV

- **Rôle** : TCD — total JH par CDV/regroupement transverse, tous mois confondus.
- **TCD** (`pivotTable2.xml`, cache `cacheId=3`) :
  - Lignes : **Parent** → Nom → Activité (`x=10,9,8`, un seul niveau affiché car regroupement replié).
  - Valeurs : `TOTAL des JH` = Somme(Nb JH interne + Nb JH AT) via champ calculé `Sommes des JH` (voir section transverse), Somme Nb JH interne, Somme Nb JH AT.
  - Plage `A3:D13`. Total général : 1 263,55 JH (943,75 interne + 319,8 AT) — c'est la valeur de référence pour la Vue CDV du site.
- **Graphique 1** (`chart1.xml`) : **camembert (pieChart)**, 3 séries (`TOTAL des JH`, `Somme de Nb JH interne`, `Somme de Nb JH AT`), catégories = les 9 CDV + transverses (`TCD_CDV!$A$4:$A$13`). C'est le graphique de **répartition des charges par CDV** — déjà repris dans le site (Vue CDV).
- **Slicer** : « MOIS 3 » (cache `Segment_MOIS3`, champ `MOIS`).
- Aucune mise en forme conditionnelle, aucune formule non triviale.

## 3. CDV évolution

- **Rôle** : TCD — évolution mensuelle des CDV depuis janvier.
- **TCD** (`pivotTable3.xml`, cache `cacheId=3`) :
  - Lignes : Parent → Nom → Activité (`x=10,9,8`).
  - Colonnes : **MOIS** (`x=0`) → 1,2,3,4,5 + Total général.
  - Valeurs : `Somme de Sommes des JH` (le champ calculé `Sommes des JH` = interne+AT).
  - Plage `A3:G14`.
- **Graphique 2** (`chart2.xml`) : **histogramme groupé (barChart, grouping="clustered")**, une série par mois (5 séries, une par colonne B:F = mois 1 à 5), catégories = les CDV (`'CDV évolution'!$A$5:$A$14`). C'est exactement le graphique **« évolution des CDV depuis le début de l'année »** mentionné dans CLAUDE.md comme non implémenté côté site — le TCD source et le graphique existent déjà tout faits dans Excel.
- **Slicer** : « MOIS 4 » (cache `Segment_MOIS31`).
- Aucune CF, aucune formule.

## 4. CDV8 (Socle)

- **Rôle** : TCD — focus sur la CDV 8, répartition Socle vs Hors socle, et son évolution mensuelle.
- **Filtre de page** : MOIS = « (Tous) » (cellule B1), filtre `pageField fld=0`.
- **TCD 4** (`pivotTable4.xml`, plage `A3:D7`) :
  - Lignes : Parent → **Socle CDV8** → Nom → Activité (`x=10,12,9,8`).
  - Valeurs : TOTAL des JH, Somme Nb JH interne, Somme Nb JH AT.
  - Résultat : CDV8 total 449,75 JH, dont « Socle » 119,25 JH (114,25 interne / 5 AT) et le reste (330,5 JH) hors Socle.
- **TCD 5** (`pivotTable5.xml`, plage `K3:Q7`) :
  - Lignes : **Socle CDV8** → Parent (`x=12,10`).
  - Colonnes : MOIS (1 à 5).
  - Valeurs : Somme de Sommes des JH.
  - C'est l'évolution mensuelle Socle vs reste de la CDV8.
- **Graphique 3** (`chart3.xml`, titre **« Répartition CDV 8 »**) : camembert, 3 séries (Total/interne/AT), catégories = `A4:A7` (Socle vs vide/reste).
- **Graphique 4** (`chart4.xml`, sans titre) : histogramme groupé, séries = mois 1 à 5 (`L:P`), catégories = `K5:K7` (vide=hors socle / Socle).
- → Ces deux graphiques sont exactement le **« Focus CDV 8, montrant la répartition entre le temps passé sur les socles et le temps passé sur les autres activités »** décrit dans CLAUDE.md comme non repris côté site : le TCD et les 2 graphiques (répartition + évolution mensuelle) existent déjà tout faits dans Excel.
- **Slicer** : « MOIS » (cache `Segment_MOIS`).
- Aucune CF, aucune formule non triviale (uniquement des agrégats de TCD).

## 5. TCD_Activités

- **Rôle** : TCD détaillé de toutes les activités (CDV + transverses + RUN/rituels/etc.), avec un mini-tableau de synthèse par grande famille d'activité utilisant des formules `GETPIVOTDATA`.
- **TCD** (`pivotTable6.xml`, plage `A3:D40`) :
  - Lignes : Parent → Nom → Activité (`x=10,9,8`), incluant en plus des 9 CDV toutes les activités transverses (Activités type RUN, AIE, AMA, AME, PIN-1/2/3, RI-1..5, TRF, VRD, RI-4 Gouvernance ARCH, Activités diverses/Post Projets…).
  - Valeurs : TOTAL des JH, Somme Nb JH interne, Somme Nb JH AT.
  - Total général : **2 671,35 JH** (2 150,3 interne + 521,05 AT) — c'est le total réel « toutes activités confondues » du département, supérieur aux 1 263,55 JH des seules CDV (le différentiel = les activités transverses/RUN/rituels).
- **Tableau Excel `Tableau2`** (`table1.xml`, plage `G38:H52`, colonnes « Activité » / « Consommé ») — mini-synthèse manuelle avec des formules `GETPIVOTDATA` pointant vers le TCD ci-dessus :
  - `H39` : `=SUM(B4:B12)` → total des 9 CDV = 1 263,55.
  - `H40` : `=GETPIVOTDATA("TOTAL des JH",$A$3,"Parent","PIN-3 Travaux sur la COG ")+GETPIVOTDATA(...,"PIN-1 Instances DSI ")+GETPIVOTDATA(...,"PIN-2 Instances hors DSI...")` → regroupe les 3 codes PIN en un seul total « PIN » = 61,55 JH.
  - `H41` à `H51` : une série de `GETPIVOTDATA("TOTAL des JH",$A$3,"Parent","<nom du Parent>")` un par un pour reconstituer, ligne par ligne, la répartition **« Activité de management / RH / gouvernance / rituels internes / activités diverses / montée en compétences… »** (CDV, PIN, Act Post projets, TRF, VRD, Activité MASSENA, Activité MEGA, AIE, Act RUN, Act diverses, Rituels internes opérationnels, Activité de MANAGEMENT, Rituels internes RH, Gouvernance du département).
  - `H52` : `=GETPIVOTDATA(...,"RI-4 Gouvernance du Département ARCH")+GETPIVOTDATA(...,"RI-5 Gouvernance Sécurité")` → regroupe gouvernance département + sécurité.
  - **C'est un indicateur de répartition macro du temps du département (CDV vs PIN vs rituels vs montée en compétences vs activités diverses) qui n'existe nulle part dans le site actuel.**
- **Graphique 5** (`chart5.xml`, titre **« Répartition des activités du département »**) : camembert, une seule série (« Consommé »), catégories = plage discontinue `(G39:G40,G42:G45,G48:G52)` / valeurs `(H39:H40,H42:H45,H48:H52)` — c'est-à-dire le camembert de synthèse macro décrit ci-dessus (CDV / PIN / Act Post projets / TRF / VRD / Activité MASSENA / Activité MEGA / AIE / Act RUN / Act diverses / Rituels / Management / RH / Gouvernance). **Absent du site.**
- **Slicer** : « MOIS 2 » (cache `Segment_MOIS2`).
- Aucune CF.

## 6. TCD_OBC sans projet hors socle

- **Rôle** : TCD de consommé par OBC (objet de coût) « socle » + tableau manuel de budget validé + tableau de prévision au rythme. C'est la source du budget annuel utilisée par la Vue Socle du site (déjà documentée dans CLAUDE.md).
- **Filtre de page** : MOIS = « (Tous) » (`pageField fld=0`).
- **TCD** (`pivotTable7.xml`, plage `A3:D14`) : Lignes = OBJET DE COÛT → Parent → Nom → Activité (`x=1,10,9,8`) ; Valeurs = TOTAL des JH / interne / AT. 9 objets de coût socle + Total général (2 038,7 JH).
- **Tableau « Validé GE RUN »** (G3:J13, saisi à la main) : Objet de coût / `TOTAL des JH` (`=SUM(I:J)`) / `JH INT` / `JH EXT` — c'est le budget annuel (déjà documenté dans CLAUDE.md et lu par `scripts/export_data.py::load_budget`).
- **Tableau « Prévision au nombre de mois du Validé »** (L3:O12) :
  - `M1` = 5 (nombre de mois écoulés, saisi à la main).
  - `N4` : `=I4/12*M1` (idem pour toutes les lignes N5:N11, O5:O11) → **prévision au rythme = budget interne annuel ÷ 12 × nombre de mois écoulés**, colonne par colonne (interne et externe séparément). C'est exactement la logique « prévision au rythme » déjà reprise dans `site/js/app.js` (Vue Socle / Vue OBC) — confirmé cohérent avec le site actuel.
  - `M4` : `=SUM(N4:O4)` (total prévision = interne + externe prévus).
  - `N12`/`O12` : `=SUM(N4:N11)` / `=SUM(O4:O11)` (totaux de colonne).
- **Notes manuelles** (cellules G15/G16, texte libre) : *« ISGOVE demande de passer de 140jh interne à 300jh »*, *« OPESEC création de l'obc avec 30jh interne et 10 jh externe »* — annotations de contexte budgétaire (déjà reprises comme `payload.budget.notes` dans `export_data.py`, confirmé cohérent).
- Aucune CF sur cet onglet.

## 7. OBC évolution

- **Rôle** : TCD + graphique d'évolution mensuelle du consommé par OBC.
- **TCD** (`pivotTable8.xml`, plage `A1:L8`) : Lignes = MOIS (1 à 5), Colonnes = OBJET DE COÛT (les 10 OBC socle : ARCHREF, ARCURB, EPA_ARCHREF, ISGOVE, MANAGE, PRARCH, VEITEC, TRFDIGIT, OPESEC, QUAMET), Valeurs = Somme de Sommes des JH.
- **Graphiques 6 et 7** (`chart6.xml`, `chart7.xml`) : **deux graphiques en courbes (lineChart) identiques** (10 séries, une par OBC, sur 5 mois) — sans titre. C'est l'**« État du consommé par OBC »** évoqué dans CLAUDE.md comme nouvelle vue à créer : le TCD et le graphique (en doublon) existent déjà tout prêts dans Excel. Le site a depuis développé sa propre Vue OBC (`renderObcView` dans `app.js`), mais sous forme de tableau + barres (via `renderSocleChart` réutilisé), **pas** sous forme de courbe d'évolution mensuelle multi-OBC comme dans Excel — écart de forme à vérifier avec l'utilisateur (le site cumule/compare au budget, l'Excel trace l'évolution mois par mois).
- Pas de slicer sur cet onglet (aucun rId de type slicer dans `sheet7.xml.rels`, uniquement le drawing des 2 graphiques + le TCD).
- Aucune CF.

## 8. TCD_OBC avec projet hors socle

- **Rôle** : TCD — vue consolidée intégrant en plus la ligne « Hors Socle » (tous les projets non-socle agrégés) et PRARCH, en plus des mêmes OBC socle que l'onglet 6.
- **TCD** (`pivotTable9.xml`, plage `A3:D16`) :
  - Filtre de page MOIS = (Tous).
  - Lignes : **PRARCH /Hors socle** → OBJET DE COÛT → Nom (`x=11,1,9`).
  - Valeurs : Somme de Sommes des JH, Somme Nb JH interne, Somme Nb JH AT.
  - Total général : 2 672,95 JH (2 151,9 interne + 521,05 AT) — inclut donc « Hors Socle » (634,25 JH, tous projets confondus) en plus des OBC socle et de PRARCH (504,2 JH).
- Aucun graphique propre à cet onglet, aucun slicer, aucune CF.
- **Remarque** : ce TCD est la vue la plus complète en JH « objet de coût + Hors Socle regroupé », proche de ce que la Vue Socle du site calcule déjà (regroupement « Hors Socle » vs objets budgétés) — à confirmer que les totaux correspondent (2 672,95 JH vs le total global 2 671,35 JH de TCD_Activités : légère différence de ~1,6 JH probablement due à un filtre MOIS ou à un cache de TCD non totalement rafraîchi entre onglets, à surveiller si le site recoupe ces deux totaux).

## 9. Projets

- **Rôle** : tableau de bord de synthèse « Vue Projet » — 6 TCD juxtaposés + 4 graphiques. C'est l'onglet qui correspond le plus directement à la « Vue Projet (nouvelle) » décrite dans CLAUDE.md.
- **TCD 11** (`pivotTable11.xml`, cache OLAP `cacheId=0`, plage `A2:B5`) : Lignes = PRARCH/Hors socle → Projets (`x=0,1`), Valeur = **Total distinct de Projets** (mesure `DISTINCTCOUNT` du modèle de données, `subtotal="count"`). Résultat : Hors Socle = 71 projets distincts, PRARCH = 94, Total = 164. → alimente le graphique 9.
- **TCD 15** (`pivotTable15.xml`, plage `D2:E5`) : Lignes = PRARCH/Hors socle → Parent (`x=11,13`), Valeur = Somme de Sommes des JH. Hors Socle = 505,85 JH, PRARCH = 300,5 JH, Total = 806,35 JH. → alimente le graphique 10.
- **TCD 10** (`pivotTable10.xml`, cache OLAP `cacheId=1`, plage `G2:H18`) : Lignes = **MOIS** → Projets → PRARCH/Hors socle (`x=2,1,0`), Valeur = Total distinct de Projets **par mois**. Résultat : de 43 à 52 projets PRARCH suivis par mois + 40 à 48 Hors Socle, total 140 projets sur la période. → alimente le graphique 8 (« Nb de projets suivi au mois »).
- **TCD 12** (`pivotTable12.xml`, plage `J2:K18`) : Lignes = MOIS → PRARCH/Hors socle → Parent (`x=0,11,13`), Valeur = Somme de Sommes des JH par mois. Total 802,25 JH. → alimente le graphique 11 (« Consommé projets au mois »).
- **TCD 13** (`pivotTable13.xml`, plage `M2:N11`) : Lignes = **Projets** → Parent (`x=1,9`), Valeur = Somme de Sommes des JH — liste les projets **« Terminé_xxx »** (suivi résiduel post-clôture, ex. « Terminé_MDM », « Terminé_P21-138 Déploiement Parapheur électronique »…) avec leur JH — indicateur de temps encore consommé sur des projets officiellement clos, absent du site.
- **TCD 14** (`pivotTable14.xml`, cache OLAP `cacheId=2`, plage `P2:Q25`) : Lignes = **Etudes** (`x=0`), Valeur = **Total distinct de Etudes** (`DISTINCTCOUNT`). 22 études distinctes recensées, avec leur intitulé complet (ex. « 8-3 Étude Observabilité / supervision fonctionnelle », « 9-3 Etude Data gouv »…) → c'est directement le **« nombre d'études »** demandé dans la Vue Projet de CLAUDE.md, avec le détail des libellés en plus du simple compte.
- **Graphique 8** (`chart8.xml`, titre **« Nb de projets suivi au mois »**) : histogramme, série unique, catégories = mois (`Projets!$G$3:$G$18` inclut les ruptures PRARCH/Hors Socle/Total du TCD10).
- **Graphique 9** (`chart9.xml`, titre **« Répartition nb de projets »**) : camembert, catégories Hors Socle / PRARCH (`Projets!$A$3:$A$5`).
- **Graphique 10** (`chart10.xml`, titre **« Répartition consommé projets »**) : camembert, catégories Hors Socle / PRARCH (`Projets!$D$3:$D$5`).
- **Graphique 11** (`chart11.xml`, titre **« Consommé projets au mois »**) : histogramme, série unique, catégories = mois (`Projets!$J$3:$J$18`).
- Aucune CF, aucun slicer propre (les slicers MOIS/Pôle Ogur d'autres onglets ne sont pas rattachés ici).
- **Ces 4 graphiques + 6 TCD sont exactement les indicateurs « répartition du nombre de projets », « répartition du consommé par projet », « nombre de projets suivis par mois », « consommé projets par mois » et « nombre d'études » listés dans la Vue Projet de CLAUDE.md comme restant à implémenter — le calcul Excel exact (y compris la mesure DISTINCTCOUNT du modèle de données pour le nombre de projets/études) est entièrement disponible ici.**

## 10. Projets au mois

- **Rôle** : détail mensuel JH par projet (tous projets un par un), avec repérage des projets « OPESEC »/« Terminé » à part, et **mise en forme conditionnelle** de repérage des mois à zéro.
- **TCD 17** (`pivotTable17.xml`, plage `A3:G148`, le plus grand TCD du classeur) : Lignes = **Projets** → Parent (`x=11,13`), Colonnes = MOIS (1 à 5), Valeur = Somme de Sommes des JH. 144 lignes de détail (une par projet, regroupées par PRARCH/Hors Socle/Terminé).
- **TCD 16** (`pivotTable16.xml`, plage `J6:K15`) : Lignes = Projets → Parent (`x=1,9`) — sous-tableau listant spécifiquement les activités **OPESEC** et **Terminé_xxx** avec leur JH total (ex. OPESEC = 8,95 JH, Terminé_MDM = 1,2 JH…).
- **Mise en forme conditionnelle** (**la seule de tout le classeur**) : plage `B5:G148`, règle `cellIs / operator="equal" / formula=0`, remplissage rouge (`FFFF5050`) sur fond blanc — **surligne en rouge tout mois à 0 JH pour un projet donné**, ligne par ligne. C'est un signal visuel direct de **« projet suivi mais sans saisie ce mois-là »**, complémentaire de l'onglet « Aucune saisie » (qui repère l'absence totale de saisie sur toute la période) — nuance à reprendre dans la future Vue Projet : l'alerte Excel est « zéro JH un mois donné », alors que CLAUDE.md décrit un seuil de « 3 mois sans saisie depuis la dernière activité connue » — deux logiques différentes et complémentaires.
- Aucun slicer, pas de graphique propre à cet onglet.

## 11. Nb_projets_par_CDV

- **Rôle** : TCD — nombre de projets distincts par CDV, filtrable par **Pôle Ogur** (slicer).
- **TCD** (`pivotTable18.xml`, cache OLAP `cacheId=4`, plage `A1:B12`) : Lignes = **Pôle Ogur** → Parent → Projets (`x=3,1,0`), Valeur = Total distinct de Projets (`subtotal="count"`, `DISTINCTCOUNT`). Résultat par CDV : CDV1=15, CDV2=9, CDV3=14, CDV4=17, CDV5=7, CDV6=7, CDV7=4, CDV8=27, CDV9=1, total=101 projets distincts (note : ce total diffère du 164 de l'onglet « Projets » — cet onglet ne compte que les projets **rattachés à une CDV numérotée**, en excluant PRARCH/Hors-CDV/RUN).
- **Graphique 12** (`chart12.xml`, titre **« Nb de projets par cdv »**) : **anneau (doughnutChart)**, catégories = les 9 CDV (`Nb_projets_par_CDV!$A$2:$A$12`).
- **Slicer** : « Pôle Ogur » (cache `Segment_Pôle_Ogur`, source `[SourceSciforma].[Pôle Ogur]` — champ du modèle de données Power Pivot, pas du tableau `SourceSciforma` classique). **C'est le seul endroit du classeur où le Pôle Ogur est utilisé comme filtre sur une vue « Projets »** — confirme explicitement, comme demandé par CLAUDE.md, que le Pôle Ogur doit pouvoir filtrer la future Vue Projet du site (actuellement le pôle Ogur ne filtre que la Vue Département/Collaborateur côté site).
- Aucune CF.

## 12. Aucune saisie

- **Rôle** : liste statique des lignes projet **sans aucune saisie de JH sur toute la période** — 42 projets listés (colonne « Colonne2 »), avec une colonne « Colonne1 » à 0 (probablement un reliquat de calcul/filtre, toutes les valeurs valant 0).
- **Tableau Excel `Tableau5`** (`table2.xml`, plage `A1:B43`, colonnes « Colonne1 » / « Colonne2 »).
- Contenu : 42 codes projet (`Pxx-xxx ...`) et 2 libellés hors-code (« 4-3 Étude Programme Recouvrement Maille DI », « 8-4 Socle EDITIQUE »).
- **Pas de formule** (valeurs et libellés en dur, probablement collés depuis un filtre manuel d'un TCD sur `Somme des JH = 0`) — contrairement à ce qu'on pourrait attendre, ce n'est **pas** une plage calculée dynamiquement dans Excel : elle doit être régénérée manuellement par l'utilisateur à chaque rafraîchissement. C'est exactement l'indicateur **« lignes sans aucune saisie »** de la Vue Projet CLAUDE.md, mais côté site il devra être **recalculé automatiquement** (comme c'est déjà prévu) plutôt que recopié depuis cette liste figée.
- Aucune CF, aucun graphique, aucun slicer.

## 14. Remarque

- **Rôle** : note libre expliquant les bascules manuelles de code.
- Contenu : `A1`= « Remarque », `B2` = « bascule manuelle de fpi, cga, ndo de A500 vers A521 », `B3` = « bascule manuelle de gcl de A510 vers A530 ».
- Confirme mot pour mot les bascules déjà documentées dans `CLAUDE.md` et implémentées dans `scripts/export_data.py` (`BASCULES_POLE_OGUR`) — **aucun écart** sur ce point, cette note est déjà entièrement couverte.

---

## Éléments transverses

### Plages nommées (`wb.defined_names` / `workbook.xml`)

| Nom | Portée | Valeur |
|---|---|---|
| `_xlnm._FilterDatabase` | Historisation Sciforma (local) | `'Historisation Sciforma'!$A$1:$L$1077` (obsolète, voir plus haut) |
| `_xlcn.WorksheetConnection_TESTKPI.xlsxSourceSciforma` | Classeur | `SourceSciforma[]` — alias interne pour la connexion Power Query/Modèle de données vers le tableau `SourceSciforma` |
| `Segment_MOIS`, `Segment_MOIS1`, `Segment_MOIS2`, `Segment_MOIS3`, `Segment_MOIS31` | Classeur | `#N/A` (valeur non résolue par openpyxl en lecture seule — ce sont les caches de segments MOIS, voir tableau slicers) |
| `Segment_Nom1` | Classeur | `#N/A` — cache de segment sur le champ Nom |
| `Segment_Pôle_Ogur` | Classeur | `#N/A` — cache de segment sur le champ Pôle Ogur (modèle de données) |

### Segments (slicers) et leurs caches

| Slicer | Onglet hôte | Cache | Champ source |
|---|---|---|---|
| slicer1 « Nom 1 » | TCD_Collab | Segment_Nom1 | `Nom` (table SourceSciforma) |
| slicer2 « MOIS 3 » | TCD_CDV | Segment_MOIS3 | `MOIS` |
| slicer3 « MOIS 4 » | CDV évolution | Segment_MOIS31 | `MOIS` |
| slicer4 « MOIS » | CDV8 (Socle) | Segment_MOIS | `MOIS` |
| slicer5 « MOIS 2 » | TCD_Activités | Segment_MOIS2 | `MOIS` |
| slicer6 « Pôle Ogur » | Nb_projets_par_CDV | Segment_Pôle_Ogur | `[SourceSciforma].[Pôle Ogur]` (modèle de données) |
| *(orphelin)* | — | Segment_MOIS1 (`slicerCache3.xml`) | `MOIS` — cache présent mais sans objet `slicer*.xml` associé (reliquat d'un segment supprimé) |

Aucun segment n'est présent sur les onglets Projets, Projets au mois, TCD_OBC*, OBC évolution, Aucune saisie, Historisation Sciforma, Remarque.

### Tableaux Excel (ListObjects)

| Nom | Onglet | Plage | Rôle |
|---|---|---|---|
| `SourceSciforma` | Historisation Sciforma | A1:O2639 | Table source unique de toutes les données brutes |
| `Tableau2` | TCD_Activités | G38:H52 | Mini-synthèse manuelle « Activité / Consommé » avec formules GETPIVOTDATA |
| `Tableau5` | Aucune saisie | A1:B43 | Liste figée des projets sans aucune saisie |

### Modèle de données Power Pivot

Le classeur contient un modèle de données embarqué (`xl/model/item.data`, connexion
`ThisWorkbookDataModel` dans `xl/connections.xml`), utilisé par 4 des 6 caches de
TCD (`cacheId` 0, 1, 2, 4) pour fournir des mesures `DISTINCTCOUNT` :
« Total distinct de Projets » et « Total distinct de Etudes ». Ces mesures ne
peuvent pas être répliquées par une simple somme sur les lignes détaillées :
c'est un **compte de projets/études distincts**, à recalculer côté script
d'export avec un `set()` sur le code projet (ce que `scripts/export_data.py`
fait déjà implicitement via `distinctProjectCount`/`projectLines`, mais sans
distinguer PRARCH vs Hors Socle vs mois comme le fait le modèle de données
Excel).

Le cache `cacheId=3` (le seul basé directement sur la feuille, pas sur le
modèle de données) contient un **champ calculé** :
`cacheField name="Sommes des JH" formula="'Nb JH interne'+'Nb JH AT'"`
— c'est le total JH (interne + AT) utilisé comme valeur dans la plupart des
TCD « Somme de Sommes des JH ».

### Mise en forme conditionnelle (exhaustif, tout le classeur)

Une seule règle dans tout le classeur : `Projets au mois!B5:G148`,
`cellIs`/`equal`/`0` → remplissage rouge `FFFF5050`. Voir détail à la section
« Projets au mois » ci-dessus.

### Validation de données (listes déroulantes)

Aucune (`ws.data_validations` vide sur les 14 onglets, confirmé aussi par
recherche directe de la balise `<dataValidations>` dans le XML brut de chaque
feuille).

### Macros

Aucune (pas de `xl/vbaProject.bin` dans l'archive).

---

## Écarts vs site actuel

Constats croisés avec `scripts/export_data.py` et `site/js/app.js` (lus en
lecture seule pour ce diagnostic, non modifiés).

1. **Onglet TCD_Activités, `Tableau2` + graphique 5 (« Répartition des activités
   du département »)** : synthèse macro CDV / PIN / Rituels internes /
   Management / RH / Gouvernance / Activités diverses / Montée en compétences
   / Act Post projets / MASSENA / MEGA / AIE / TRF / VRD, avec les formules
   `GETPIVOTDATA` exactes (cellules H39 à H52). **Aucun équivalent dans le
   site** : `export_data.py` ne calcule aucun regroupement de ce niveau
   (CDV vs PIN vs rituels vs montée en compétences), et `app.js` n'a pas de
   vue « répartition macro des activités ».

2. **Onglet CDV8 (Socle), graphiques 3 et 4 (« Focus CDV 8 » : camembert
   Socle/Hors-socle + évolution mensuelle)** : explicitement listés comme
   « restant à implémenter » dans CLAUDE.md — confirmé absent de
   `site/js/app.js` (aucune fonction `renderCdv8FocusChart` avec évolution
   mensuelle du Socle CDV8 spécifiquement ; le site a bien
   `renderCdv8FocusChart` mais **statique sur toute la période**, sans la
   déclinaison mois par mois que propose le graphique 4 Excel).

3. **Onglet CDV évolution, graphique 2 (histogramme, une CDV par groupe de
   barres, une série par mois)** : le site a une fonction
   `renderCdvEvolutionChart`, mais son rendu exact (histogramme groupé par
   CDV avec une série par mois, comme en Excel) reste à vérifier/aligner —
   à comparer visuellement avec `chart2.xml` pour confirmer la parité.

4. **Onglet « Projets » (6 TCD + 4 graphiques) et onglet « Projets au mois »
   (détail mensuel + CF rouge sur les mois à 0 JH)** : c'est la **Vue Projet**
   complète de CLAUDE.md. `scripts/export_data.py` calcule déjà
   `payload.projectLines` (code projet, JH interne/AT par mois, flag OPESEC,
   flag étude, dernière saisie connue), **mais `site/js/app.js` et
   `site/index.html` n'ont aucune vue, onglet de navigation, tableau ou
   graphique qui consomme `projectLines`** — les données sont prêtes côté
   export, la vue front-end reste entièrement à construire :
   - répartition nb de projets Hors Socle/PRARCH (graphique 9, camembert) ;
   - répartition consommé Hors Socle/PRARCH (graphique 10, camembert) ;
   - nb de projets suivis par mois (graphique 8, histogramme) ;
   - consommé projets par mois (graphique 11, histogramme) ;
   - nombre d'études avec libellés (TCD 14, 22 études distinctes) ;
   - suivi des projets « Terminé_xxx » encore actifs en JH (TCD 13, absent
     de toute mention dans CLAUDE.md ou dans le site — écart supplémentaire
     non anticipé) ;
   - alerte « mois à 0 JH » (CF rouge de `Projets au mois`), différente et
     complémentaire du seuil « 3 mois sans saisie » déjà prévu dans
     CLAUDE.md.

5. **Onglet Nb_projets_par_CDV (TCD + graphique 12 « Nb de projets par cdv »,
   anneau) filtrable par Pôle Ogur** : aucun équivalent côté site. Confirme
   par ailleurs concrètement, comme demandé dans CLAUDE.md, que le Pôle Ogur
   doit pouvoir filtrer une vue « Projets » — c'est actuellement le cas dans
   Excel (slicer dédié) mais pas prévu dans `export_data.py`
   (`projectLines` n'exporte pas le champ `poleOgur` par ligne... en réalité
   si : `poleOgur` est bien un champ de `projectLines`, donc la donnée est
   disponible, seul le filtre UI manque côté `app.js`).

6. **Onglet OBC évolution, graphiques 6/7 (courbes d'évolution mensuelle par
   OBC, 10 séries)** : le site a une Vue « État du consommé par OBC »
   (`renderObcView`), mais sous forme de tableau + histogramme
   consommé-vs-budget (réutilisation de `renderSocleChart`), **pas** sous
   forme de courbe d'évolution mensuelle multi-OBC comme dans Excel — écart
   de forme (le besoin métier exact — comparaison au budget vs évolution
   dans le temps — est à confirmer avec l'utilisateur, les deux ne sont pas
   incompatibles).

7. **Colonnes C (OPERATION), E (Activité CAEI), H (Secteur) de Historisation
   Sciforma** : contrairement à un premier constat erroné (corrigé ci-dessus,
   section Historisation Sciforma), ces colonnes ne sont **pas** vides — E est
   renseignée sur 100 % des lignes, H sur 87 %, C sur 43 %. Aucune n'est
   référencée par un TCD ou une formule du classeur, et `export_data.py` les
   ignore actuellement (cohérent avec leur non-usage dans Excel). Seule
   **Activité CAEI (E)** mérite d'être reconsidérée : ses 12 catégories
   (dont OPESEC) recoupent exactement la logique déjà utilisée côté site pour
   détecter les lignes OPESEC via `objetCout`, et pourrait servir de source
   plus directe/lisible pour cette détection ou pour une future ventilation
   par nature d'activité.

8. **TCD 13 (onglet Projets, plage `M2:N11`) : projets « Terminé_xxx » encore
   actifs** — indicateur non mentionné dans CLAUDE.md et absent du site :
   du temps est encore déclaré sur des projets marqués comme terminés
   (ex. « Terminé_P21-154 Rénovation Adelaide… » = 4,95 JH). Pourrait
   justifier une alerte dédiée dans la future Vue Projet, distincte de
   « sans saisie depuis 3 mois ».

9. **`_FilterDatabase` obsolète et filtre `Parent` figé sur la table
   `SourceSciforma`** (voir onglet 13) : sans impact sur l'export actuel
   (openpyxl lit les valeurs, pas l'état d'affichage), mais à surveiller si
   un jour quelqu'un utilise un outil qui respecte l'état masqué/filtré du
   classeur au lieu de lire toutes les lignes.

10. **Modèle de données Power Pivot (mesures DISTINCTCOUNT)** : les TCD de
    l'onglet Projets/Nb_projets_par_CDV utilisent des mesures de comptage
    distinct calculées par le modèle de données Excel, pas par de simples
    formules de feuille. `export_data.py` doit continuer à recalculer ces
    comptes distincts en Python (ce qu'il fait déjà pour `projectLines` via
    des regroupements par code projet) plutôt que d'espérer les relire
    telles quelles depuis le classeur (openpyxl ne restitue pas les valeurs
    calculées par le modèle de données/Power Pivot).
