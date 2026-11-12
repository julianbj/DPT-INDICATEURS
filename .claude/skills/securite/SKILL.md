---
name: securite
description: Sécurité dès la conception et revue de sécurité - modèle de menaces (STRIDE), exigences de sécurité d'une spécification, grille de revue d'un diff. Utiliser quand un changement touche l'authentification, les droits, les sessions, des données personnelles ou sensibles, des secrets, un téléversement de fichier, une entrée venant de l'extérieur, un nouveau point d'entrée ou une nouvelle dépendance, ou quand l'utilisateur demande une analyse de risques, un audit ou une revue de sécurité.
---
# Sécurité

Si un référentiel d'exigences est importé (`docs/enf/`), il fait foi : lis d'abord les exigences applicables des domaines de sécurité (skill `enf`). Ce skill les complète, il ne les remplace pas et ne les contredit pas.

Ce skill sert à défendre ce projet. Il ne produit ni code d'attaque, ni test contre un système que le projet ne possède pas.

## 1. Modèle de menaces

À faire pour une fonctionnalité qui ouvre un point d'entrée, traverse une limite de confiance ou manipule des données sensibles. Il s'appuie sur les vues d'architecture (`docs/architecture/`, skill `modelisation`) quand elles existent.

1. **Périmètre.** Les biens à protéger (données, fonctions, disponibilité), les acteurs (y compris un utilisateur légitime malveillant), les points d'entrée, les limites de confiance.
2. **Menaces.** Pour chaque flux qui traverse une limite de confiance, passe les six catégories STRIDE et ne garde que les menaces concrètes :

   | Catégorie | Question |
   |---|---|
   | Usurpation | Peut-on se faire passer pour un autre utilisateur ou un autre service ? |
   | Altération | Peut-on modifier une donnée en transit ou au repos sans être détecté ? |
   | Répudiation | Une action sensible peut-elle être niée, faute de trace ? |
   | Divulgation | Une donnée peut-elle atteindre quelqu'un qui n'y a pas droit (réponse, journal, message d'erreur) ? |
   | Déni de service | Une requête peu coûteuse peut-elle épuiser une ressource ? |
   | Élévation de privilège | Peut-on obtenir un droit non accordé, ou agir sur l'objet d'un autre ? |

3. **Traitement.** Pour chaque menace retenue : scénario en une phrase, gravité (impact × vraisemblance : faible, moyenne, élevée), mesure, et vérification (test, lint, ci, revue). Une menace acceptée sans mesure est une décision de l'utilisateur, jamais la tienne.

Enregistre le résultat dans `docs/securite/menaces.md`, une section par fonctionnalité ou par flux :

```markdown
## SPEC-NNNN — Titre (AAAA-MM-JJ)

Biens : … Limites de confiance : …

| Id | Flux ou composant | Catégorie | Scénario | Gravité | Mesure | Vérifiée par |
|---|---|---|---|---|---|---|
| M-1 | … | Élévation de privilège | … | élevée | … | test : `chemin` |

Risques acceptés : aucun | M-n, accepté par … le …, raison.
```

## 2. Dans une spécification

Chaque mesure retenue devient un critère d'acceptation testable, pas une intention : « **CA-7** : un utilisateur qui demande la commande d'un autre reçoit la même réponse que pour une commande inexistante ». La section Impacts de la spec cite les menaces traitées (`M-n`).

## 3. Grille de revue de sécurité

Applique-la au diff et à ce qu'il rend atteignable. Un constat cite le fichier, la ligne et un scénario d'exploitation plausible ; sans scénario, ce n'est pas un constat.

1. **Contrôle d'accès** : chaque point d'entrée vérifie l'identité *et* le droit sur l'objet demandé, côté serveur ; refus par défaut ; pas d'identifiant d'objet accepté sans contrôle d'appartenance.
2. **Entrées** : toute donnée venant de l'extérieur (requête, fichier, en-tête, variable d'environnement, réponse d'un service tiers) est validée à la frontière : type, taille, format, liste de valeurs permises. Un contrôle fait sur l'écran est toujours refait par le service.
3. **Injections** : requêtes paramétrées ; aucune commande, requête, chemin de fichier ou gabarit construit par concaténation d'une entrée ; sorties encodées selon leur contexte d'affichage.
4. **Authentification et sessions** : mécanismes du framework ou d'une bibliothèque décidée par ADR, jamais faits maison ; jetons à durée limitée, révocables ; limitation des tentatives.
5. **Secrets et cryptographie** : aucun secret dans le code, les tests, les journaux ou les messages d'erreur ; algorithmes et bibliothèques standard, jamais d'algorithme écrit pour l'occasion ; aléa cryptographique pour tout jeton.
6. **Données personnelles et sensibles** : collecte limitée au besoin de la spec ; absentes des journaux et des URL ; durée de conservation et suppression prévues ; chiffrées en transit, et au repos si le modèle de menaces le demande.
7. **Erreurs et journaux** : les messages d'erreur ne révèlent ni structure interne ni existence d'un objet ; les actions sensibles (connexion, changement de droit, accès refusé) sont journalisées avec qui, quoi, quand ; les journaux ne peuvent pas être falsifiés par une entrée.
8. **Dépendances** : nouvelle dépendance justifiée, maintenue, de source connue, à version verrouillée ; aucune vulnérabilité connue non traitée.
9. **Ressources** : taille des entrées, pagination, délais d'attente et nombre de tentatives bornés ; pas de traitement coûteux déclenché sans authentification.
10. **Configuration** : valeurs par défaut sûres ; mode de débogage, comptes de test et points d'entrée de diagnostic absents de la production.

## Format de sortie d'une revue

| Gravité | Fichier:ligne | Faiblesse | Scénario d'exploitation | Correctif proposé |
|---|---|---|---|---|

Gravité : **bloquant** (exploitable, à corriger avant commit), **important**, **mineur**. Termine par le **verdict** et par **Non vérifié** : ce que tu n'as pas pu examiner (configuration de production, infrastructure, dépendances transitives) et pourquoi. L'absence de constat n'est pas une preuve de sécurité.
