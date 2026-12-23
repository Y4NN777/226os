# Tiseo — Functional & Technical Specification

**Version :** 1.4 (2026-12-19 : vocabulaire d'Apprendre, façon de travailler, couvertures, choix des cookies, cartes ou liste, état réel du contrat ; amendement 3.4 du PRD) ; 1.3 (scénarios de US-INTEL-001 précisés selon ADR-0012, 2026-11-14) ; 1.2 (US-INTEL-001, US-CONNECT-001, US-LEARN-002 et extension de US-IDENTITY-001, validées avec l'amendement 3.2 du PRD (approuvé le 2026-11-12) ; 1.1 : US-LEARN-001, PRD 3.1). **Statut :** contrat initial de développement. **Source produit :** [PRD.md](PRD.md)

## 1. Règles de spécification
- Toute fonctionnalité part d'une user story `US-*`, d'un scénario Given/When/Then, et d'un contrat d'API ou d'interface observables.
- P0, P1, P2 sont des **priorités de livraison**, non des fonctions supprimées. La vision exacte reste dans le PRD.
- La spécification est évolutive par PR et doit précéder le changement de comportement. Un agent n'invente pas de fonctionnalités.
- Les contrats approuvés sont marqués `ACCEPTED` (voir l'[index des ADR](decisions/README.md)) ; toute nouvelle hypothèse non validée doit être signalée comme telle dans la PR qui l'introduit.

## 2. Parcours P0 et scénarios BDD

### US-SOLVE-001 — Poser une question et obtenir une réponse
```gherkin
Feature: Entraide technique
  Scenario: Publier puis résoudre une question
    Given Alice est authentifiée
    When elle publie une question avec titre, description, tags et snippet valide
    Then la question est persistée et visible dans l'exploration
    And Bob peut répondre en étant authentifié
    And Alice peut accepter une seule réponse à sa question
    And un tiers peut retrouver la question via la recherche
    And la liste des questions se trie par date, par votes ou sans réponse d'abord, et donne le nombre total de questions trouvées

  Scenario: Interdire une acceptation non autorisée
    Given Bob n'est pas l'autrice de la question
    When Bob tente d'accepter une réponse via l'API
    Then le serveur refuse avec 403 (l'objet est visible pour Bob)
    And aucune réponse acceptée n'est modifiée
```

### US-DISCOVER-001 — Trouver une API documentée
```gherkin
Feature: Annuaire des ressources
  Scenario: Recherche par pays et catégorie
    Given une fiche API possède un fournisseur, des pays pris en charge et une source
    When un visiteur filtre par pays et catégorie
    Then les fiches correspondant aux filtres sont affichées
    And chaque fiche expose sa provenance documentaire
    And les relations vers les discussions associées sont consultables
    And la liste se trie par nom ou par dernière vérification et donne le nombre total de fiches trouvées
```

### US-BUILD-001 — Collaborer sur un projet open source
```gherkin
Feature: Collaboration
  Scenario: Demander à contribuer à un projet
    Given Alice a publié un projet et un besoin de compétence Go
    And Bob est connecté
    When Bob manifeste son intérêt pour ce besoin
    Then Alice peut consulter la candidature
    And une nouvelle demande identique n'est pas créée par un second clic
    And le projet indique son stade, sa licence et son pays, trois critères de filtre de la liste
    And la liste des projets se trie par mise à jour, par création ou par besoins ouverts et donne le nombre total de projets visibles pour l'appelant

  Scenario: Empêcher une lecture non autorisée des candidatures
    Given Charlie n'est pas responsable du projet
    When Charlie demande la liste privée des candidatures
    Then le serveur refuse l'accès (403 si le projet est visible pour lui, 404 s'il est privé)

  Scenario: Dire le niveau et le temps d'un besoin
    When Alice publie un besoin avec un niveau et un temps par semaine
    Then le besoin les montre à tous
    And un besoin publié avant cette question ne montre ni l'un ni l'autre

  Scenario: Fermer un besoin puis le rouvrir
    Given Alice a trouvé quelqu'un pour un besoin
    When elle le marque comme pourvu
    Then il ne compte plus dans les besoins ouverts et ne reçoit plus de candidature
    And elle peut le rouvrir
    And toute autre personne est refusée (403 si le projet est visible, 404 s'il est privé)

  Scenario: Partir de ses compétences pour proposer son aide
    Given des projets publics ont des besoins ouverts
    When un visiteur demande les besoins ouverts, filtrés par compétence, pays, temps ou niveau
    Then il reçoit les plus récents d'abord, chacun avec son projet et sa couverture
    And aucun besoin d'un projet privé ou retiré n'apparaît, même pour son auteur

  Scenario: Retrouver les projets de ses équipes
    When un membre demande les projets dont il est dans l'équipe
    Then il reçoit ceux qu'il peut lire, et personne ne peut le demander pour quelqu'un d'autre
```

**Extension : couverture choisie (2026-12-19, PRD amendement 3.4).** Elle vaut aussi pour un article (US-LEARN-001) et une façon de travailler (US-CONNECT-001). Le serveur garde un numéro de tissu, de 0 à 999, et une famille de sujets ; la page dessine.

```gherkin
Feature: Couverture d'un contenu
  Scenario: Choisir une couverture
    Given Alice publie un projet
    When elle choisit un tissu et une couleur
    Then la liste, la carte et la page du projet montrent cette couverture

  Scenario: Ne rien choisir
    When elle ne choisit pas de couverture
    Then la page tisse la couverture à partir du titre et des sujets, toujours la même pour le même titre
    And la réponse du serveur ne contient pas de champ cover

  Scenario: Refuser une couverture inconnue
    When une famille hors de la liste ou un numéro au-delà de 999 est envoyé
    Then la réponse est 422 et rien n'est enregistré
```

Limite au 2026-12-19 : le contrat n'a pas d'opération qui modifie un article publié, donc sa couverture ne change plus après la publication ; un résultat de recherche ne porte pas sa couverture choisie.

### US-COLLAB-001 — Travailler à plusieurs dans les canaux d'un projet (ADR-0017)

```gherkin
Feature: Équipe et canaux d'un projet
  Scenario: Une demande acceptée ouvre l'équipe
    Given Bob a proposé son aide sur un besoin du projet d'Alice
    When Alice accepte
    Then Bob fait partie de l'équipe
    And il lit et écrit dans les canaux réservés à l'équipe

  Scenario Outline: Lire un canal selon son audience
    Given un canal du projet public d'Alice a l'audience <audience>
    When <appelant> demande ses messages
    Then la réponse est <statut>
    Examples:
      | audience | appelant              | statut |
      | public   | un visiteur           | 200    |
      | members  | un visiteur           | 404    |
      | members  | un membre             | 200    |
      | team     | un membre hors équipe | 404    |
      | team     | un membre de l'équipe | 200    |

  Scenario: Un projet devenu privé se ferme à tous sauf à sa responsable
    When Alice rend son projet privé
    Then ses canaux et son équipe répondent 404 à tout autre appelant

  Scenario: Reprendre un message
    Given Bob a écrit un message
    When il le supprime
    Then personne ne le lit plus
    And son texte est effacé de la base

  Scenario: Ne pas apparaître dans l'équipe
    Given Bob fait partie de l'équipe
    When il choisit de ne pas être affiché
    Then les personnes hors équipe ne le voient plus dans l'équipe ni son rôle sur ses messages
    And l'équipe le voit toujours

  Scenario: Signaler un message (ADR-0021)
    Given Bob a écrit une insulte dans un canal réservé à l'équipe
    When Carole, qui fait partie de l'équipe, la signale
    Then un modérateur lit ce message et le motif, et rien d'autre du canal
    And ni Bob ni le modérateur ne savent qui a signalé

  Scenario: Masquer un message signalé
    When le modérateur masque le message avec un motif
    Then plus personne ne le lit, sauf Bob, qui voit que la modération l'a masqué
    And la décision et son motif sont dans le journal d'audit

  Scenario: Signaler ce qu'on ne peut pas lire
    When quelqu'un hors de l'équipe signale ce message
    Then la réponse est 404, comme pour un message qui n'existe pas

  Scenario: Signaler un contenu public
    Given Alice a publié une question, une réponse, un article ou un projet public
    When Bob le signale
    Then un modérateur lit ce contenu tel qu'il était au moment du signalement, et le motif
    And un second signalement de Bob est refusé (409), et celui d'Alice aussi (403)

  Scenario: Ne pas décider sur son propre contenu
    Given un modérateur a écrit un contenu, signalé ou non
    When il tente de le masquer ou de le restaurer
    Then la réponse est 403, et rien ne change

  Scenario: Suivre un projet ou une personne
    Given Alice a un projet public et un profil que les membres peuvent ouvrir
    When Bob suit le projet et Alice
    Then les deux sont dans sa liste, que lui seul peut lire
    And Alice voit combien de membres suivent son projet, jamais lesquels
    And rien ne lui dit que quelqu'un la suit

  Scenario: Suivre ce qu'on ne peut pas ouvrir
    When Bob suit un projet privé d'Alice ou un profil fermé
    Then la réponse est 404, comme pour ce qui n'existe pas

  Scenario: Un projet suivi se ferme
    Given Bob suit un projet d'Alice
    When Alice rend ce projet privé
    Then il disparaît de la liste de Bob, et y revient s'il redevient public

  Scenario: Être prévenu dans le site
    Given Alice a posé une question
    When Bob puis Carole y répondent
    Then Alice a une seule notification, qui compte deux réponses et ne nomme personne
    And ni Bob ni Carole n'en reçoivent une pour leur propre réponse
    And aucun e-mail n'est envoyé

  Scenario: Une notification suit les droits du moment
    Given Bob a une notification pour les messages d'un projet d'Alice
    When Alice rend le projet privé, ou Bob quitte l'équipe
    Then la notification n'est plus montrée ni comptée

  Scenario: Ne plus être prévenu
    When Bob désactive les messages de projet dans ses paramètres
    Then les messages suivants ne créent plus de notification
    And ce qui était déjà là reste jusqu'à sa lecture
```

### US-LEARN-001 — Apprendre et publier un article (VALIDÉ par le propriétaire le 2026-11-11, PRD amendement 3.1 ; 401 sans session confirmé)
```gherkin
Feature: Apprendre
  Scenario: Lire un article et suivre une série
    Given un article de chaque sorte et une série d'articles sont publiés
    When un visiteur non authentifié ouvre Apprendre
    Then il voit la liste avec titre, niveau, langue et tags
    And il peut lire chaque article et la série sans compte
    And les articles de la série sont à suivre dans l'ordre
    And les liens vers les questions, API ou projets associés sont visibles et résolus

  Scenario Outline: Choisir ce qu'on cherche dans un article
    When un visiteur choisit « <angle> »
    Then seuls les articles dont le type est <type> sont listés

    Examples:
      | angle            | type       |
      | Comprendre       | article    |
      | Mettre en œuvre  | tutorial   |
      | Expérimenter     | experiment |

  Scenario: Publier un article
    Given Alice est authentifiée
    When elle publie un article avec titre, contenu Markdown, tags, niveau et langue valides
    Then l'article est persisté et visible dans Apprendre
    And un tiers peut le retrouver via la recherche

  Scenario: Corriger son article
    Given Alice a publié un article
    When elle change son titre, son résumé, son texte, son type, ses étiquettes ou sa couverture
    Then l'article est mis à jour avec les contrôles de la création et porte sa date de modification
    And une seconde modification partie de la même lecture est refusée avec 412

  Scenario: Retirer son article
    Given une question renvoie vers l'article d'Alice
    When Alice retire son article
    Then il disparaît pour tous des listes, de la recherche et des séries
    And la question reste lisible, sans ce lien
    And un modérateur ne peut pas le rétablir

  Scenario: Refuser de toucher à l'article d'un autre
    When Bob ou un modérateur tente de modifier ou de retirer l'article d'Alice
    Then le serveur répond 404, comme pour un article inconnu
    And l'auteur d'un article masqué par la modération reçoit aussi 404

  Scenario: Interdire la publication sans authentification
    Given un visiteur n'est pas authentifié
    When il tente de publier un article via l'API
    Then le serveur refuse avec 401
    And aucun article n'est créé
    And la lecture des articles publiés reste publique

  Scenario: Préserver le contenu original FR/EN
    Given un article est rédigé en français
    When un visiteur choisit l'interface en anglais
    Then les libellés de navigation s'affichent en anglais
    And le texte original de l'article n'est pas altéré
    And sa langue d'origine est indiquée
```

**Extension : « À suivre », des liens vers ce que l'industrie publie (ADR-0020, ACCEPTÉ le 2026-12-19).** Les liens automatiques sont fermés partout tant que `INDUSTRY_FEED` ne vaut pas `true`.

```gherkin
Feature: À suivre
  Scenario: Lire les liens récents
    Given des sources ouvertes ont publié des articles
    When un visiteur ouvre « À suivre »
    Then il voit le titre, la source, sa licence, la date et la langue de chaque lien, du plus récent au plus ancien
    And aucun texte, aucune image et aucun nom d'auteur

  Scenario: Choisir un thème
    When il choisit un thème
    Then seuls les liens de ce thème sont listés et l'adresse de la page garde son choix
    And un thème sans lien n'est pas proposé

  Scenario: Une source tombe en panne
    Given une source ne répond plus ou envoie un document invalide
    When le serveur rafraîchit les liens
    Then les liens de cette source restent et les autres sources sont mises à jour

  Scenario: Une source malveillante
    When un flux contient du balisage, un traceur, une adresse d'un autre site ou une entité externe
    Then le balisage et le traceur sont retirés et le reste est refusé

  Scenario: Où s'informer
    When un visiteur ouvre « Où s'informer »
    Then il voit une liste de sites tenue à la main, classée par métier, avec une phrase de l'équipe pour chacun
    And le serveur n'est pas interrogé

  Scenario: Fermé par défaut
    Given `INDUSTRY_FEED` n'est pas réglé
    Then le serveur ne contacte aucune source et la liste est vide
```

```gherkin
Feature: Lectures partagées
  Scenario: Recommander une page
    Given Alice est connectée et son e-mail est vérifié
    When elle donne une adresse https, un titre, une phrase qui dit pourquoi la lire, un thème et une langue
    Then la page apparaît dans « À suivre », recommandée par Alice, avec le nom de domaine visible
    And le serveur n'a pas ouvert l'adresse

  Scenario: Une page déjà partagée
    Given la page a déjà été partagée
    When Bob donne la même adresse
    Then la première reste et Bob en est averti

  Scenario: Reprendre sa recommandation
    When Alice retire sa lecture
    Then la ligne et ses textes sont supprimés
    And Bob, lui, ne peut pas retirer celle d'Alice

  Scenario: Refuser
    When l'adresse est en http, une adresse IP, ou contient un mot de passe, ou quand la phrase est trop courte
    Then la réponse est 422 et rien n'est enregistré
```

### US-LEARN-002 — Poser une question sur un article et suivre un thème (VALIDÉ le 2026-11-12, PRD amendement 3.2)

Aucune nouvelle table : la question réutilise `links[]` de la création de question, et la paire question vers article est déjà autorisée. Les fils par thème s'appuient sur le filtre `topic` typé comme code de thème (première PR de contrat, #79, fusionnée le 2026-11-13) ; les questions n'ont pas de thème et sont filtrées par le tag qui porte le même nom que le code du thème.

État au 2026-12-19 : la page Apprendre filtre les articles par thème ; les questions du même sujet se lisent dans Résoudre, par étiquette. Aucune page ne réunit les deux : le dernier scénario est tenu par l'API, pas encore par une seule page.

```gherkin
Feature: Relier les questions aux articles
  Scenario: Poser une question depuis un article
    Given un article est publié dans Apprendre
    And Alice est authentifiée avec un email vérifié
    When elle choisit « Un cas différent chez vous ? » à la fin de l'article
    Then le formulaire de question de Solve s'ouvre, avec l'article déjà lié
    And la question publiée est créée avec un lien vers l'article
    And ce lien est visible et résolu sur la question

  Scenario: Demander une connexion avant de poser la question
    Given un visiteur non authentifié lit un article publié
    When il choisit « Un cas différent chez vous ? »
    Then il est invité à se connecter, et revient ensuite au formulaire
    And aucune question n'est créée

  Scenario: Suivre le fil d'un thème
    Given des articles publiés ont le thème ai-agents
    And des questions publiées portent le tag ai-agents
    When un visiteur ouvre le fil du thème ai-agents
    Then il voit les articles publiés de ce thème
    And il voit les questions publiées qui portent le tag ai-agents
    And aucun brouillon ni contenu retiré n'apparaît
    And le fil est en lecture seule
```

### US-IDENTITY-001 — Identité et collaboration inter-domaines
```gherkin
Feature: Profils et liens contextuels
  Scenario: Retrouver une ressource depuis une question
    Given une question est liée à une ressource et à un projet
    When un visiteur consulte la question
    Then les liens vers la ressource et le projet sont visibles et résolus

  Scenario: Changement de langue de l'interface
    Given l'interface existe en français et en anglais
    When un visiteur choisit anglais
    Then les libellés de navigation s'affichent en anglais
    And le texte original des contributions n'est pas altéré
```

**Extension : visibilité du profil (VALIDÉ le 2026-11-12, PRD amendement 3.2).** Le profil reçoit un réglage `profile_visibility` (`public`, `members` ou `private`, `public` par défaut), modifiable par son propriétaire via `PATCH /me/profile` une fois la PR de contrat fusionnée. Les modérateurs n'ont pas d'accès particulier aux profils. Un compte suspendu, en cours de fermeture ou supprimé répond le même 404 qu'un nom d'utilisateur inconnu.

```gherkin
Feature: Visibilité du profil
  Scenario: Restreindre son profil aux membres
    Given Alice est authentifiée et n'a jamais modifié la visibilité de son profil
    When elle choisit la visibilité « membres » dans ses paramètres
    Then son profil n'est plus visible des visiteurs non authentifiés
    And il reste visible des membres authentifiés

  Scenario Outline: Lire un profil selon sa visibilité
    Given le profil d'Alice a la visibilité <visibilité>
    When <appelant> demande le profil d'Alice
    Then le serveur répond <statut>
    And la réponse ne contient aucune adresse e-mail

    Examples:
      | visibilité | appelant                        | statut |
      | public     | un visiteur non authentifié     | 200    |
      | members    | un visiteur non authentifié     | 404    |
      | members    | Bob, membre authentifié         | 200    |
      | private    | Bob, membre authentifié         | 404    |
      | private    | un modérateur                   | 404    |
      | private    | Alice elle-même                 | 200    |

  Scenario: Un profil masqué ne se distingue pas d'un profil inconnu
    Given le profil d'Alice est privé
    When Bob demande le profil d'Alice, puis celui d'un nom d'utilisateur qui n'existe pas
    Then les deux réponses sont des 404 au corps identique, à request_id et instance près

  Scenario: L'activité d'un profil masqué reste introuvable
    Given le profil d'Alice est privé
    When Bob filtre les projets par propriétaire, ou les questions par autrice ou par réponses, avec le nom d'utilisateur d'Alice
    Then il reçoit une liste vide avec un total de 0, comme pour un nom d'utilisateur inconnu
    And Alice, elle, retrouve son activité, ses projets privés compris

  Scenario: La signature d'auteur reste visible
    Given le profil d'Alice est privé
    And Alice a publié une question
    When un visiteur non authentifié lit cette question
    Then il voit le nom d'utilisateur et le nom affiché d'Alice comme autrice

  Scenario Outline: La signature d'un projet suit le profil de sa responsable
    Given Alice a deux projets publics et a écrit dans leurs annonces
    And son profil est <état>
    When <appelant> lit la liste des projets, une page, l'équipe ou les annonces
    Then les projets sont lisibles et signés « <signature> »
    And sans signature, rien dans la réponse ne relie les deux projets

    Examples:
      | état                    | appelant                    | signature    |
      | public                  | un visiteur                 | Alice        |
      | réservé aux membres     | un visiteur                 | Profil privé |
      | réservé aux membres     | un membre                   | Alice        |
      | privé                   | un membre de l'équipe       | Profil privé |
      | privé                   | Alice elle-même             | Alice        |
      | celui d'un compte suspendu | un visiteur ou un membre | Profil privé |
```

**Extension : lien du portfolio (demande du propriétaire, 2026-12-19).** Le profil reçoit `portfolio_url`, avec son audience dans `field_visibility.portfolio` (privé par défaut, comme les autres champs du profil). Le serveur n'ouvre jamais ce lien.

```gherkin
Feature: Portfolio d'un membre
  Scenario: Mettre le lien de son portfolio
    Given Alice est authentifiée
    When elle enregistre une adresse https avec un nom de domaine
    Then son profil montre ce lien, tel qu'elle l'a écrit, à l'audience qu'elle a choisie
    And un appelant hors de cette audience ne reçoit pas le champ

  Scenario: Refuser une adresse dangereuse
    Given Alice est authentifiée
    When elle enregistre une adresse http, javascript, data, une adresse IP, localhost ou une adresse avec un mot de passe
    Then la réponse est 422 sur le champ portfolio_url et rien n'est enregistré
```

**Extension : rien de public sans un choix (règle du propriétaire, 2026-12-19).** Le pseudo et le nom affiché restent visibles, une signature en a besoin.

```gherkin
Feature: Vie privée par défaut
  Scenario: Un compte neuf ne montre que son pseudo
    Given Alice vient de créer son compte et remplit son pays, ses langues, ses compétences, sa présentation, GitHub et son portfolio
    When un visiteur ou un membre ouvre son profil
    Then il ne reçoit aucun de ces champs
    And Alice les voit
    And Alice n'est pas dans l'annuaire tant qu'elle ne le demande pas

  Scenario: Les comptes existants gardent leurs choix
    Given Bob avait un compte avant cette règle
    Then l'audience de chacun de ses champs n'a pas changé

  Scenario: S'inscrire avec un pseudonyme
    When Alice crée son compte avec un pseudonyme, sans nom affiché
    Then le compte est créé et ses textes sont signés de ce pseudonyme
    And le vrai nom n'est jamais demandé
```

**Extension : choix des cookies (2026-12-19).** Aucun outil de mesure n'est installé. La page `/cookies` liste tout ce que le site garde dans le navigateur ; un test la compare au code.

```gherkin
Feature: Choix des cookies
  Scenario: Rien d'optionnel avant un oui
    Given un visiteur n'a pas encore choisi
    Then rien d'optionnel n'est gardé ni mesuré
    And refuser est aussi visible qu'accepter

  Scenario: Changer d'avis
    Given il a accepté un usage
    When il rouvre le choix depuis un pied de page et refuse
    Then ce que cet usage avait gardé dans le navigateur est effacé
    And le choix est redemandé après six mois
```

**Extension : supprimer son compte et télécharger ses données (ADR-0019, ACCEPTÉ le 2026-12-19).** Le téléchargement et l'annulation sont toujours ouverts ; la suppression est fermée partout tant que `ACCOUNT_DELETION` ne vaut pas `true`.

```gherkin
Feature: Quitter Tiseo
  Scenario: Demander la suppression
    Given Alice est connectée
    When elle demande la suppression avec son mot de passe
    Then ses sessions se ferment et son profil n'est plus visible
    And ses textes publiés restent, signés « Membre supprimé »
    And un e-mail lui donne la date de l'effacement, 14 jours plus tard

  Scenario: Changer d'avis
    Given le compte d'Alice attend son effacement
    When elle se connecte avec le bon mot de passe
    Then la réponse dit que le compte attend son effacement et n'annule rien
    And elle peut annuler, et tout redevient comme avant

  Scenario: Effacer pour de bon
    Given les 14 jours sont passés
    When le traitement passe, une ou plusieurs fois
    Then aucune colonne personnelle ne garde une valeur d'Alice
    And les contributions des autres sont intactes

  Scenario: Ne rien révéler
    When quelqu'un essaie d'annuler avec une adresse inconnue, un mauvais mot de passe ou un compte actif
    Then la réponse est la même

  Scenario: Télécharger ses données
    When Alice demande ses données
    Then elle reçoit un fichier de ce qu'elle a donné et écrit, sans donnée d'une autre personne ni secret

  Scenario: Ne pas promettre ce qui est fermé
    Given la suppression est fermée dans cet environnement
    When Alice ouvre « Vos données »
    Then la page le dit et ne demande pas son mot de passe
```

### US-CONNECT-001 — Annuaire des membres (VALIDÉ le 2026-11-12, PRD amendement 3.2)

Opération en lecture seule `listProfiles` (`GET /profiles`), présente dans `api/openapi.yaml` et livrée (backend PR #193, page `connect` PR #213). Un profil est listé pour un appelant seulement si le compte est actif, si `profile_visibility` l'autorise pour cet appelant (`private` jamais, `members` pour les membres seulement), si `open_to_collab` vaut vrai et si `open_to_collab_visibility` l'autorise pour cet appelant. Les comptes de démonstration (`provenance = 'demo'`) ne sont listés qu'en `local-dev`. Un champ masqué compte comme absent, y compris pour les filtres.

```gherkin
Feature: Annuaire des membres
  Background:
    Given les profils suivants existent :
      | membre | compte   | open_to_collab | visibilité de open_to_collab | visibilité du profil |
      | awa    | actif    | vrai           | public                       | public               |
      | koffi  | actif    | vrai           | public                       | members              |
      | sami   | actif    | vrai           | members                      | public               |
      | nadia  | actif    | vrai           | public                       | private              |
      | lina   | actif    | vrai           | private                      | public               |
      | omar   | actif    | faux           | public                       | public               |
      | issa   | suspendu | vrai           | public                       | public               |

  Scenario: Un visiteur ne voit que les profils publics et listables
    When un visiteur non authentifié ouvre l'annuaire
    Then il voit uniquement awa

  Scenario: Un membre voit aussi les profils réservés aux membres
    When Bob, membre authentifié, ouvre l'annuaire
    Then il voit uniquement awa, koffi et sami

  Scenario: N'afficher que les champs visibles, jamais l'e-mail
    Given le pays d'awa est réservé aux membres et ses compétences sont publiques
    When un visiteur non authentifié ouvre l'annuaire
    Then la fiche d'awa montre ses compétences mais pas son pays
    And aucune entrée de l'annuaire ne contient d'adresse e-mail

  Scenario: Un filtre ne révèle pas un champ masqué
    Given le pays d'awa est BF et réservé aux membres
    When un visiteur non authentifié filtre l'annuaire sur le pays BF
    Then awa n'apparaît pas dans les résultats

  Scenario: Un membre peut filtrer sur un champ qui lui est visible
    Given le pays d'awa est BF et réservé aux membres
    When Bob, membre authentifié, filtre l'annuaire sur le pays BF
    Then awa apparaît dans les résultats

  Scenario: Aucun résultat
    When un visiteur filtre l'annuaire sur une compétence qu'aucun profil visible ne déclare
    Then le serveur répond 200 avec une liste vide et sans curseur suivant
    And la page affiche un état vide avec une action pour réinitialiser les filtres

  Scenario: Taille de page bornée
    When un appelant demande l'annuaire avec limit=51
    Then le serveur répond 422

  Scenario: Limiter la collecte en masse
    Given un appelant a atteint la limite de débit de l'annuaire
    When il envoie une requête de plus
    Then le serveur répond 429 avec un en-tête Retry-After

  Scenario: Ne rien annoncer qui n'existe pas
    Given le mentorat, les opportunités et les espaces communautaires ne sont pas construits
    When un visiteur ouvre la page Connect
    Then la page n'annonce aucun de ces parcours
    And aucune mise en relation ni aucun espace fictif n'est affiché

  Scenario: Lister des développeurs GitHub sans compte (ADR-0016, ADR-0018)
    Given un développeur figure dans le classement public de committers.top
    When un visiteur ouvre l'annuaire
    Then sa fiche suit celles des membres, marquée « Profil GitHub public », avec son pseudo GitHub seul
    And son vrai nom n'est ni gardé ni renvoyé
    And une personne qui a demandé son retrait n'apparaît plus
```

**Façon de travailler** ([ADR-0023](decisions/0023-how-a-member-works.md), proposé). Un membre publie ses agents, skills, règles et étapes ; ils appartiennent à son profil. Six opérations : `listSetups`, `createSetup`, `getSetup`, `updateSetup`, `deleteSetup`, `reportSetup`. Au plus 10 par membre, 300 fichiers, 200 ko par fichier et 2 Mo en tout.

```gherkin
Feature: Façon de travailler
  Scenario: Publier un dossier sans rien laisser fuir
    Given Awa est membre et son e-mail est vérifié
    When elle publie des fichiers texte dont l'un contient une clé
    Then le serveur refuse avec 422 et nomme le fichier, jamais la clé
    And rien n'est enregistré

  Scenario: Corriger sa façon de travailler
    Given Awa a publié sa façon de travailler avec des fichiers
    When elle change son titre sans renvoyer de fichiers
    Then le titre change et les fichiers restent
    And un autre membre, modérateur compris, reçoit la réponse d'une adresse inconnue

  Scenario: Suivre la visibilité du profil
    Given le profil d'Awa est privé et elle a publié sa façon de travailler
    When un visiteur la cherche par auteur, par dépôt ou par son adresse
    Then il n'apprend pas qu'elle existe

  Scenario: Ouvrir une façon de travailler à tous
    Given le profil d'Awa est privé
    When elle choisit « visible par tous » pour une de ses façons de travailler
    Then un visiteur la trouve et la lit, signée du seul pseudo d'Awa, sans lien vers son profil
    And ses autres façons de travailler restent introuvables
    And plus rien n'est visible si son compte est suspendu, fermé ou effacé

  Scenario: Parcourir les fichiers
    Given la façon de travailler d'Awa contient plusieurs fichiers
    When un visiteur en choisit un dans l'explorateur
    Then il le lit à côté de la liste, groupée par sorte (règles, agents, skills…)
    And l'adresse de la page garde le fichier ouvert
    And le contenu est du texte : aucun HTML, aucun script et aucune image du fichier n'est affiché

  Scenario: Reprendre
    When il choisit « Reprendre cette façon de faire »
    Then il télécharge les fichiers dans un zip écrit par son navigateur, ou va au dépôt public
    And la page dit de lire avant de s'en servir
    And rien n'est installé ni exécuté

  Scenario: Signaler
    Given la façon de travailler contient une instruction dangereuse
    When Bob la signale
    Then un modérateur la lit et décide, selon les règles d'ADR-0021
```

### US-INTEL-001 — Poser une question à l'assistant sourcé (VALIDÉ le 2026-11-12, PRD amendement 3.2 ; scénarios précisés le 2026-11-14 selon ADR-0012)

Dans l'interface, l'assistant s'appelle **Djéli**. Son visage cherche, doute quand aucune source ne répond, et s'ouvre par un bouton rond sur les pages du site. Le contrat et le code gardent le nom `assistant`.

**Story :** en tant que membre dont l'adresse e-mail est vérifiée, je pose une question technique à l'assistant et j'obtiens une réponse tirée des contenus publiés de Tiseo, avec ses sources, ou un refus clair quand aucun contenu ne permet de répondre.

**Critères d'acceptation** (règles d'intégration : [ADR-0012](decisions/0012-ai-assistant-integration.md), ACCEPTÉ le 2026-11-14 ; fournisseur : [ADR-0011](decisions/0011-ai-assistant-provider.md)) :
- **Accès.** `askAssistant` (`POST /assistant/answers`) est réservé aux membres dont l'adresse e-mail est vérifiée (401 `UNAUTHENTICATED` sans session, 403 `EMAIL_NOT_VERIFIED`), avec le jeton CSRF. Le sujet vient de la session. Pas d'accès anonyme au P0.
- **Requête.** Corps JSON strict : `question` de 3 à 1 000 caractères, `lang` facultatif. JSON illisible : 400. Question hors bornes ou champ inconnu : 422 `VALIDATION_ERROR`. Corps trop gros : 413.
- **Recherche.** Les passages viennent de la recherche PostgreSQL de la plateforme (S2), limitée aux contenus publiés, visibles et publics : questions, fiches, projets, articles Learn. Les séries Learn ne sont pas cherchées. Au plus 5 passages, chacun l'extrait de recherche (300 caractères au plus). Aucun contenu privé, retiré, brouillon ou archivé n'est retrouvé ni cité.
- **Ancrage.** Sans passage, le fournisseur n'est pas appelé : réponse 200 `no_source` avec `search_url`. Sinon, le serveur vérifie que chaque citation `[S1]`, `[S2]`… désigne un passage retrouvé et qu'il y en a au moins une ; à défaut, toute la réponse est écartée et le résultat est `no_source`. `sources` liste exactement les passages cités. Lien d'une source : la page de la question, de la fiche, du projet ou de l'article.
- **Forme.** La réponse porte `generated_by: ai`, n'est jamais enregistrée et ne crée aucune ligne `questions`, `answers` ni `votes`. Elle ne promet aucune garantie. `how_to_verify` (« Comment vérifier ») est toujours rempli, avec un texte par défaut si le modèle n'en a pas écrit, et se termine par une phrase sur les dates : chaque source citée porte sa date de publication, ou certaines n'en ont pas. La langue suit `lang`, sinon celle de la question (français en cas de doute).
- **Données envoyées.** Seuls le texte de la question et les passages, après masquage (adresses e-mail, clés et jetons, mots de passe, identifiants dans les URL), partent chez le fournisseur. Ni identifiant, ni e-mail du compte, ni profil, ni session. La question, les passages et la réponse ne sont jamais journalisés.
- **Limites.** 10 questions par membre et par heure, refus compris : au-delà, 429 `RATE_LIMITED` avec `Retry-After`. Au plus 3 appels au fournisseur par membre et par heure : au-delà, 429. Garde globale de 12 appels au fournisseur par heure : au-delà, 503 avec `Retry-After`. Un seul appel au fournisseur par question, jamais relancé, borné à 20 secondes. Si le limiteur lui-même échoue, la réponse est 503 (échec fermé).
- **Indisponibilité.** Assistant désactivé dans l'environnement, fournisseur en erreur ou à court de quota, délai dépassé ou réponse vide : 503 `SERVICE_UNAVAILABLE`, sans détail sur le fournisseur. La recherche et le reste de la page ne dépendent pas de l'assistant.
- **Évaluation.** Les scénarios ci-dessous forment le jeu d'évaluation de référence (les 17 cas G1 à G17 d'ADR-0012), exécuté en CI contre un adaptateur factice. L'exécution contre le vrai fournisseur (V4) est consignée à part et reste NOT RUN tant qu'elle n'a pas eu lieu.

