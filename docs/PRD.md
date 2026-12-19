# Tiseo — Product Requirements Document

**Version :** 3.4 (amendement 3.4 du 2026-12-19 ; amendement 3.3 approuvé le 2026-11-15 ; amendement 3.2 approuvé le 2026-11-12 ; version 3.1 approuvée le 2026-11-11). **Statut :** périmètre produit approuvé, plan de réalisation adaptable. **Date :** 2026-12-19.  
**Équipe :** 7's (4 membres, inscrits à CADEV ; voir la section 12). **Produit :** Tiseo. **Domaine :** tiseo.tech (DNS à créer ; 226os.tech reste et redirigera ; le produit n'est pas encore ouvert au public, voir [TODO.md](../TODO.md), section S18).

## Amendement 3.4 — Tiseo, les projets d'abord, la façon de travailler d'une personne

**Date :** 2026-12-19. **Version :** 3.3 → 3.4. **Statut :** ACCEPTÉ par le propriétaire du dépôt (`Y4NN777`) le 2026-12-19, sauf la règle de visibilité de [ADR-0023](decisions/0023-how-a-member-works.md), encore proposée. Les neuf domaines restent ; l'ordre de présentation et les ajouts ci-dessous changent.

- **Nom.** Le produit s'appelle **Tiseo**. Le nom précédent était trop proche d'une marque existante, et celui d'un pays pouvait laisser croire que les autres n'étaient pas concernés. Le dépôt, le module Go, les images, les cookies et le domaine (`tiseo.tech`) suivent ; deux noms de serveur restent ([DEV](DEV.md), section 8). La recherche d'antériorité sur « Tiseo » reste à faire avant toute annonce.
- **Les projets d'abord.** « Projets » (domaine Build) passe en tête du menu, de l'accueil et de la page publique, devant Résoudre, Découvrir, Apprendre et Connect. Cet ordre remplace la mise en avant d'Apprendre et de Connect de l'amendement 3.2. Raison : un projet montre ce qui se construit et donne une action immédiate, proposer son aide.
- **Tous les métiers du développement.** IA, données, blockchain, web, mobile, embarqué, sécurité et infrastructure ont les mêmes sujets connus et les mêmes exemples. Aucun métier ne sert d'exemple unique.
- **La façon de travailler fait partie d'une personne** (Connect, P1). Un membre publie ses agents, skills, règles et étapes : une adresse GitHub, un dossier, un zip ou un texte. Elle est sur son profil et dans Connect, pas dans une rubrique à part. Le serveur garde du texte, n'ouvre et n'exécute rien, et refuse un fichier qui semble contenir un secret. L'auteur la modifie et la retire ; un lecteur parcourt ses fichiers et les télécharge.
- **Un pseudonyme suffit.** Le vrai nom n'est jamais demandé. Les champs d'un nouveau profil sont privés tant que la personne ne les ouvre pas. Une personne sans compte n'apparaît que par son pseudo GitHub public ([ADR-0018](decisions/0018-no-real-name-without-an-account.md)). Chacun télécharge ses données, et peut supprimer son compte là où la fonction est activée ([ADR-0019](decisions/0019-account-deletion-and-data-download.md)).
- **« À suivre »** (Apprendre, P1, [ADR-0020](decisions/0020-industry-feed.md)). Trois parties distinctes : des liens automatiques vers des sources sous licence ouverte, désactivés par défaut ; des lectures que les membres recommandent avec leurs mots ; « Où s'informer », une liste tenue à la main. Le texte d'un article extérieur n'est jamais copié.
- **Couvertures.** L'auteur d'un projet, d'un article ou d'une façon de travailler choisit la couverture tissée et sa couleur. Sans choix, la page la tisse à partir du titre et des sujets. Aucune image n'est téléversée.
- **Vocabulaire d'Apprendre.** Un article sert à **Comprendre**, **Mettre en œuvre** ou **Expérimenter**. Une série est faite d'articles **à suivre dans l'ordre**. Les mots « tutoriel », « formation » et « leçon » quittent l'interface et les sections vivantes de ce document.
- **Rien n'est annoncé avant d'exister.** Les parcours non construits ne sont plus affichés « bientôt » : ils restent dans ce document et dans la feuille de route.

**Impact documentaire :** SPEC (US-CONNECT-001, US-LEARN-001, US-BUILD-001), ARCHITECTURE, API_CONTRACT, AUTHORIZATION_MATRIX, DATABASE_DESIGN, DESIGN, README, TODO (S14, S18).

