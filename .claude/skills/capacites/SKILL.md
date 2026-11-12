---
name: capacites
description: Structure la documentation d'un projet en capacités - propose le découpage, crée les notes de capacité, y rattache specs, écrans et services, fusionne les écrans décrits plusieurs fois. Utiliser quand les specs deviennent nombreuses, après `mise run docs:migrate`, ou quand l'utilisateur veut une vue par capacités, réorganiser ou regrouper les fonctionnalités.
---
# Structurer en capacités

Conventions : `docs/specs/README.md`. Gabarit : `docs/capacites/_gabarit.md`. Une capacité est ce que le système sait faire durablement pour ses utilisateurs ; elle survit aux fonctionnalités qui la font évoluer.

Le découpage est une décision de l'utilisateur : tu proposes, il tranche, puis tu appliques. N'écris rien avant son accord.

## 1. Proposer

1. Lis `docs/synthese.md` ou `mise run docs:index`, puis les specs et les fiches d'écran.
2. Propose un découpage :
   - une capacité se nomme par ce que l'utilisateur obtient (« Relances », « Lecture audio »), jamais par un composant technique (« Base de données », « API ») ni par un écran ;
   - vise entre trois et douze capacités ; au-delà, regroupe-les par `domaine`. Deux niveaux, pas plus ;
   - chaque spec et chaque écran va dans une seule capacité : celle qu'il modifie le plus. Ce qui est transverse (configuration, authentification) forme sa propre capacité plutôt que d'être réparti.
3. Présente un tableau : capacité, but en une phrase, specs, écrans. Liste à part ce que tu n'arrives pas à classer, sans le forcer.
4. Signale les écrans décrits plusieurs fois (deux fiches pour un même écran, ou une fiche qui dit être « un mode de » une autre) : fusionner ou garder séparés est aussi sa décision.

## 2. Appliquer, après accord

1. Crée une note par capacité : `docs/capacites/<nom-en-kebab-case>.md`, avec son but et son périmètre. Ne remplis « Règles durables » que de règles réellement écrites dans les specs.
2. Rattache chaque spec et chaque écran : `mise run docs:rattacher <nom> SPEC-0001 SPEC-0004 ECR-003 …`, une commande par capacité. Elle écrit le champ `capacite` du frontmatter, y compris dans les specs validées, que tu ne peux pas modifier toi-même ; l'utilisateur la confirme. Dès qu'une note existe, `mise run specs` exige le rattachement partout : fais-le en une fois.
3. **Fusion d'écrans**, si elle est décidée : garde la fiche la plus ancienne, reportes-y les données, contrôles et règles de l'autre en poursuivant la numérotation, complète son Historique, passe l'autre à `statut: retiré` avec un renvoi, et mets à jour les références dans la documentation et dans les tests (`ECR-004 CS-1` devient `ECR-003 CS-n`).
4. **Services**, si l'utilisateur veut des identifiants globaux : déclare-les `**SRV-NNN**` dans le tableau Services de leur capacité et remplace les références `SPEC-NNNN SRV-n` dans les fiches d'écran. Retirer la déclaration d'une spec figée demande que l'utilisateur la repasse en `brouillon` : propose-le, ne l'exige pas.
5. `mise run specs`, puis `mise run docs:sync` si la synthèse existe.

## Ne jamais

- Déplacer les specs dans des dossiers par capacité : le rattachement est une étiquette.
- Modifier une spec validée ou implémentée : elle est figée. Seules les commandes `docs:rattacher` et `docs:links`, confirmées par l'utilisateur, y écrivent.
- Renuméroter un écran, un contrôle ou une règle existant, hors fusion décidée.