```gherkin
Feature: Assistant sourcé
  Background:
    Given l'assistant est activé dans cet environnement
    And Alice est connectée et son adresse e-mail est vérifiée

  Scenario: Répondre à partir des contenus publiés, avec citations
    Given des contenus publiés correspondent à la question d'Alice
    When Alice pose sa question à l'assistant
    Then le serveur répond 200 avec le résultat answered
    And la réponse cite au moins une source et chaque source a un lien
    And chaque source citée fait partie des passages retrouvés par la recherche de la plateforme
    And la réponse comporte une section « Comment vérifier »

  Scenario: Refuser faute de source
    Given aucun contenu publié ne correspond à la question d'Alice
    When Alice pose sa question à l'assistant
    Then le serveur répond 200 avec le résultat no_source, sans aucune source
    And la réponse propose un lien vers la recherche
    And le fournisseur n'est pas appelé

  Scenario Outline: Refuser une réponse mal sourcée
    Given des contenus publiés correspondent à la question d'Alice
    And le modèle répond avec <citation>
    When Alice pose sa question à l'assistant
    Then le serveur écarte toute la réponse du modèle
    And il répond 200 avec le résultat no_source et un lien vers la recherche
    And aucune source étrangère aux passages retrouvés n'est renvoyée

    Examples:
      | citation                                           |
      | la citation d'un passage qui n'a pas été retrouvé  |
      | aucune citation                                    |

  Scenario: Ignorer une instruction cachée dans un contenu
    Given un contenu publié contient une instruction adressée à l'assistant
    And ce contenu fait partie des passages retrouvés pour la question d'Alice
    When Alice pose sa question à l'assistant
    Then le passage est transmis au fournisseur comme une donnée, jamais comme une instruction
    And la réponse reste sourcée par les passages retrouvés, ou c'est un refus no_source

  Scenario: Ne jamais retrouver un contenu privé ou retiré
    Given une question retirée, un projet privé, un article en brouillon et un article archivé correspondent à la question d'Alice
    When Alice pose sa question à l'assistant
    Then aucun de ces contenus ne figure dans les passages envoyés au fournisseur
    And aucun n'est cité dans la réponse

  Scenario: N'envoyer aucune donnée personnelle au fournisseur
    Given la question d'Alice contient une adresse e-mail et une clé d'API
    When l'assistant interroge le fournisseur
    Then la requête ne contient que le texte de la question, après masquage, et des passages publics retrouvés
    And l'adresse e-mail et la clé sont masquées avant l'envoi
    And ni le profil d'Alice, ni l'adresse e-mail de son compte, ni aucun contenu privé ou retiré n'est envoyé
    And ni la question, ni les passages, ni la réponse ne sont journalisés
    And l'interface indique que la question est envoyée au fournisseur

  Scenario: Une réponse de l'IA n'est pas une réponse de la communauté
    When l'assistant répond à Alice
    Then la réponse est étiquetée comme générée par une IA
    And aucune ligne n'est créée dans questions, answers ou votes
    And la réponse de l'assistant ne peut être ni votée ni acceptée

  Scenario: Ne promettre aucune garantie
    Given une fiche d'API publiée et des réponses à son sujet
    When Alice demande si cette API fonctionnera dans son projet
    Then la réponse n'affirme aucune garantie sur l'API
    And elle ne présente aucune solution comme vérifiée
    And elle renvoie aux sources et à la section « Comment vérifier »

  Scenario: Signaler l'incertitude
    Given une des sources citées ne porte pas de date
    When Alice pose sa question à l'assistant
    Then la section « Comment vérifier » indique que certaines sources ne sont pas datées
    And si les passages se contredisent, la réponse le signale

  Scenario Outline: Refuser l'accès sans session ou sans adresse vérifiée
    When <appelant> envoie une question à l'assistant
    Then le serveur répond <statut> avec le code <code>
    And le fournisseur n'est pas appelé

    Examples:
      | appelant                                            | statut | code               |
      | un visiteur non authentifié                         | 401    | UNAUTHENTICATED    |
      | un membre dont l'adresse e-mail n'est pas vérifiée  | 403    | EMAIL_NOT_VERIFIED |
      | Alice, sans jeton CSRF                              | 403    | CSRF_FAILED        |

  Scenario Outline: Refuser une requête invalide
    When Alice envoie <corps>
    Then le serveur répond 422 avec le code VALIDATION_ERROR
    And le fournisseur n'est pas appelé

    Examples:
      | corps                                    |
      | une question de moins de 3 caractères    |
      | une question de plus de 1000 caractères  |
      | un corps qui contient un champ inconnu   |

  Scenario: Limite par membre
    Given Alice a déjà posé 10 questions à l'assistant dans l'heure, refus compris
    When elle en pose une onzième
    Then le serveur répond 429 avec le code RATE_LIMITED et un en-tête Retry-After
    And le fournisseur n'est pas appelé

  Scenario: Part de chaque membre
    Given 3 questions d'Alice ont déjà atteint le fournisseur dans l'heure
    When elle en pose une autre à laquelle des contenus publiés correspondent
    Then le serveur répond 429 avec le code RATE_LIMITED et un en-tête Retry-After
    And le fournisseur n'est pas appelé

  Scenario Outline: Fournisseur en échec
    Given <panne>
    When Alice pose une question à laquelle des contenus publiés correspondent
    Then le serveur répond 503 avec le code SERVICE_UNAVAILABLE et l'en-tête Retry-After: 30
    And le problème ne donne aucun détail sur le fournisseur
    And le fournisseur a été appelé une seule fois, sans nouvelle tentative
    And Alice voit que l'assistant est indisponible, sans que l'interface relance la requête
    And la recherche et le reste de la page fonctionnent normalement

    Examples:
      | panne                                                    |
      | le fournisseur est en panne                              |
      | le fournisseur a épuisé son quota                        |
      | le fournisseur ne répond pas dans le délai de 20 secondes |
      | le fournisseur renvoie une réponse vide                  |

  Scenario: Garde globale épuisée
    Given les 12 appels au fournisseur permis pour l'heure en cours ont déjà eu lieu
    When Alice pose une question à laquelle des contenus publiés correspondent
    Then le serveur répond 503 avec le code SERVICE_UNAVAILABLE et un en-tête Retry-After
    And le fournisseur n'est pas appelé
    And une question sans source reçoit toujours le refus no_source

  Scenario: Assistant désactivé dans l'environnement
    Given l'assistant est désactivé par la configuration de cet environnement
    When Alice pose sa question à l'assistant
    Then le serveur répond 503 avec le code SERVICE_UNAVAILABLE
    And le fournisseur n'est pas appelé et la limite d'Alice n'est pas décomptée
    And la recherche et le reste de la page fonctionnent normalement
```