## Amendement 3.3 — Positionnement : né au Burkina Faso

**Date :** 2026-11-15. **Version :** 3.2 → 3.3. **Statut :** APPROUVÉ par le propriétaire du dépôt (`Y4NN777`) le 2026-11-15, décision consignée dans le journal des décisions de [ROADMAP.md](../ROADMAP.md) (section 14). Ce changement porte sur le positionnement seulement : le périmètre, les piliers, le modèle de données et l'interface FR/EN ne changent pas.

- **Positionnement : né au Burkina Faso, ouvert à l'Afrique de l'Ouest, puis à tout le continent.** Il remplace « l'Afrique de l'Ouest d'abord, puis toute l'Afrique » de l'amendement 3.2. 226 est l'indicatif du Burkina Faso : Tiseo vise d'abord à devenir la référence des développeurs, ingénieurs et techies burkinabè, puis à s'étendre dans la sous-région par des partenariats (communautés tech, hubs, écoles), puis à l'Afrique.
- **Trois cercles.** Le cœur, le Burkina Faso : les membres, les solutions faites au Burkina (paiement mobile, agritech, services publics numériques) et le contenu de lancement. La sous-région : chaque partenariat apporte une communauté, du contenu et des solutions. L'Afrique : l'horizon.
- **Ce qui ne change pas dans le produit.** La plateforme reste ouverte à tous ; la région « Afrique de l'Ouest » (16 pays, `TODO.md` S7) est un choix en un clic dans Découvrir, qui montre tous les pays par défaut (maquette validée le 2026-12-19, pour que personne ne se sente exclu). L'ordre Burkina, sous-région, Afrique guide le contenu de lancement, l'effort communautaire et les partenariats, pas l'accès.
- **Mesure.** La première question est : un développeur burkinabè trouve-t-il sur Tiseo une réponse, une API ou un projet qu'il ne trouvait pas ailleurs ?

**Impact documentaire :** README, ROADMAP (journal des décisions), TODO (S7), `docs/research/REFERENCES.md`. Les textes de positionnement de l'interface (accueil et Découvrir, FR et EN) suivent dans une pull request web.

## Amendement 3.2 — Apprendre et Connect mis en avant, assistant sourcé au P0

**Date :** 2026-11-12. **Version :** 3.1 → 3.2. **Statut :** APPROUVÉ par le propriétaire du dépôt (`Y4NN777`) le 2026-11-12, décision consignée dans le journal des décisions de [ROADMAP.md](../ROADMAP.md) (section 14). Comme 3.1, c'est un changement de périmètre au sens de la règle de traçabilité ci-dessous, consigné sans réécrire l'historique. Rien n'est supprimé ni rétrogradé : les neuf domaines et les quatre expériences différenciantes restent, et seuls les changements ci-dessous sont des changements de priorité.

