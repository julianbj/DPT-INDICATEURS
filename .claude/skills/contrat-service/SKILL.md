---
name: contrat-service
description: Conçoit ou révise le contrat d'un service - API HTTP, message ou événement, commande d'une CLI - avec ses entrées, sorties, erreurs et règles de compatibilité. Utiliser quand une spécification crée ou modifie un service (SRV-NNN), avant de créer ou de modifier un point d'entrée, un schéma de message ou un format d'échange, ou quand l'utilisateur demande de concevoir une API.
---
# Concevoir un contrat de service

Le contrat se décide avant le code. Le service se déclare `**SRV-NNN**` dans le tableau Services de la note de sa capacité (`docs/capacites/`) ; le détail du changement s'écrit dans la spec (section Interfaces et données). Si un référentiel d'exigences est importé, les normes d'API et d'échanges qu'il contient priment sur ce skill (skill `enf`).

## Procédure

1. **Existant.** Cherche dans le code les services déjà exposés et leurs conventions : nommage, format d'erreur, pagination, authentification. Un nouveau service suit les conventions en place ; s'en écarter demande un ADR.
2. **Besoin.** Pars de l'appelant : pour un écran, les données qu'il affiche et qu'il envoie (tableau des données de sa fiche, `docs/ecrans/`). Un service ne renvoie pas une donnée que personne n'utilise.
3. **Contrat.** Pour chaque service :

   | Rubrique | À préciser |
   |---|---|
   | Opération | Nom, et pour HTTP méthode et chemin ; lecture ou modification |
   | Droits | Qui peut appeler, et sur quels objets |
   | Entrée | Chaque champ : type, format, obligatoire, bornes, valeur par défaut |
   | Sortie | Chaque champ : type, format, peut-il être absent ou nul |
   | Erreurs | Chaque cas : condition, code, message, et ce que l'appelant doit faire (corriger, réessayer, abandonner) |
   | Répétition | Que se passe-t-il si l'appel est rejoué ? Une modification rejouable sans effet double, ou une clé d'idempotence |
   | Volumes | Pagination, taille maximale, délai d'attente attendu |

4. **Cohérence avec les écrans.** Chaque contrôle de surface (`ECR-NNN CS-n`) a son équivalent dans la validation de l'entrée ; chaque erreur du service a un effet décrit à l'écran (message ou règle de navigation `ECR-NNN RN-n`).
5. **Compatibilité.** Indique si le changement est compatible. Ajouter un champ facultatif ou une opération l'est ; retirer ou renommer un champ, changer un type, rendre un champ obligatoire ou changer le sens d'un code d'erreur ne l'est pas, et demande une nouvelle version ou une période de transition décrite dans la spec.
6. **Contrat exécutable.** Si le projet a déjà une description formelle de ses interfaces (OpenAPI, AsyncAPI, schéma JSON, protobuf…), mets-la à jour dans le même changement et fais-la vérifier par un test. N'en introduis pas une sans accord : c'est une brique structurante (skill `architecture`).

## Règles

- Un format d'erreur unique pour tout le projet : code stable destiné au programme, message destiné à l'humain, sans détail interne.
- Les identifiants, dates, montants et énumérations ont un format écrit, pas implicite : dates ISO 8601 avec fuseau, montants sans flottant, énumérations fermées.
- Une erreur de validation désigne le champ fautif, pour que l'écran puisse l'afficher au bon endroit.
- Ne présume aucun protocole, format ou outil absent de la section Stack de `CLAUDE.md`.