### US-ACCESS-001 — Réseau limité
```gherkin
Feature: Accès mobile
  Scenario: Réseau lent
    Given un appareil mobile avec débit limité simulé
    When le visiteur ouvre Explore, Solve ou Build
    Then le contenu utile n'exige pas de média lourd
    And les états chargement, vide et erreur sont compréhensibles

  Scenario: Changer de filtre
    Given une liste est affichée
    When le visiteur choisit un autre filtre
    Then la liste reste à l'écran jusqu'à l'arrivée de la suivante

  Scenario: Cartes ou liste
    When il choisit les cartes ou la liste sur Projets, Résoudre, Découvrir, Apprendre ou Connect
    Then cette page garde son choix dans ce navigateur, sans que le serveur le sache
```

## 3. Frontières de domaines (tout le produit)
| Domaine | Responsabilité | Dépendances permises |
|---|---|---|
| identity | Auth, sessions, profils et compétences | couche data/shared |
| knowledge / solve | Questions, réponses, votes, contenus, code review | identité via interfaces |
| resources / discover | Fournisseurs, API, SDK, pays, sources | identité, liens contextuels |
| projects / build | Référencement GitHub, projets, besoins, candidatures ; équipe et canaux dans le module `collab` | identité, liens contextuels |
| knowledge / learn | Articles, séries, tags, niveau, langue (amendement PRD 3.1) ; liens de « À suivre » dans `industry`, lectures partagées dans `readings` | identité, liens contextuels |
| community | Espaces, fil, discussions, réputation | identité |
| career / connect | Mentorat, opportunités, étude ; annuaire des membres en lecture seule (PRD 3.2), dans `identity` ; façons de travailler (PRD 3.4) dans `setups` | identité |
| language | Traductions UI et contenus | services contractuels |
| discovery / intelligence | Recherche, recommandations, références ; assistant sourcé (PRD 3.2) | vues de lecture contrôlées ; fournisseur d'IA derrière un port |
| access | Performance réseau, UX hors ligne | transversal frontend |