- **Apprendre et Connect mis en avant** (navigation, accueil, textes), sans retirer ni rétrograder Solve, Discover et Build. L'amendement 3.2 est approuvé (H16, 2026-11-12) ; la question de mettre fin au « poids égal » de l'amendement 3.1 (ROADMAP O7) reste ouverte. Le libellé français définitif de « Learn & Grow » est à fixer par le propriétaire ; d'ici là, le libellé reste « Apprendre ».
- **Assistant IA sourcé : de P2 à P0** (section 5.8). Il répond uniquement à partir des contenus publiés et cite ses sources. Le détail du fournisseur, des quotas et des conditions de l'offre est dans [ADR-0011](decisions/0011-ai-assistant-provider.md). Il est intégré (S9, 2026-11-14) et reste désactivé par configuration (`AI_ENABLED`) dans chaque environnement tant que le propriétaire ne l'active pas.
- **Connect au P0, minimal et réel** (section 5.5) : annuaire des membres en lecture seule, avec un réglage de visibilité du profil dans Identity (section 5.4). Le reste de Connect reste P1 ou P2, affiché « bientôt ».
- **Apprendre** (section 5.9) : thèmes réorientés vers le développement à l'ère des agents IA, bouton « Poser une question sur cette leçon » et fils par thème ; salons en direct conditionnels au point d'étape du samedi 2026-11-14 à 12:00 GMT. Le détail des thèmes et des catégories est dans la SPEC et dans [DATABASE_DESIGN.md](spec-kit/DATABASE_DESIGN.md).
- **Contenu original, sans contenu tiers.** En production, le contenu est créé par les comptes réels de l'équipe. Les données de démonstration existent en `local-dev` et en préproduction (`staging-test`), jamais en production ; en préproduction, l'annuaire Connect ne liste pas les comptes de démonstration. La série gratuite publique (US-LEARN-001) est une courte série originale, chargée une seule fois par un script revu en PR et lancé par le propriétaire.
- **Positionnement : l'Afrique de l'Ouest d'abord, puis toute l'Afrique.** Ce libellé remplace « plateforme panafricaine » ; l'ouverture panafricaine vient ensuite. Le modèle de données et l'interface FR/EN ne changent pas ; la région est une constante côté interface (la liste des 16 pays est DÉCIDÉE dans `TODO.md`, S7 ; les propositions d'interface y restent au statut PROPOSÉ). 226os se lit « 226 Open Stack » ; 226 est l'indicatif téléphonique du Burkina Faso.
- **Équipe et calendrier.** Quatre personnes inscrites à CADEV. Soumission avant le 2026-11-15 à 17:00 GMT ; vote du 2026-11-15 18:00 au 2026-11-16 23:59 GMT.

**Impact documentaire :** SPEC (US-INTEL-001, US-CONNECT-001, US-LEARN-002, extension de US-IDENTITY-001), DATABASE_DESIGN, README, ROADMAP et TODO. Les opérations de l'annuaire et de l'assistant entrent dans `api/openapi.yaml` par des PR de contrat séparées.

## Amendement 3.1 — Pilier Apprendre (Learn)

**Date :** 2026-11-11 · **Version :** 3.0 → 3.1 · **Approbation :** décision explicite du propriétaire du dépôt (`Y4NN777`), donnée le 2026-11-11. Changement de périmètre au sens de la règle de traçabilité ci-dessous, consigné sans réécrire l'historique.

**Décision :** le contenu d'apprentissage devient un pilier public pleinement visible, de poids égal aux autres : articles, tutoriels et formations, dont des **formations gratuites à l'IA que le fondateur donne personnellement à travers ses articles et ses tutoriels**. Chaque membre est **invité à publier les siens**. Piliers publics : Questions · API & outils · Projets open source · Apprendre (EN « Learn »).

**Structure :** Learn (identifiant `LEARN`) est un **neuvième domaine**, section 5.9. Les contenus d'apprentissage cessent d'être une ligne « articles » du domaine Solve (la mention « articles » en P1 sous Solve de la version 3.0 est remplacée) ; questions/réponses, snippets, votes et revue de code restent dans Solve.

**Priorités :** la répartition P0/P1/P2 de la section 5.9 est **validée par le propriétaire le 2026-11-11**. Une publication sans session est refusée avec 401 ; un refus pour un membre authentifié non autorisé reste 403. Les quatre expériences différenciantes sont inchangées. **Impact documentaire :** SPEC (US-LEARN-001), TRACEABILITY (DOM-LEARN), TASKS, README.

## Objet et séparation des responsabilités
Ce document est la **source de vérité du QUOI et du POURQUOI**. Il ne prescrit ni l'implémentation détaillée ni les commandes d'outillage. Les domaines P1/P2 demeurent dans le produit ; une priorité est un ordre de livraison, jamais une suppression. **Aucune nouvelle fonctionnalité n'est ajoutée par ce découpage** ; les amendements 3.1, 3.2 et 3.4 ci-dessus sont les seules extensions de périmètre, avec accord humain explicite.

Documents liés : [SPEC](SPEC.md) (comportements et contrats), [DEV](DEV.md) (mise en œuvre), [TEST](TEST.md) (preuves), [SHIP](SHIP.md) (mise en production), [RULES](RULES.md) (normes), [AGENTS](../AGENTS.md) (orchestration).

## 1. Résumé exécutif

Tiseo est une plateforme construite pour et par les développeurs, née au Burkina Faso, qui s'ouvre à l'Afrique de l'Ouest puis à toute l'Afrique (amendement 3.3). Elle réunit l'entraide technique, les connaissances vérifiables, la découverte d'API/SDK et de services locaux, les projets open source, la collaboration et les opportunités de carrière dans un écosystème commun. Elle vise à franchir les barrières géographiques, linguistiques et de connectivité.

**Positionnement :** « L'écosystème où les développeurs africains partagent leurs connaissances, résolvent leurs défis et construisent ensemble. »

**Différence recherchée :** relier une question technique à une réponse expliquée et sourcée, à des ressources pertinentes, puis à un projet ou une opportunité de collaboration, et à des articles qui permettent de comprendre, de mettre en œuvre et d'expérimenter. Tiseo n'est ni un clone de Stack Overflow, ni un simple annuaire open source.

**Référence de marché :** 225os (`https://www.225os.com/`) est une inspiration en matière de découverte de projets et d'identité communautaire ; Tiseo ne doit pas en reproduire le produit ni le code.

## 2. Problèmes utilisateurs et objectifs

### Problèmes

1. Les connaissances techniques sont dispersées entre forums, dépôts, messageries et réseaux sociaux ; les solutions manquent souvent de contexte vérifiable.
2. Les API et outils utiles dans les pays africains sont difficiles à découvrir, comparer et intégrer, particulièrement quand leur documentation est incomplète.
3. Les mainteneurs open source et porteurs de projets peinent à trouver des contributeurs et à rendre leur travail visible.
4. Les développeurs juniors trouvent difficilement mentorat, feedback sur leurs travaux et opportunités adaptées.
5. Les échanges transfrontaliers restent limités par la langue et les contraintes réseau.

### Objectifs produit

- Résoudre et capitaliser des problèmes techniques.
- Apprendre et transmettre : articles pour comprendre, mettre en œuvre ou expérimenter, dont des séries gratuites à suivre dans l'ordre, ouverts à la publication par tous les membres.
- Rendre visibles et exploitables des ressources et projets africains.
- Permettre la collaboration et la contribution open source.
- Connecter personnes, connaissances, outils et opportunités.
- Proposer une expérience mobile, bilingue et économe en données.
- Favoriser des réponses accompagnées de preuves, sources et contexte.

### Indicateurs à suivre

Pour CADEV : parcours de démonstration fonctionnels, disponibilité HTTPS, aucun incident bloquant P0, utilisabilité sur mobile, preuve d'utilisation de Datacloud, traçabilité du code et des licences. Après lancement : taux de résolution des questions, ressources consultées et maintenues, besoins de contribution pourvus, candidatures à des projets, engagement des membres, participation FR/EN et performances en débit réduit. Ne pas inventer d'objectifs chiffrés d'adoption sans référence initiale.

## 3. Publics cibles

| Public | Besoin principal |
|---|---|
| Développeur débutant / étudiant | Comprendre les erreurs, apprendre, partager ses questions, recevoir un retour |
| Développeur expérimenté | Transmettre des réponses fiables, publier des outils, contribuer et faire de la revue de code |
| Mainteneur open source | Présenter un dépôt, identifier des compétences et trouver des contributeurs |
| Intégrateur d'API locales | Identifier fournisseurs, pays, documentation, SDK et limites d'intégration |
| Porteur de projet / cofondateur | Présenter une initiative et recruter des collaborateurs |
| Mentor / recruteur | Découvrir des profils, contributions et opportunités d'accompagnement |

## 4. Principes produit

- **Un seul écosystème connecté :** Solve, Discover, Build et les autres piliers partagent identité, recherche, tags, profils et liens contextuels.
- **L'utilité avant la quantité :** chaque capacité doit résoudre un problème réel et démontrable.
- **Evidence-based :** conserver les références, versions, contexte d'exécution et dates de mise à jour lorsque pertinentes.
- **Open source & attribution :** favoriser la contribution sans présenter des travaux tiers comme originaux.
- **Africa-first, not Africa-only :** contexte africain fort, accès possible au-delà des frontières, identité Tiseo conservée.
- **Mobile-first, FR/EN, faible bande passante :** expériences utilisables dans des conditions réelles.
- **Sécurité et modération intégrées :** protections de base dès la première livraison.

## 5. Périmètre fonctionnel complet : neuf domaines, quatre piliers publics

### 5.1 SOLVE — Entraide technique et connaissances

**Fonctionnalités conservées :**
- Questions et réponses de type Q&A ; publication, modification et consultation.
- Markdown, blocs de code et coloration syntaxique ; extraits réutilisables.
- Votes, réponse acceptée, réputation et badges.
- Revue de code collaborative.
- Retours d'expérience (les articles et les séries relèvent du domaine LEARN, section 5.9, depuis l'amendement 3.1).
- Recherche par mots-clés, langage, technologie, difficulté, tags et statut.
- Discussions thématiques et liens vers ressources/projets.
- Contexte technique : langage, version, environnement, erreurs, description des tentatives.
- Solutions documentées avec sources, contexte et confirmations lorsque disponibles.

