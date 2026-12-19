# Tiseo — Development Playbook

**Statut :** règles d'exécution approuvées par direction produit · **Voir :** [RULES](RULES.md), [SPEC](SPEC.md), [TEST](TEST.md), [ARCHITECTURE](architecture/ARCHITECTURE.md), [AGENTS](../AGENTS.md)

## 1. Stack et versions
La stack, les frontières et la règle « tout écart passe par un ADR » sont dans [ARCHITECTURE](architecture/ARCHITECTURE.md). Les versions d'outils sont fixées par [ADR-0006](decisions/0006-toolchain-environments-quality-commands.md) et [ADR-0007](decisions/0007-astryx-version-pinning-and-verification.md), dans `go.mod`, `package.json` et `compose.yaml`.

Node : le plancher `engines.node` (`>=24`, vérifié par `make doctor`) et la version épinglée par `.nvmrc` (26, utilisée pour l'image web) diffèrent volontairement. Le plancher dit ce que le code supporte, `.nvmrc` ce que nous exécutons.

## 2. Topologie du dépôt
```text
Tiseo/
├── src/api/{cmd,internal}/        # API Go : cmd/{api,aicheck,mailcheck,healthcheck}, internal/{app,platform} et un dossier par module :
│                                  #   assistant, build, collab, discover, identity, industry, learn, moderation, readings, search, setups, solve
├── src/web/src/{app,api,components,features,i18n,styles,test,theme}/
├── src/web/e2e/                   # suite Playwright, lancée contre un site déployé
├── api/openapi.yaml               # contrat, source des types Go et TypeScript générés
├── db/{migrations,queries,seeds}/ + db/sqlc.yaml
├── deploy/                        # configuration Traefik, réglages publics des environnements (staging.conf, production.conf)
├── compose.yaml                   # profils local-dev, staging-test, production-live
├── Makefile + mk/                 # gates et opérations
├── scripts/                       # appelés par Make et la CI
├── secrets/                       # fichiers chiffrés (SOPS, age), voir secrets/README.md
├── docs/                          # PRD, SPEC, DEV, TEST, SHIP, RULES, architecture, decisions, spec-kit, runbooks, quality, research, team, brand, ai-usage, archive
├── prototypes/html/               # maquettes statiques, hors du produit
├── .github/workflows/
└── DESIGN.md, AGENTS.md, THIRD_PARTY_NOTICES.md, AI_USAGE.md
```

## 3. Cibles Make
`make help` est la source de vérité ; lisez une recette avec `make -n <cible>` avant de la lancer. Ce tableau est un résumé : `make help` liste toutes les cibles.

| Cible | Rôle |
| --- | --- |
| `doctor`, `setup` | vérifier la chaîne d'outils ; installer depuis les lockfiles uniquement |
| `quality` | G1 à G4, toutes les étapes, résumé PASS/FAIL par étape ; définition locale de « fini » |
| `generate`, `lint`, `typecheck`, `docs-check`, `test-harness`, `test-unit`, `coverage` | G1 et G2 ; `lint-*` et `test-integration-*` sont les sous-cibles des groupes CI |
| `test-integration`, `security`, `licenses` | G3 et G4 ; Docker requis pour les deux premières |
| `ci-groups`, `ci-steps`, `ci-<groupe>` | groupes CI, étapes attendues par la tâche `quality`, un groupe lancé en local ([ADR-0010](decisions/0010-ci-parallel-gate-groups.md)) |
| `smoke PROFILE=<profil> [BASE_URL=https://<hôte>]` | fumée post-déploiement en lecture seule : `/healthz` depuis l'extérieur, redirection HTTPS, `/readyz` non routé au bord, `/readyz` dans le conteneur |
| `build` | images `api`, `web`, `migrate` ; empreintes dans `reports/image-digests.txt` |
| `up-local-dev`, `down-local-dev` | profil local ; `up-staging-test` et `down-staging-test` pour la préproduction ; `down-*` garde les volumes |
| `up-production-live`, `down-production-live` | démarrage refusé hors du contexte de livraison documenté ; arrêt sans toucher aux volumes |
| `migrate-up`, `migrate-status`, `migrate-new NAME=<slug>` | migrations goose, en avant seulement ; confirmation et preuve de sauvegarde hors `local-dev` |
| `db-reset` | recrée la base, `APP_ENV=local-dev` uniquement |
| `seed` | fixtures de démo de `db/seeds/` (`provenance = 'demo'`), avec `APP_ENV=local-dev` ou `APP_ENV=staging-test` ; refusé ailleurs, jamais en `production-live` |
| `ai-usage`, `ai-usage-check` | régénérer, puis vérifier le bloc généré de `AI_USAGE.md` |
| `test-e2e` (G5) | suite Playwright contre un site déployé : exige `E2E_BASE_URL`, sinon **NOT RUN** (voir [TEST](TEST.md), section 6 ter) |
| `perf` (G6) | **NOT IMPLEMENTED** ; `quality-full` échoue tant que G6 l'est, ou que `E2E_BASE_URL` manque |

### Scripts lancés à la main

| Commande | Rôle |
| --- | --- |
| `scripts/secrets.sh keygen`, puis `init`, `edit`, `decrypt` ou `rotate <profil>` | clé age et fichiers chiffrés ([secrets/README](../secrets/README.md)) |
| `scripts/worktree.sh new <type/domaine/nom>`, puis `done <type/domaine/nom>` | un worktree par branche ([GIT_WORKFLOW](GIT_WORKFLOW.md)) |
| `scripts/compose.sh <profil> <arguments de docker compose>` | Compose avec les secrets du profil, par exemple `scripts/compose.sh local-dev ps` |
| `OWNER_USERNAME=<pseudo> scripts/content/run-content.sh starting-content local-dev` | contenu de départ ([runbook](runbooks/starting-content.md)) |
| `scripts/backup.sh <profil>`, `scripts/restore-check.sh <profil> <dump>` | sauvegarde et restauration vérifiée ([SHIP](SHIP.md), section 3) |

### Adresses locales (`make up-local-dev`)

| Service | Adresse |
| --- | --- |
| Application et API (`/api/v1`, `/healthz`) | `http://127.0.0.1:8088` (`HTTP_BIND` et `HTTP_PORT`) |
| Mailpit, les e-mails envoyés | `http://127.0.0.1:8025` (SMTP sur `127.0.0.1:1025`) |

PostgreSQL et le port de l'API ne sont pas publiés sur le poste.

### Interrupteurs

Ils sont lus au démarrage de l'API (`src/api/internal/platform/config`) ; une autre valeur que `true`, `false` ou rien arrête l'API avec une erreur.

| Variable | Sans valeur | Effet de `true` | Transmise par `compose.yaml` |
| --- | --- | --- | --- |
| `AI_ENABLED` | désactivé | ouvre l'assistant ; `AI_API_KEY` et `AI_MODEL` deviennent obligatoires | oui |
| `INDUSTRY_FEED` | désactivé | lit les flux de « À suivre » et liste leurs liens ([ADR-0020](decisions/0020-industry-feed.md)) | oui |
| `ACCOUNT_DELETION` | désactivé | ouvre la suppression du compte et lance l'effacement ([ADR-0019](decisions/0019-account-deletion-and-data-download.md)) | pas encore : sans effet sous Compose |
| `CONNECT_GITHUB_IMPORT` | actif, sauf en `local-dev` | importe chaque jour les profils GitHub publics ([ADR-0016](decisions/0016-connect-github-developers.md)) | pas encore : la valeur par défaut s'applique |

En local, une variable transmise se règle pour un lancement : `INDUSTRY_FEED=true make up-local-dev`. Ailleurs, elle va dans le fichier du profil ([secrets/README](../secrets/README.md)).

### Fusion vers `develop`

Une personne fusionne la PR quand les contrôles requis sont verts ; aucune revue n'est attendue ([ADR-0022](decisions/0022-no-ai-in-repository-automations.md)). Aucune automatisation du dépôt n'utilise l'IA. L'auteur peut demander une relecture à qui il veut ; les relectures humaines obligatoires sont dans [CONTRIBUTING](../CONTRIBUTING.md), et la promotion vers `main` reste au propriétaire.

Contrôles requis : `Validate branch promotion`, `quality` et `Review gate`. Ce dernier ne relit rien : il existe seulement parce que la protection de `develop` l'exige encore.

## 4. Organisation du travail : vertical slices
1. Décrire le problème et le critère d'acceptation (PRD + SPEC, ID stable).
2. Écrire les scénarios BDD, y compris échec, autorisations et régression.
3. Implémenter un test échouant (RED), puis le code minimal (GREEN), puis refactorer.
4. Vérifier les invariants SQL, permissions, sécurité, performance.
5. Relier un écran au vrai contrat API, sans fausses données en production.
6. Joindre les preuves (commandes, résultats) dans la PR ; une personne la fusionne quand les contrôles requis sont verts (section 3).

## 5. Go et React
- **Go :** packages `domain`, `service`, `repository`, `transport` ; context avec deadline sur tout accès externe ; erreurs typées ; SQL paramétré ; `sqlc` sans drift (vérifié par `make generate`).
- **React :** TypeScript strict ; client OpenAPI typé, sans DTO manuel ; TanStack Query pour l'état serveur ; composants accessibles ; i18n FR/EN.
- **Tests :** Vitest et Testing Library côté web. Playwright (G5) : suite de fumée dans `src/web/e2e/`, lancée à part contre un site déployé, voir [TEST](TEST.md), section 6 ter.
- **Commentaires :** règles 17 à 19 de [RULES](RULES.md).

## 6. Équipe
Zones de travail, binômes de relecture et rôles : [ADR-0008](decisions/0008-team-work-areas-and-ownership.md) et [docs/team/CONTRIBUTORS.md](team/CONTRIBUTORS.md). Le propriétaire est `Y4NN777` (login GitHub).

Tout ticket a un `owner`, un reviewer distinct si possible, un domaine, un ID de story et une preuve de vérification. Petites PRs, merges fréquents, fonctions inachevées masquées.

## 7. Originalité et dépendances
Étudier le comportement, pas copier le code ; documenter URL, licence, commit et observations dans [REFERENCES](research/REFERENCES.md). Les dépendances et leurs licences sont dans [THIRD_PARTY_NOTICES](../THIRD_PARTY_NOTICES.md), l'aide d'une IA dans [AI_USAGE](../AI_USAGE.md).

## 8. Noms internes
Le nom Tiseo vaut aussi dans la technique : dépôt et module Go `github.com/Y4NN777/Tiseo`, images `tiseo-api`, `tiseo-web` et `tiseo-migrate`, cookies `__Host-tiseo_session` et `__Host-tiseo_csrf` (sans préfixe `__Host-` en `local-dev`), clés du navigateur `tiseo.*`, types d'erreur `urn:tiseo:problem:<code>`, domaine `tiseo.tech`.

Deux noms anciens restent, exprès :

| Nom | Où | Pourquoi |
| --- | --- | --- |
| Projet Compose `os226` | `compose.yaml` (`name:`) | il nomme le volume qui contient la base : avec un autre nom, Compose démarre sur un volume neuf, donc une base vide |
| Dossier `/opt/226os` des serveurs | `scripts/server-bootstrap.sh`, `scripts/deploy-remote.sh`, workflows de déploiement | il contient les fichiers d'environnement, les sauvegardes et l'état du serveur |

Les changer n'est jamais une simple modification de fichier. C'est une opération planifiée sur le serveur : sauvegarde d'abord, restauration vérifiée, reprise du volume et du dossier, puis démarrage et fumée ([SHIP](SHIP.md), sections 3 à 5). La base et son rôle PostgreSQL, `app226`, vivent dans ce volume et suivent la même règle.

L'ancien nom n'apparaît dans aucun texte de l'interface (`src/web/src/i18n/productName.test.ts`).