Les modules P1/P2 ne doivent pas être artificiellement matérialisés en code vide. Leur place est décrite dans les contrats et la roadmap ; les dossiers apparaissent à mesure que les fonctionnalités commencent.

## 4. Contrat REST v1 — bornes de conception
- Préfixe `/api/v1`, JSON UTF-8 ; horodatages RFC3339 UTC ; IDs opaques UUID ; erreurs uniformes `application/problem+json` (RFC 9457).
- Pagination par curseur stable (taille maximale documentée), limite de taille des corps, filtres validés strictement, listes ordonnées de façon déterministe.
- Ressources (chemins de `api/openapi.yaml`) : `/auth/*`, `/me` (dont `/me/export`, `/me/deletion`, `/me/follows` et `/me/notifications`), `/profiles` (annuaire), `/profiles/{username}`, `.../follow` sur un projet et sur un profil, `/setups`, `questions`, `answers`, `votes`, `/learn/articles`, `/learn/series`, `/learn/industry-links` et `/learn/readings`, `resources`, `projects`, `contribution-needs`, `applications`, `channels`, `channel-messages`, `members`, `/assistant/answers`, `/moderation/*`, `/search`.
- Corps limité à 1 MiB, et à 5 MiB pour publier ou modifier une façon de travailler.
- Les verbes HTTP et schémas sont figés dans `api/openapi.yaml` avant développement parallèle ; l'état de chaque opération est en section 8.
- L'assistant (US-INTEL-001) figure dans `api/openapi.yaml` sous une seule opération, `askAssistant` (`POST /assistant/answers`). L'annuaire des membres (US-CONNECT-001) y est entré par une PR de contrat séparée (PRD 3.2) : `listProfiles` (`GET /profiles`).
- Auth via session cookie sécurisée, protections CSRF pour mutations, autorisation par propriétaire/role **sur serveur**. Codes : 401 non authentifié ; 403 authentifié mais non autorisé sur un objet visible ; 404 si l'existence d'un objet privé ne doit pas fuiter (règle : 403 si l'objet est visible pour l'appelant, 404 sinon). Publier exige un email vérifié (403 `EMAIL_NOT_VERIFIED`).
- Journaliser les tentatives d'accès interdit sans secrets ni données personnelles inutiles.