**Parcours minimal :** A pose une question avec un snippet ; B répond ; A accepte ; C retrouve la réponse via la recherche et suit le lien vers une ressource ou un projet lié.

**Priorités de réalisation :** P0 questions/réponses, snippets, tags, votes, réponse acceptée, recherche et liens contextuels ; P1 réputation, badges et discussions plus riches (la ligne « articles » en P1 de la version 3.0 est remplacée par l'amendement 3.1) ; P2 revue de code avancée.

### 5.2 DISCOVER — African API & Developer Tools Hub

**Fonctionnalités conservées :**
- Catalogue d'API, SDK, bibliothèques et outils africains ou utiles au contexte africain.
- Catégories : paiement/Mobile Money, SMS, identité/KYC, fintech, logistique et autres catégories utiles.
- Fiches fournisseurs, pays couverts, capacités, liens de documentation et SDK.
- Exemples d'intégration/code et informations de version.
- Recherche et filtres par pays, catégorie, langage et fournisseur.
- Comparaison de fournisseurs par couverture et capacités techniques.
- Avis/retours communautaires, signalement d'informations obsolètes ou d'API non fonctionnelles.
- Sources vérifiables, date de dernière vérification et liens vers discussions Solve.

**Parcours minimal :** filtrer les solutions de paiement pour un pays ; ouvrir une fiche documentée ; consulter un exemple ; accéder aux questions techniques liées.

**Priorités :** P0 catalogue, filtres, fiches sourcées et liens ; P1 comparaison et feedback ; P2 vérifications automatisées et exemples exécutables.

### 5.3 BUILD — Open Source & Project Collaboration

**Fonctionnalités conservées (centrales, non optionnelles pour la vision) :**
- Annuaire de projets open source africains et import/référencement de dépôts GitHub publics.
- Publication de projets, idées et initiatives en cours.
- Description, technologies, objectifs, état et liens vers le code/documentation.
- Recherche de contributeurs **et de cofondateurs** par rôle, compétence et niveau.
- Publication de besoins concrets de contribution.
- Candidatures, manifestations d'intérêt et état des demandes.
- Visibilité des contributions communautaires et des profils associés.
- Liens entre projets, problèmes Solve et ressources Discover.
- Découverte de projets par pays, technologies et centres d'intérêt.
- Équipe et canaux d'un projet, chaque canal avec l'audience choisie par son propriétaire (ajouté, [ADR-0017](decisions/0017-project-teams-channels-audiences.md)).
- Couverture choisie par l'auteur du projet (ajouté, 3.4).

**Parcours minimal :** A importe un dépôt public, publie un besoin « Go/backend » ; B découvre le projet, consulte le profil et manifeste son intérêt ; A peut voir la demande. Une question Solve ou fiche d'API peut être associée au projet.

**Priorités :** P0 publication/import par URL GitHub, fiche projet, besoin de contributeurs, demande de collaboration et relation inter-domaines ; P1 gestion plus riche des candidatures/contributions ; P2 synchronisation GitHub avancée et matching élaboré.

### 5.4 IDENTITY & COMMUNITY — Profils et vie communautaire

**Fonctionnalités conservées :**
- Profils : pseudonyme, nom affiché facultatif, bio, pays, langues, technologies/compétences, GitHub, portfolio ; chaque champ a son audience, privée au départ (3.4).
- Téléchargement de ses données et suppression de son compte (ajouté, 3.4).
- Réputation, badges et contributions visibles.
- Découverte de membres selon compétences, intérêts et pays.
- Communautés/espaces par pays, technologies et centres d'intérêt.
- Fil d'activité, publications et échanges thématiques.

**Priorités :** P0 création de compte, connexion et profils minimaux utilisables dans tous les parcours ; P1 activité, réputation et découverte enrichie ; P2 espaces communautaires complets.

### 5.5 CONNECT — Mentorat et développement de carrière

**Fonctionnalités conservées :**
- Demandes/offres de mentorat et mise en relation juniors/seniors.
- Relecture de CV et portfolios.
- Préparation aux entretiens techniques.
- Offres de stages, emplois et missions à distance.
- Parcours d'apprentissage, groupes d'étude et sessions communautaires de programmation.
- Annuaire des membres en lecture seule, filtrable par pays, langue et compétence (ajouté, 3.2).
- Façon de travailler d'un membre : agents, skills, règles, étapes et fichiers, à parcourir et à reprendre (ajouté, 3.4).

**Priorités de réalisation :** conserver les parcours et entités dans la roadmap ; ne pas annoncer de mise en relation complète en CADEV si elle n'est pas réellement fonctionnelle. Un pilote est envisageable après validation du cœur de l'application. Amendement 3.2 (approuvé) : P0 annuaire en lecture seule, sans jamais exposer l'adresse e-mail ni un champ non visible pour l'appelant ; règles détaillées dans la SPEC (US-CONNECT-001). Les autres parcours (mentorat, relecture de CV, entretiens, offres, groupes d'étude, espaces communautaires) restent P1 ou P2 et ne sont pas annoncés dans l'interface (3.4). Les permanences sont un processus d'équipe, pas une fonctionnalité.

### 5.6 LANGUAGE — Collaboration panafricaine multilingue

**Fonctionnalités conservées :**
- Interface bilingue français/anglais.
- Publication dans la langue choisie et conservation du texte original.
- Traduction assistée des discussions, clairement indiquée.
- Recherche translingue et découverte de contenus indépendamment de la langue.
- Possibilité de collaboration entre personnes de pays différents, en privilégiant compétences et intérêts.

**Priorités :** P0 interface FR/EN ; P1 traduction assistée des contenus ; P2 recherche translingue/recommandations enrichies. Ne pas confondre UI traduite et contenus traduits.

### 5.7 ACCESS — Accessibilité et connectivité

**Fonctionnalités conservées :**
- Mobile-first et responsive.
- Mode faible consommation de données ; réduction des médias et chargement progressif.
- Mise en cache pertinente, optimisation des ressources et images.
- Brouillons hors connexion et fonctionnement dégradé en réseau instable.
- Navigation accessible, états de chargement, erreurs et parcours clavier.

**Priorités :** P0 design responsive et optimisations réseau mesurées ; P1 mode léger explicite/cache amélioré ; P2 brouillons offline et mode dégradé avancé.

### 5.8 INTELLIGENCE — Assistance et découverte contextuelles

**Fonctionnalités conservées :**
- Recherche sémantique de solutions techniques.
- Suggestions de questions similaires et de ressources associées.
- Recommandations de projets selon compétences.
- Aide à la formulation des questions.
- Résumés de longues discussions.
- Suggestions d'API liées au problème.
- Assistance IA avec citations/références aux sources.
- Mode pédagogique « indice d'abord » et demande de la tentative de l'apprenant avant la réponse (ajouté, 3.2).

**Priorités :** P0 recherche textuelle et liens contextuels déterministes ; P1 suggestions simples, mode « indice d'abord » et demande de la tentative (3.2) ; P2 recherche sémantique et résumés. **Amendement 3.2 (approuvé) :** l'assistant contextuel sourcé passe de P2 à **P0**. Il répond uniquement à partir des contenus publiés et cite ses sources, refuse sans source, ne promet aucune garantie sur une API ni sur la vérification d'une solution, termine par « Comment vérifier », est étiqueté IA (ni votable, ni acceptable comme réponse), n'envoie au fournisseur que la question et des contenus publics, et est limité en débit ; les règles complètes sont dans la SPEC (US-INTEL-001) et le choix du fournisseur dans [ADR-0011](decisions/0011-ai-assistant-provider.md). L'IA ne doit pas inventer des garanties sur une API ou la vérification d'une solution.

### 5.9 LEARN — Apprendre : comprendre, mettre en œuvre, expérimenter

Pilier public de même poids que Questions, API & outils et Projets open source (amendement 3.1). Libellé FR « Apprendre », EN « Learn ». L'ordre de présentation des piliers est celui de l'amendement 3.4.

**Fonctionnalités :**
- Articles de trois sortes, Comprendre, Mettre en œuvre et Expérimenter : Markdown, blocs de code, tags, niveau et langue ; consultation publique.
- Séries gratuites d'articles du fondateur, à suivre dans l'ordre, lisibles publiquement.
- Publication ouverte : chaque membre est invité à publier ses propres articles.
- Liens explicites vers les questions, API/outils et projets concernés, et retour depuis ceux-ci.
- Progression dans une série, mises en avant d'auteurs, formats plus riches.
- « À suivre », lectures partagées par les membres et « Où s'informer » (ajouté, 3.4).
- Certificats et exercices interactifs.
- Thèmes tournés vers le développement à l'ère des agents IA (ajouté, 3.2 ; liste dans la SPEC et DATABASE_DESIGN).
- Question ouverte depuis un article (« Un cas différent chez vous ? ») et fils par thème, sans nouvelle table (ajouté, 3.2).
- Échanges en direct rattachés à une série (ajouté, 3.2 ; non construits, P2 depuis le point d'étape du 2026-11-14).

**Parcours minimal :** un visiteur lit un article, suit une série dans l'ordre, puis ouvre la question ou le projet lié ; un membre publie son propre article.

**Priorités de réalisation (validées par le propriétaire le 2026-11-11) :** P0 lire et publier des articles (Markdown, code, tags, niveau, langue) avec liens vers questions/API/projets, et série gratuite lisible publiquement ; P1 progression dans une série, mises en avant d'auteurs, formats plus riches ; P2 certificats, exercices interactifs. Le contenu original reste identifiable selon sa langue (FR/EN), sans traduction automatique implicite.
Ajouts de l'amendement 3.2 (approuvé) au P0 : thèmes réorientés, question ouverte depuis un article et fils par thème. Le texte d'un contenu tiers n'est jamais importé.

## 6. Quatre expériences différenciantes à démontrer ou préparer

1. **African Integration Intelligence** — relier fournisseurs et SDK par pays aux exemples, limitations, sources et retours d'intégration.
2. **Problem-to-Project** — transformer une question en connaissance réutilisable puis en besoin de contribution/projet, avec liens explicites.
3. **Cross-Border Developer Collaboration** — faire découvrir une collaboration selon les compétences au-delà des langues et pays ; UI bilingue dès le début et traduction assistée ultérieure.
4. **Evidence-Based Technical Knowledge** — mettre en avant versions, sources, reproductibilité, confirmations et date de mise à jour plutôt que les votes seuls.

Ces expériences résultent des fonctionnalités ci-dessus ; ce ne sont **pas** quatre nouveaux produits à construire. Le partage des connaissances (domaine LEARN) les nourrit : un article s'appuie sur les mêmes sources, versions et liens contextuels.

## 7. Parcours utilisateurs et critères d'acceptation

### A — Poser et résoudre une question

**Étant donné** un utilisateur connecté, **quand** il publie une question avec titre, description et bloc de code, **alors** la question apparaît dans le flux et la recherche ; un autre utilisateur peut répondre et voter ; l'auteur peut accepter une réponse ; les droits de modification sont appliqués côté serveur.

### B — Trouver une API locale

**Étant donné** une fiche sourcée, **quand** l'utilisateur choisit un pays et une catégorie, **alors** il voit les ressources correspondantes, leurs pays supportés et les liens de documentation, sans fausse promesse d'intégration officielle.

### C — Collaborer sur un projet open source

**Étant donné** un projet référencé par URL GitHub, **quand** son responsable publie un besoin de contribution, **alors** un autre membre peut manifester son intérêt et le responsable peut consulter la demande. Une même candidature ne doit pas être créée plusieurs fois accidentellement.

### D — Naviguer entre les domaines

**Étant donné** une question liée à une API et un projet, **quand** un membre consulte l'un de ces contenus, **alors** il peut atteindre les autres sans chercher leur URL à la main.

### E — Participer au-delà des frontières

**Étant donné** deux membres de pays/langues différents, **quand** ils consultent Tiseo, **alors** l'interface peut être affichée en FR ou EN, tandis que le contenu original reste identifiable. Les traductions automatisées ne sont pas implicitement promises pour le MVP.

### F — Réseau limité

**Étant donné** un téléphone et un réseau simulé lent, **quand** les pages principales chargent, **alors** elles restent utilisables, affichent les états d'attente et ne dépendent pas de médias lourds pour accomplir les tâches essentielles.

### G — Apprendre et publier un contenu (VALIDÉ par le propriétaire le 2026-11-11)

**Étant donné** un visiteur, **quand** il ouvre un article ou une série, **alors** il peut le lire sans compte ; **étant donné** un membre connecté, **quand** il publie un article avec titre, contenu Markdown, tags, niveau et langue, **alors** il apparaît dans Apprendre et la recherche, avec ses liens vers questions, API ou projets. Un visiteur non connecté ne peut pas publier.

## 8. Priorisation de livraison CADEV (sans réduction de la vision)

| Domaine | Démonstration CADEV / P0 | Suite prévue (P1/P2) |
|---|---|---|
| Solve | Q&A, snippets, réponse acceptée, votes, recherche | Réputation, discussions et revue de code avancée |
| Learn (validé 2026-11-11) | Lecture et publication d'articles, série gratuite lisible publiquement ; ajouts 3.2 et 3.4 (section 5.9) | Progression dans une série, mises en avant d'auteurs, formats riches ; certificats, exercices et échanges en direct (P2) |
| Discover | Catalogue API/SDK, fiches sourcées, pays, catégories | Comparaison, feedback et vérifications |
| Build | Projets GitHub, besoins, candidatures et liens | Matching et synchronisation avancée |
| Identity & Community | Auth, profils, visibilité du profil (3.2), identité reliée aux contenus | Réputation, fil, communautés, découverte enrichie |
| Connect | Annuaire des membres en lecture seule (3.2) ; façons de travailler (3.4) | Mentorat, carrière, opportunités, groupes d'étude, espaces |
| Language | Interface FR/EN | Traduction des contenus, recherche translingue |
| Access | Responsive et optimisation réseau vérifiable | Cache avancé, brouillons offline |
| Intelligence | Recherche PostgreSQL + liens contextuels ; assistant sourcé P0 (3.2 approuvé, intégré, désactivé par défaut : `AI_ENABLED`) | Suggestions, « indice d'abord » (P1) ; sémantique et résumés (P2) |

**Règle de livraison :** viser des flux complets et fiables plutôt qu'une succession d'écrans non fonctionnels. L'équipe peut augmenter le périmètre selon l'arrivée des renforts sans réécrire ce PRD.

> Numérotation : les sections 9 et 10 n'existent pas. Les sections 11 et 12 gardent leur numéro parce que d'autres documents (ROADMAP, TODO, archives) les citent.

## 11. Écrans et navigation

| Zone | Pages/écrans attendus |
|---|---|
| Explore | Accueil, recherche unifiée (avec le panneau de l'assistant, 3.2), contenus et projets à découvrir |
| Solve | Questions, détail, « Trouver une solution » (avec le panneau de l'assistant, 3.2), réponses |
| Learn | Liste d'articles et de séries, lecture, publier un article, fils par thème, question depuis un article (3.2) ; « À suivre », « Où s'informer » (3.4) |
| Discover | Annuaire d'API/outils, filtres, fiche ressource, liens documentaires |
| Build | Annuaire de projets, détail, publier, besoin de contribution, candidature, canaux, équipe |
| Identity | Inscription, connexion, profil public, paramètres (dont la visibilité du profil, 3.2 ; ses données et son compte, 3.4) |
| Community / Connect | Annuaire des membres au P0 (3.2) ; façons de travailler : lire, publier, modifier (3.4) ; espaces, activité, mentorat et opportunités à réaliser selon la roadmap, sans annonce dans l'interface |

**Navigation (amendement 3.4) :** une seule liste, sur ordinateur comme sur mobile : Accueil, Projets, Résoudre, Découvrir, Apprendre, Connect. Aucune zone n'est retirée ; une zone non construite n'est jamais présentée comme disponible.

Le design system doit être cohérent sur l'ensemble des domaines : navigation partagée, états chargement/erreur/vide, composants de code, tags, pays et technologies, mode mobile et FR/EN.

## 12. Organisation de l'équipe 7's

4 personnes inscrites à CADEV. La répartition par zone de travail et les logins GitHub sont dans [ADR-0008](decisions/0008-team-work-areas-and-ownership.md) et [docs/team/CONTRIBUTORS.md](team/CONTRIBUTORS.md) (logins uniquement : aucun nom réel ni adresse e-mail dans le dépôt). Le propriétaire et responsable du projet est `Y4NN777`. Les chantiers ci-dessous décrivent des responsabilités, non des affectations imposées.

| Chantier | Responsabilités |
|---|---|
| Architecture & Platform | Go, PostgreSQL, recherche, auth, Docker, Traefik, CI/CD |
| Frontend & Experience | React/TanStack, UI, design system, mobile, FR/EN |
| Community & Knowledge | Solve, contenu, réponses, recherche, qualité des parcours |
| Open Source & Collaboration | Build, GitHub, besoins, candidatures, projets |
| Developer Ecosystem | Discover, API Hub, données sourcées, Connect et Intelligence selon priorité |

Renforts éventuels non confirmés. Prévoir owner et reviewer pour chaque domaine, intégration régulière et décisions consignées dans le dépôt.

## Traçabilité produit
Toute user story reçoit un identifiant `US-<DOMAINE>-NNN`, une priorité P0/P1/P2, un scénario BDD et un critère d'acceptation dans [SPEC.md](SPEC.md). Les décisions d'architecture ne changent jamais le périmètre sans un amendement versionné du PRD et un accord humain (exemple : amendement 3.1, pilier Apprendre).

## Non-objectifs de CADEV
Ne pas présenter comme terminés les fonctions P1/P2 non implémentées. Les autres domaines restent visibles dans la roadmap sans écrans factices. Le concours exige un produit original, une démo publique et un déploiement Datacloud : voir [SHIP.md](SHIP.md).
