<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/brand/tiseo-logo-white.png"><img src="docs/brand/tiseo-logo.png" alt="Tiseo" height="72"></picture>
</p>

<h1 align="center">Tiseo</h1>

<p align="center"><strong>Des projets open source, des solutions et des développeurs, depuis l'Afrique.</strong></p>

<p align="center">
  <a href="https://github.com/Y4NN777/Tiseo/actions/workflows/quality.yml?query=branch%3Adevelop"><img src="https://github.com/Y4NN777/Tiseo/actions/workflows/quality.yml/badge.svg?branch=develop" alt="Contrôles qualité sur develop"></a>
</p>

Tiseo réunit au même endroit les projets open source africains, les réponses aux problèmes techniques, les API et outils du continent, et les personnes qui les construisent. La plateforme s'adresse à tous les métiers du développement : IA, données, blockchain, web, mobile, embarqué, sécurité et infrastructure.

Elle est née au Burkina Faso, s'ouvre à l'Afrique de l'Ouest, puis à tout le continent. L'interface existe en français et en anglais.

## Sommaire

- [Ce qu'on y fait](#ce-quon-y-fait)
- [Principes](#principes)
- [État du projet](#état-du-projet)
- [Démarrage rapide](#démarrage-rapide)
- [Architecture](#architecture)
- [Qualité et sécurité](#qualité-et-sécurité)
- [Documentation](#documentation)
- [Contribuer](#contribuer)
- [Licence](#licence)

## Ce qu'on y fait

| Espace | Usage |
| --- | --- |
| **Projets** | Présenter un projet open source, dire de quelle aide il a besoin, recevoir des candidatures et échanger dans les canaux de l'équipe. |
| **Résoudre** | Décrire un problème, comparer les réponses, marquer celle qui a débloqué la situation. |
| **Découvrir** | Trouver des API, SDK et outils africains, avec leurs pays, leurs sources et leur date de mise à jour. |
| **Apprendre** | Lire et publier des articles pour comprendre, mettre en œuvre ou expérimenter. |
| **Connect** | Trouver des développeurs par pays, langue et compétence, et voir comment ils travaillent : agents, skills, règles et étapes. |

Une seule recherche couvre les projets, les questions, le catalogue et les articles.

## Principes

- **Vie privée d'abord.** Un pseudonyme suffit pour participer. Chacun choisit ce que son profil montre et peut télécharger ses données.
- **Des contenus vérifiables.** Les fiches du catalogue citent leurs sources, et l'assistant répond uniquement à partir des contenus publiés.
- **Lecture ouverte.** Les contenus publics se lisent sans compte.
- **Le contenu reste celui de son auteur.** Changer la langue de l'interface ne traduit ni ne modifie un texte publié.

## État du projet

Tiseo, d'abord appelé 226os, est en développement actif sur la branche `develop`. La version décrite ici n'est pas encore en ligne. Le suivi est dans [TODO.md](TODO.md) ; la section S18 liste ce qu'il reste avant l'ouverture. Le plan d'origine est dans [ROADMAP.md](ROADMAP.md).

Trois fonctions sont écrites mais désactivées par défaut : l'assistant, le fil d'actualité technique et la suppression du compte.

## Démarrage rapide

**Prérequis :** Go, Node et pnpm (versions fixées dans [go.mod](go.mod) et [package.json](package.json)), Docker avec Compose, Git, Python 3, `sops` et `age`.

```sh
git clone https://github.com/Y4NN777/Tiseo.git && cd Tiseo
make doctor                        # vérifie les outils, sans rien modifier
make setup                         # installe les dépendances verrouillées
scripts/secrets.sh keygen          # une fois : crée votre clé age, affiche la clé publique
# ajoutez cette clé publique à secrets/local-dev.recipients
scripts/secrets.sh init local-dev  # une fois : génère les secrets locaux s'ils n'existent pas
make up-local-dev                  # construit, applique les migrations et démarre
APP_ENV=local-dev make seed        # facultatif : charge les données de démonstration
```

| Service local | Adresse |
| --- | --- |
| Application | `http://127.0.0.1:8088` |
| Mailpit, pour lire les e-mails envoyés | `http://127.0.0.1:8025` |

`make down-local-dev` arrête tout et garde les données. `make help` liste les autres commandes. Les secrets sont expliqués dans [secrets/README.md](secrets/README.md).

## Architecture

Un monolithe Go modulaire expose une API REST, décrite par un contrat OpenAPI et utilisée par une application React. PostgreSQL est la source de vérité et le moteur de recherche.

| Couche | Technologies |
| --- | --- |
| API | Go, Chi, pgx, sqlc |
| Contrat | OpenAPI ([api/openapi.yaml](api/openapi.yaml)), types Go et TypeScript générés |
| Web | React 19, TypeScript, Vite, TanStack, Astryx |
| Données | PostgreSQL 18, migrations goose, recherche plein texte et `pg_trgm` |
| Exécution | Docker Compose, Traefik |

```text
api/          contrat OpenAPI
db/           migrations, requêtes SQL et données de démonstration
deploy/       configuration des environnements
docs/         produit, architecture, décisions et exploitation
mk/           cibles Make
scripts/      contrôles, déploiement et gestion des secrets
src/api/      serveur Go, un module par domaine
src/web/      application React
```

Pour aller plus loin : [architecture détaillée](docs/architecture/ARCHITECTURE.md) et [décisions d'architecture](docs/decisions/README.md).

## Qualité et sécurité

Chaque pull request passe les mêmes contrôles automatiques, sans IA. `make quality` les lance en local.

- **Code :** format, analyse statique, types et code généré à jour.
- **Tests :** 100 % des instructions Go du projet couvertes, plus de 70 % côté web, intégration sur une vraie base PostgreSQL.
- **Contrat et accès :** réponses comparées au contrat OpenAPI, refus d'accès testés sur les routes protégées.
- **Sécurité :** dépendances, images Docker, secrets et code analysés. Les secrets du dépôt sont chiffrés avec SOPS et age.

Les tests de bout en bout se lancent à part, contre un site déployé. Les tests de performance ne sont pas encore en place. Le détail est dans [docs/TEST.md](docs/TEST.md).

## Documentation

| Document | Contenu |
| --- | --- |
| [PRD](docs/PRD.md) | Vision, domaines et priorités |
| [SPEC](docs/SPEC.md) | Récits utilisateur et critères d'acceptation |
| [DEV](docs/DEV.md) | Organisation du code et commandes |
| [RULES](docs/RULES.md) | Règles de code et de conception |
| [DESIGN](DESIGN.md) | Direction visuelle et composants |
| [SHIP](docs/SHIP.md) | Déploiement, vérification et retour arrière |
| [Modération](docs/runbooks/moderation.md) | Traitement des signalements |

## Contribuer

Les contributions sont bienvenues. Lisez [CONTRIBUTING.md](CONTRIBUTING.md) et le [workflow Git](docs/GIT_WORKFLOW.md) avant votre première branche. Les pull requests visent `develop` ; une personne les fusionne quand les contrôles sont verts.

## Licence

Le code est publié sous licence [Apache 2.0](LICENSE), avec ses mentions dans [NOTICE](NOTICE). Les dépendances gardent leurs propres licences, listées dans [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Les sources d'inspiration sont citées dans les [références](docs/research/REFERENCES.md#déclaration-doriginalité), et l'aide de l'IA est déclarée dans [AI_USAGE.md](AI_USAGE.md).