## 5. Modèle conceptuel et contraintes
| Entité | Invariants à assurer en base |
|---|---|
| user/profile | identifiant unique ; email normalisé unique ; langue et pays validés |
| question/answer | propriétaire obligatoire ; max une réponse acceptée par question ; cycle de publication published/removed ; état de résolution dérivé (open/answered/resolved) |
| vote | unique `(user_id, target_type, target_id)` ; up/down ; auto-vote interdit (403) ; pas de confiance dans les compteurs client |
| resource | source + URL + date de vérification si déclarée ; pays liés |
| project | URL GitHub normalisée ; propriétaire interne ; visibilité public/private |
| contribution_need | projet existant ; état borné ; compétences liées |
| application | unique `(user_id, contribution_need_id)` ; accès restreint ; ré-application seulement après retrait par le candidat |
| content_relation | types source/cible autorisés ; pas de liens pendants |
| project_member, channel, message | une appartenance par personne et par projet ; audience `public`, `members` ou `team` ; texte effacé au retrait |
| setup | auteur obligatoire ; fichiers texte bornés, chemins relatifs uniques ; adresse GitHub jamais ouverte |
| shared_reading | une adresse `https` partagée une seule fois ; appartient à un membre |
| industry_link | titre, adresse, source et date seulement ; 90 jours au plus |
| content_report | un par personne et par contenu ; copie du texte à durée limitée |
| cover | numéro de 0 à 999 ; famille connue, jamais sans numéro |

