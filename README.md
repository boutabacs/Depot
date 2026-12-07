# DEPOT Store — Architecture distribuée multi-niveaux (Docker)

**Projet** : M1 RSE — Administration Systèmes & Réseaux (Université d'Alger 1)
**Objet** : transformer la plateforme e-commerce **DEPOT Store** en une architecture
**4 niveaux, hautement disponible et tolérante aux pannes**, entièrement conteneurisée
sous **Docker / Docker Compose**.

> L'application d'origine (boutique + tableau de bord d'administration) reste
> **fonctionnelle** : seuls le déploiement et la couche données changent
> (MongoDB → PostgreSQL + réplication streaming). **Les contrats d'API sont inchangés.**

---

## Sommaire

1. [Présentation](#1-présentation)
2. [Architecture](#2-architecture)
3. [Prérequis](#3-prérequis)
4. [Démarrage rapide](#4-démarrage-rapide)
5. [Accès et identifiants (mots de passe)](#5-accès-et-identifiants-mots-de-passe)
6. [Sondes de santé](#6-sondes-de-santé)
7. [Démo — Failover de la base de données](#7-démo--failover-de-la-base-de-données)
8. [Démo — Haute disponibilité applicative (load balancer)](#8-démo--haute-disponibilité-applicative-load-balancer)
9. [Arrêt, reset et rejeu de la démo](#9-arrêt-reset-et-rejeu-de-la-démo)
10. [Dépannage (pièges rencontrés)](#10-dépannage-pièges-rencontrés)
11. [Structure du projet](#11-structure-du-projet)
12. [État du travail / notes pour le collaborateur](#12-état-du-travail--notes-pour-le-collaborateur)

---

## 1. Présentation

DEPOT Store est composée de **deux frontends React/Vite** (une boutique et un
dashboard d'administration) servis par **nginx**, d'un **backend Node.js/Express
sans état**, et d'une base **PostgreSQL** répliquée.

L'objectif du devoir est de passer d'un déploiement **mono-nœud** à une
architecture **4 niveaux** : chaque couche est dupliquée ou protégée pour
supprimer tout point unique de défaillance (SPOF), avec :

- **2 instances applicatives sans état** derrière un load balancer ;
- **un seul point d'entrée API** (HAProxy) ;
- **une base primaire + un réplica chaud** avec réplication streaming synchrone ;
- **un endpoint base « virtuel »** : lors d'un failover, les applications ne
  changent **jamais** leur chaîne de connexion.

---

## 2. Architecture

### 2.1 Vue d'ensemble (6 conteneurs)

```
        Navigateur
            │
   ┌────────┴─────────┐   réseau net_edge (exposé)
   │                  │
 [ web ]            [ lb ]
 nginx :80/:8081    HAProxy :8080 (API)
 boutique + admin   :8404 (stats) · :6432 (DB virtuelle) · :9999 (socket admin)
                        │
              réseau net_back (interne)
                        │
        ┌───────────────┼───────────────┐
        │               │               │
     [ app-1 ]      [ app-2 ]     [ db-primary ]──streaming──▶[ db-standby ]
      Node :5000     Node :5000     PostgreSQL :5432           PostgreSQL :5432
        └───────────────┴───────────────┘
             (les apps se connectent à lb:6432)
```

### 2.2 Rôles des conteneurs

| Conteneur    | Tier              | Image                        | Rôle                                                       |
| ------------ | ----------------- | ---------------------------- | ---------------------------------------------------------- |
| `web`        | 1 (frontend)      | `nginx:1.27`                 | Sert la boutique (`:80`) et le dashboard (`:8081`)         |
| `lb`         | 3 (load balancer) | `haproxy:2.9`                | LB HTTP de l'API, endpoint DB virtuel, stats, socket admin |
| `app-1`      | 2 (applicatif)    | `depot/app:latest` (Node 20) | Instance backend n°1 (sans état)                           |
| `app-2`      | 2 (applicatif)    | `depot/app:latest` (Node 20) | Instance backend n°2 (sans état)                           |
| `db-primary` | 4 (données)       | `postgres:15`                | Nœud PostgreSQL primaire (lecture/écriture)                |
| `db-standby` | 4 (données)       | `depot/db-standby:latest`    | Réplica chaud (streaming replication)                      |

### 2.3 Réseaux et isolation

- **`net_edge`** (exposé) : `web` + `lb`. C'est la seule zone joignable depuis l'hôte.
- **`net_back`** (interne) : `lb` + `app-1` + `app-2` + `db-primary` + `db-standby`.

➡️ **Les instances applicatives et la base ne sont PAS accessibles depuis
l'extérieur** : tout passe obligatoirement par HAProxy.

### 2.4 Endpoint base de données virtuel (`lb:6432`)

Les applications se connectent **toujours** à `postgres://depot:depot@lb:6432/depot`.
HAProxy expose un frontend TCP `:6432` qui redirige vers le **nœud actif**.
Lors d'un failover, le script déplace cet endpoint vers le nœud promu **via le
socket d'administration** — **sans toucher aux applications**.

### 2.5 Réplication et continuité

- Réplication **streaming synchrone** (`synchronous_commit = remote_apply`,
  `synchronous_standby_names = 'ANY 1 (depot_standby)'`) → **RPO = 0**.
- Rôle de réplication dédié : `replicator`, slot physique `depot_standby`.
- **Failover fencé** (arrêt confirmé de l'ancien primaire avant promotion) pour
  éviter le **split-brain**, puis **rejoin** de l'ancien nœud comme standby.

---

## 3. Prérequis

- **Docker Desktop** avec backend **WSL 2** (Windows **ou** macOS/Linux).
  - Les conteneurs sont des conteneurs **Linux** (pas de conteneurs Windows).
- Espace disque disponible suffisant (images + volumes ≈ quelques Go).
- Ports libres sur l'hôte : **80, 8080, 8081, 6432, 8404, 9999**.

> ⚠️ **Windows** : avant tout lancement, s'assurer qu'aucun **HAProxy natif** ni
> ancienne instance **Node** ne tourne (ils prendraient les ports `8080/6432/8404/9999`) :
>
> ```powershell
> Get-Process haproxy,node -ErrorAction SilentlyContinue | Stop-Process -Force
> ```

---

## 4. Démarrage rapide

Depuis la **racine du dépôt** :

```powershell
# 1) Construire les images et démarrer les 6 conteneurs
docker compose up -d --build

# 2) Attendre ~20 s que la base soit prête et le standby synchronisé
Start-Sleep -Seconds 20

# 3) Charger les données de démonstration (catalogue + compte admin)
docker compose exec -T app-1 npm run seed
docker compose exec -T app-1 npm run seed:admin

# 4) Vérifier l'état des rôles de la base
node infra/scripts/failover-docker.mjs status

# 5) Activer la réplication synchrone (RPO = 0)
node infra/scripts/failover-docker.mjs sync
```

Sortie attendue de l'étape 4 :

```
[fo] db-primary  role=primary
[fo] db-standby  role=standby
```

> 💡 **Si `docker compose up -d --build` échoue** avec
> `lookup registry-1.docker.io: no such host`, c'est un souci DNS ponctuel de
> Docker Desktop. Toutes les images étant déjà construites, relancer **sans**
> `--build` :
>
> ```powershell
> docker compose up -d
> ```

---

## 5. Accès et identifiants (mots de passe)

### 5.1 URLs

| Service              | URL                              | Remarque                    |
| -------------------- | -------------------------------- | --------------------------- |
| Boutique             | http://localhost/                | Frontend magasin            |
| Dashboard admin      | http://localhost:8081/           | Interface d'administration  |
| API (via LB)         | http://localhost:8080/api/v1/... | **Seul** point d'entrée API |
| Statistiques HAProxy | http://localhost:8404/           | Protégé (voir ci-dessous)   |

### 5.2 Identifiants (mots de passe)

| Usage                             | Identifiant                       | Mot de passe     | Où c'est défini                                      |
| --------------------------------- | --------------------------------- | ---------------- | ---------------------------------------------------- |
| **Admin dashboard**               | `admin` (email `admin@depot.com`) | **`admin123`**   | `back-end/seedAdmin.js`                              |
| **Stats HAProxy** (`:8404`)       | `admin`                           | **`depotstats`** | `docker/haproxy/haproxy.cfg`                         |
| **PostgreSQL — superutilisateur** | `postgres`                        | **`postgres`**   | `docker-compose.yml`                                 |
| **PostgreSQL — rôle applicatif**  | `depot` (base `depot`)            | **`depot`**      | `docker/db/init/01-roles.sql`                        |
| **PostgreSQL — réplication**      | `replicator`                      | **`repl_pass`**  | `docker/db/init/01-roles.sql` + `docker-compose.yml` |

### 5.3 Secrets applicatifs (variables d'environnement)

| Variable            | Valeur actuelle              | Rôle                                     |
| ------------------- | ---------------------------- | ---------------------------------------- |
| `PASS_SEC`          | `depot-enc-key-CHANGE-ME`    | Chiffrement des mots de passe (CryptoJS) |
| `JWT_SEC`           | `depot-jwt-secret-CHANGE-ME` | Signature des jetons JWT                 |
| `STRIPE_SECRET_KEY` | `sk_test_replace_me`         | Paiement Stripe (clé de test)            |

> ⚠️ **Identiques sur les deux instances** (`app-1` et `app-2`) : sinon
> l'authentification casse dès qu'une requête est load-balancée.
>
> ⚠️ **Valeurs de développement** — à changer avant tout déploiement réel.

### 5.4 Se connecter à la base directement (utile pour vérifier)

```powershell
# Via l'endpoint virtuel (ce que voient les apps) :
docker run --rm --network depot_net_back postgres:15 `
  psql "postgres://depot:depot@lb:6432/depot" -c "SELECT count(*) FROM products;"

# En interactif sur le primaire :
docker compose exec -T db-primary psql -U postgres -d depot
```

---

## 6. Sondes de santé

Deux sondes **distinctes** (isolation des couches) :

| Endpoint           | Type          | Signification                                                            | Consommateur          |
| ------------------ | ------------- | ------------------------------------------------------------------------ | --------------------- |
| `GET /health/live` | **Liveness**  | 200 tant que le **process applicatif** répond (ne teste **pas** la base) | **HAProxy** (pool LB) |
| `GET /health`      | **Readiness** | 200 si la **base** est joignable, **503** sinon                          | **Monitoring**        |

**Pourquoi deux sondes ?** Une panne de la base **ne doit pas** retirer les
instances applicatives du load balancer (elles sont vivantes) : le test de la
couche _app_ (`/health/live`) est donc séparé du test de la couche _DB_
(`/health`). Le health check HAProxy pointe sur `/health/live` avec
`option redispatch` + `retries 3` → bascule transparente.

```powershell
# Liveness (répond toujours si le process vit)
Invoke-RestMethod http://localhost:8080/health/live

# Readiness (reflète l'état de la base)
Invoke-RestMethod http://localhost:8080/health
```

---

## 7. Démo — Failover de la base de données

Le script `infra/scripts/failover-docker.mjs` gère tout (détection dynamique des
rôles). Commandes : `status | sync | failover | rejoin`.

**Terminal A — moniteur** (à laisser tourner pendant la démo) :

```powershell
while ($true) {
  $t = Get-Date -Format HH:mm:ss
  $r = docker run --rm --network depot_net_back postgres:15 psql "postgres://depot:depot@lb:6432/depot" -tAc "SELECT inet_server_addr()::text || ' | products=' || (SELECT count(*) FROM products);" 2>$null
  if ($LASTEXITCODE -eq 0) { Write-Host "$t  OK    $r" } else { Write-Host "$t  ECHEC (bascule en cours...)" }
  Start-Sleep 2
}
```

**Terminal B — déclencher le failover puis réintégrer l'ancien primaire** :

```powershell
node infra/scripts/failover-docker.mjs failover
node infra/scripts/failover-docker.mjs rejoin
node infra/scripts/failover-docker.mjs sync
node infra/scripts/failover-docker.mjs status
```

**Résultat observé** : le moniteur affiche quelques `ECHEC` puis des `OK` sur une
**nouvelle IP** (le nœud promu) — les **données sont intactes** (RPO = 0).
RTO mesuré ≈ **6 s**.

Détail des étapes du script (toutes vérifiées, sinon abandon) :

1. **DETECT** — identifie le standby à promouvoir et l'ancien primaire.
2. **FENCE** — arrête l'ancien primaire et **confirme** son arrêt (anti split-brain).
3. **PROMOTE** — `SELECT pg_promote()` sur le standby.
4. **REPOINT** — déplace l'endpoint virtuel HAProxy `:6432` vers le nouveau primaire.
5. **VERIFY** — vérifie que le nouveau primaire accepte les écritures **via `lb:6432`**.

---

## 8. Démo — Haute disponibilité applicative (load balancer)

HAProxy (`backend app_servers`) fait du **round-robin** entre `app-1` et `app-2`,
avec health check `GET /health/live` et `option redispatch`.

```powershell
# 1) Round-robin : les deux instances se partagent les requêtes
1..6 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }

# 2) Panne d'une instance (kill = arrêt brutal -> bascule invisible, 0 erreur)
docker compose kill app-1
1..8 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }

# 3) Réintégration automatique dès que l'instance repasse ses checks
docker compose start app-1
Start-Sleep 8
1..6 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }
```

| Test          | Résultat attendu                           |
| ------------- | ------------------------------------------ |
| Normal        | `app-1, app-2, app-1, app-2…`              |
| `kill app-1`  | `app-2` ×8 → **0 erreur**                  |
| `start app-1` | `app-2, app-1, app-2, app-1…` (réintégrée) |

> Préférer `docker compose kill` à `docker compose stop` : l'arrêt _gracieux_
> (stop) laisse une très courte fenêtre où l'app accepte puis coupe la connexion
> (1 requête en erreur). L'arrêt _brutal_ (kill) est transparent.

---

## 9. Arrêt, reset et rejeu de la démo

```powershell
# Arrêt (conserve les données)
docker compose down

# Arrêt + suppression des volumes (reset complet des bases)
docker compose down -v --remove-orphans

# Rejeu complet depuis zéro
docker compose up -d --build
Start-Sleep -Seconds 20
docker compose exec -T app-1 npm run seed
docker compose exec -T app-1 npm run seed:admin
node infra/scripts/failover-docker.mjs sync
```

> ✅ Après un cycle complet (failover + rejoin), `docker compose down -v` **doit**
> supprimer **les deux** volumes (`db-primary-data`, `db-standby-data`) sans
> message « Skipped ». C'est le signe que la rejonction ne crée pas de volume
> orphelin.

---

## 10. Dépannage (pièges rencontrés)

| Symptôme                                                                            | Cause                                                                        | Solution                                                                                                                                                                             |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Failover échoue en boucle (« bascule en cours… »)                                   | Ancien **HAProxy natif** Windows ou vieux process **Node** capturant `:9999` | `Get-Process haproxy,node -ErrorAction SilentlyContinue \| Stop-Process -Force`                                                                                                      |
| HAProxy garde une **ancienne config** malgré l'édition de `haproxy.cfg`             | Bind-mount **mis en cache**                                                  | `docker compose up -d --force-recreate lb`                                                                                                                                           |
| `set server addr` refusé (« only supported through configuration file »)            | HAProxy a démarré **avant** que la cible existe (aucune adresse résolue)     | Démarrer tout le stack **avant** tout failover                                                                                                                                       |
| `docker compose down -v` affiche `Skipped Volume was not created by Docker Compose` | Volume **orphelin** créé par `docker run -v` (sans labels Compose)           | `docker volume rm depot_db-primary-data depot_db-standby-data` puis rejouer ; le script `rejoin` ne recrée plus de volume orphelin (il réutilise le volume Compose + `FORCE_INIT=1`) |
| Seed échoue : `cannot execute INSERT in a read-only transaction`                    | Un **standby** s'est retrouvé en rôle primaire (split-brain)                 | Reset propre (`down -v` + `up` + `seed`) puis `status` pour vérifier les rôles                                                                                                       |
| `up --build` : `lookup registry-1.docker.io: no such host`                          | DNS ponctuel de Docker Desktop                                               | Relancer **sans** `--build` (images déjà en cache)                                                                                                                                   |
| `docker compose build` échoue : `exec format error` (web/lb)                        | Couche alpine corrompue sur ce moteur Docker                                 | On utilise volontairement les variantes **Debian** (`nginx:1.27`, `haproxy:2.9`)                                                                                                     |

---

## 11. Structure du projet

```
.
├─ docker-compose.yml            # définition des 6 services + réseaux + volumes
├─ README.md                     # ce fichier
├─ RAPPORT.md                    # rapport écrit (à mettre à jour — voir §12)
├─ back-end/                     # API Node/Express (sans état)
│  ├─ server.js                  # point d'entrée
│  ├─ routes/health.route.js     # /health (readiness) + /health/live (liveness)
│  ├─ config/db.js               # pool pg + checkHealth()
│  ├─ seed.js / seedAdmin.js     # données de démo + compte admin
│  └─ Dockerfile
├─ front-end/                    # boutique React/Vite
├─ dashboard/                    # dashboard admin React/Vite
├─ docker/
│  ├─ web/                       # image nginx : build des 2 frontends + nginx.conf
│  ├─ haproxy/haproxy.cfg        # config HAProxy (LB HTTP + DB virtuelle + stats)
│  ├─ db/
│  │  ├─ pg_hba.conf             # règles d'authentification PostgreSQL
│  │  ├─ init/01-roles.sql       # rôle depot + replicator + slot
│  │  └─ standby/                # image db-standby (entrypoint + Dockerfile)
│  └─ ...
└─ infra/
   ├─ pg/schema.sql              # schéma PostgreSQL (idempotent)
   └─ scripts/
      ├─ failover-docker.mjs     # failover/rejoin (Docker) — script principal
      └─ ...                     # (anciens scripts « natifs », non utilisés en Docker)
```

---

## 12. État du travail / notes pour le collaborateur

### Ce qui est **fait et validé**

- Conteneurisation complète (`docker compose up -d --build` démarre tout le stack).
- Migration **MongoDB → PostgreSQL** avec contrats d'API inchangés.
- Réplication **streaming synchrone** (RPO = 0) et **failover fencé** validés
  (RTO ≈ 6 s), **rejoin** de l'ancien primaire fonctionnel.
- **Load balancer applicatif** (round-robin + health check dédié + redispatch) validé.
- **Sondes séparées** : `/health/live` (LB) et `/health` (monitoring).

### Ce qui **reste à faire** (pistes)

1. **Mettre à jour `RAPPORT.md`** : il décrit encore l'ancienne version
   _native Windows sans Docker_ (PostgreSQL 18, `backend-1/2` en `:5001/5002`, …).
   À réécrire pour refléter la topologie Docker (port `lb:6432`, conteneurs, etc.).
2. **Sécurité** : remplacer les secrets de dev (`PASS_SEC`, `JWT_SEC`,
   `STRIPE_SECRET_KEY`, mots de passe PostgreSQL, `stats auth`) par des valeurs
   propres, idéalement via un fichier `.env` non versionné.
3. **Configuration e-mail** (`EMAIL_USER` / `EMAIL_PASS`) si la fonctionnalité
   d'envoi est attendue.
4. (Optionnel) Automatiser le repoint en cas de panne **brutale** du primaire
   (aujourd'hui le failover est **déclenché manuellement** par le script).

### Rappel des commandes essentielles

```powershell
docker compose up -d --build                                   # démarrer
docker compose exec -T app-1 npm run seed                      # données
docker compose exec -T app-1 npm run seed:admin                # compte admin
node infra/scripts/failover-docker.mjs status                  # état des rôles
node infra/scripts/failover-docker.mjs sync                    # réplication synchrone
node infra/scripts/failover-docker.mjs failover                # bascule
node infra/scripts/failover-docker.mjs rejoin                  # réintégration
docker compose down -v --remove-orphans                        # reset complet
```