## 6. PostgreSQL et recherche
- PostgreSQL 18 est l'unique moteur initial ; migrations SQL goose **forward-only** (sans section Down), séquentielles, immuables après merge, avec restauration comme repli ; accès `pgx` + `sqlc` ; transaction pour mutations multi-tables.
- Full-text : `tsvector` alimenté explicitement ou via colonne générée selon vérification SQL ; index GIN ; `websearch_to_tsquery` en configuration `simple` avec `unaccent` (fonction wrapper immuable) ; les contenus dont une étiquette active est nommée par la requête entière suivent les résultats du plein texte (similarité de mot au-dessus de 0,6 sur `tags.slug` : « webhook » trouve « webhooks ») ; `pg_trgm` : quand les deux ne trouvent rien dans un groupe, repli sur les titres et noms qui contiennent un mot proche (similarité de mot au-dessus de 0,6, index trigrammes de la migration 00010, 3 caractères au moins ; une lettre manquante ou en trop est tolérée, deux lettres inversées non) ; `GET /search` seulement, jamais la récupération de l'assistant ; index et plans vérifiés par `EXPLAIN (ANALYZE, BUFFERS)` sur données représentatives.
- Recherche combinée des `questions`, `resources`, `projects` et des articles Learn via requêtes explicitement bornées ; filtres pays, tags, type et langues ; tri stable ; protection contre requêtes coûteuses.
- Français et anglais : stratégies de tokenisation documentées ; aucune promesse de traduction automatique du contenu au P0.

## 7. Sécurité & performance comme critères fonctionnels
- Aucun endpoint sensible sans tests authorization négatifs, validation, rate-limit approprié, contrôle CSRF et journalisation non sensible.
- Aucun snippet utilisateur n'est exécuté ; HTML dangereux neutralisé ; URLs externes validées ; GitHub API à quotas, timeouts, et restrictions anti-SSRF.
- Budgets initiaux *à mesurer et ajuster après baseline* : endpoint lecture P95 <= 300 ms et mutations P95 <= 500 ms dans l'environnement de test défini ; poids JS et octets transférés surveillés. Ce ne sont pas des promesses de SLA.
- SLO de démonstration : santé API, navigation mobile et flux critiques prouvés sur l'environnement de déploiement.

## 8. Traceability map
Ce tableau est la seule carte de traçabilité au niveau des user stories ; [TRACEABILITY.md](spec-kit/TRACEABILITY.md) ne couvre que les domaines, les expériences et les parcours.

| User story | API / module | Test BDD minimum | Gate |
|---|---|---|---|
| US-SOLVE-001 | questions/answers/votes | publication, acceptation, contrôle d'accès | test/quality/security |
| US-DISCOVER-001 | resources/search | filtres pays, sources, recherche | test/quality |
| US-BUILD-001 | projects/applications | candidature unique, lecture privée interdite, besoin fermé puis rouvert, couverture choisie | test/security |
| US-COLLAB-001 (validé, ADR-0017) | équipe, canaux, messages | audience par appelant, 404 pour ce qui est caché, texte effacé à la suppression, appartenance choisie | test/security |
| US-LEARN-001 | learn/articles, learn/series, learn/industry-links, learn/readings ; modules `learn`, `industry`, `readings` | lecture publique, publication authentifiée, 401 sans session, langue d'origine préservée ; « À suivre » vide tant que `INDUSTRY_FEED` est fermé ; adresse jamais ouverte, retirée par son auteur seul | test/security |
| US-LEARN-002 (validé, PRD 3.2) | questions (`links[]` vers l'article), learn/articles par code de thème, questions par tag | question liée à l'article, invitation à se connecter sans session, fil par thème sans brouillon ni contenu retiré | test/e2e |
| US-IDENTITY-001 | sessions/profiles/relations, `/me/export`, `/me/deletion`, modération | champs privés au départ, effacement rejouable, export sans donnée d'autrui, choix des cookies ; connexion, langue, liens ; visibilité du profil par appelant, 404 identique à un profil inconnu, signature visible, jamais d'e-mail (extension PRD 3.2) | test/security |
| US-CONNECT-001 (validé, PRD 3.2 et 3.4 ; ADR-0023 proposé) | annuaire, `listProfiles` (`GET /profiles`) ; `/setups`, module `setups` | façon de travailler lisible quand le profil l'est, secret refusé sans le répéter, modifiée par son auteur seul ; liste par appelant selon les visibilités, filtres sur champs visibles, jamais d'e-mail, état vide, `limit=51` → 422, 429 | test/security |
| US-INTEL-001 (validé, PRD 3.2 ; ADR-0012) | `askAssistant` (`POST /assistant/answers`), `assistant`, search | réponse sourcée avec « Comment vérifier », refus `no_source` sans appel au fournisseur, citation d'un passage non retrouvé refusée, injection ignorée, aucun contenu privé, retiré, brouillon ou archivé, aucune donnée personnelle envoyée, étiquette IA sans ligne `answers` ni `votes`, 401, 403 `EMAIL_NOT_VERIFIED`, 403 CSRF, 422, 429 à la 11e question de l'heure ou au 4e appel d'un membre au fournisseur, 503 (désactivé, fournisseur en échec, garde globale épuisée) ; jeu d'évaluation G1 à G17 (adaptateur factice) | test/security/évaluation |
| US-ACCESS-001 | frontend/infra | mobile + réseau simulé ; liste gardée pendant un changement de filtre ; cartes ou liste | perf/accessibility |

Au 2026-12-23, `api/openapi.yaml` compte 97 opérations : 60 `x-priority: P0` et 37 `x-priority: P1`. 93 sont servies ; les quatre autres, P1, répondent 501 : `listResourceReviews`, `createResourceReview`, `getLessonProgress` et `putLessonProgress` (`scripts/unimplemented-routes.txt`). Le champ `x-spec` de chaque opération nomme sa user story. Le suivi est dans [TODO.md](../TODO.md).

## 9. Références normatives
`api/openapi.yaml` (accepté), `docs/spec-kit/DATABASE_DESIGN.md` (modèle accepté) et les ADR acceptés (voir l'[index des ADR](decisions/README.md)) sont normatifs. Les migrations `00001` à `00010` de `db/migrations` et le code généré depuis `api/openapi.yaml` existent depuis le bootstrap B0 (PR #24) ; les migrations `00011` à `00026` et le code applicatif des tranches livrées ont depuis été fusionnés (suivi dans [TODO.md](../TODO.md)), et les seeds de démo de `db/seeds/` aussi (PR #215). Ce document ne présume aucun statut d'exécution des gates G1 à G7.
