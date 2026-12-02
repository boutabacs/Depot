# Rapport — DEPOT Store : architecture distribuée multi-niveaux

**Projet** : M1 RSE — Administration Systèmes & Réseaux (Université d'Alger 1)
**Objet** : transformer une plateforme d'e-commerce existante et fonctionnelle en une architecture distribuée hautement disponible, déployée **nativement sous Windows** (sans Docker ni WSL).
**Date** : 01/12/2026

---

## 1. Contexte et objectifs

L'application **DEPOT Store** (boutique + tableau de bord d'administration) existait déjà et devait **rester fonctionnelle** tout au long de la transformation. L'objectif est de la faire passer d'un déploiement mono-nœud à une **architecture 4 niveaux** tolérante aux pannes :

| Exigence | Traduction technique |
|---|---|
| Pas de point unique de défaillance applicatif | ≥ 2 instances backend **sans état** derrière un load balancer |
| Un seul point d'entrée API pour les clients | HAProxy HTTP, frontends pointés dessus par variable d'environnement |
| Serveur web pour les frontends | **Nginx** (hébergement statique des SPA) |
| Tolérance de panne de la base | **PostgreSQL streaming replication** + **failover** fencé |
| Continuité sans reconfiguration | Endpoint DB **virtuel** (`:6432`) repointé lors du failover |
| Intégrité métier | Stock numérique, transactions SQL, idempotence, totaux serveur |

---

## 2. Migration MongoDB → PostgreSQL

La couche données d'origine reposait sur **Mongoose (MongoDB)**. La réplication physique exigeant un SGBD compatible streaming, la base a été **migrée vers PostgreSQL 18.1**.

Principes de compatibilité retenus (contrats d'API inchangés) :

- L'identifiant `id` est exposé en JSON sous le nom **`_id`** (type `TEXT`) → les frontends existants continuent de fonctionner sans modification.
- Le mot réservé `desc` est systématiquement quoté (`products."desc"`).
- Les montants sont stockés en `NUMERIC(12,2)` et **re-parsés en `Number`** côté Node (`pg` : parseurs OID 1700 → numérique, 20 → BigInt→Number).
- Accès aux données **en SQL écrit à la main** (`back-end/db/*.js`), sans ORM.

Schéma principal (`infra/pg/schema.sql`, idempotent) :

- `users` — comptes ; `products` — catalogue (`stock INTEGER CHECK (stock >= 0)`, `price NUMERIC CHECK (price >= 0)`) ;
- `orders` — commandes (`amount NUMERIC CHECK (amount >= 0)`, `idempotency_key TEXT UNIQUE`) ;
- `order_items` — lignes de commande (`quantity INTEGER CHECK (quantity > 0)`, prix unitaire figé) ;
- `contacts` — messages de contact.

---

## 3. Architecture cible (4 niveaux)

### 3.1 Vue d'ensemble

```mermaid
flowchart TB
    subgraph L1["Niveau 1 — Frontends (Nginx 1.31)"]
        SF["Storefront React/Vite<br/>nginx :8081"]
        AD["Dashboard admin React/Vite<br/>nginx :8082"]
    end

    subgraph L3["Niveau 3 — Load Balancer (HAProxy 3.3)"]
        HAP["HAProxy<br/>HTTP :8080 · DB TCP :6432<br/>stats :8404 · socket :9999"]
    end

    subgraph L2["Niveau 2 — Serveurs applicatifs (Node.js / Express 5)"]
        A1["api-1 / backend-1<br/>:5001"]
        A2["api-2 / backend-2<br/>:5002"]
    end

    subgraph L4["Niveau 4 — PostgreSQL 18 (streaming replication)"]
        P[("Primaire<br/>:5433 — lecture/écriture")]
        R[("Standby<br/>:5434 — réplica chaud")]
    end

    SF -->|"VITE_API_URL :8080"| HAP
    AD -->|"VITE_API_URL :8080"| HAP
    HAP --> A1
    HAP --> A2
    A1 -->|"DATABASE_URL :6432"| HAP
    A2 -->|"DATABASE_URL :6432"| HAP
    HAP -->|"db_active"| P
    P -->|"WAL — sync remote_apply"| R
```

Les frontends ne parlent **jamais** directement aux backends ni à la base : ils passent **uniquement** par HAProxy.

### 3.2 Niveau 1 — Frontends (Nginx)

- Deux SPA statiques (`front-end/dist`, `dashboard/dist`) servies par **Nginx pour Windows**.
- Storefront sur **:8081**, dashboard sur **:8082** ; *fallback* SPA `try_files $uri $uri/ /index.html`.
- Chaque application pointe l'API via `VITE_API_URL=http://localhost:8080/api/v1`.

### 3.3 Niveau 2 — Serveurs applicatifs (sans état)

- **Deux instances identiques** du même code (`back-end/server.js`), sur **:5001** et **:5002**.
- Seuls `PORT` et `INSTANCE_ID` diffèrent → **aucun état en mémoire locale** (le JWT est vérifié par toutes les instances ; les secrets `JWT_SEC` / `PASS_SEC` sont partagés).
- Endpoint **`GET /health`** (public, sans secret) : statut, `instanceId`, `port`, `uptime`, version et état DB (`connected`, latence). Utilisé par les *health checks* HAProxy et la supervision.
- Arrêt propre (`SIGINT`/`SIGTERM`) ; pool `pg` de connexions vers `:6432`.

### 3.4 Niveau 3 — Load balancer (HAProxy)

`infra/haproxy/haproxy.cfg` :

- `frontend http_in :8080` → `backend app_servers` (round-robin `:5001`/`:5002`), health check `option httpchk GET /health` + `http-check expect status 200`, `forwardfor` (préserve les en-têtes, dont l'en-tête applicatif `token`).
- Paramètres de détection : `fall 3`, `rise 2`, `inter 2s`, `fastinter 1s` → un nœud mort est **drainé automatiquement**, un nœud revenu est **ré-admis automatiquement**.
- `frontend db_in :6432` (mode TCP) → `backend db_active` : **endpoint de base virtuel** ; son serveur cible est repointé lors du failover.
- Socket d'administration `127.0.0.1:9999` (commandes `set server`, `show stat`).
- Statistiques **authentifiées** sur **:8404** (`admin:depotstats`) + exporteur Prometheus (`/metrics`).

### 3.5 Niveau 4 — Réplication PostgreSQL

- **Réplication physique en streaming** : un primaire (lecture/écriture) + un standby chaud (lecture seule).
- **Cohérence** : `synchronous_commit = remote_apply` et `synchronous_standby_names = 'ANY 1 (depot_standby)'` → une transaction validée est garantie appliquée sur le réplica avant acquittement ⇒ **RPO = 0**.
- Rôle de réplication dédié `replicator` ; slot `depot_standby` ; le réplica s'enregistre toujours sous le nom **indépendant du rôle** `depot_standby` (le paramétrage synchrone reste valide après permutation des rôles).
- *Trade-off documenté* : tant qu'un réplica synchrone est exigé et qu'aucun n'est connecté, **le primaire bloque les écritures** (pas de bascule automatique en asynchrone). Reprise asynchrone = `ALTER SYSTEM RESET synchronous_standby_names; SELECT pg_reload_conf();` (RPO > 0 pendant l'opération).

---

## 4. Intégrité fonctionnelle

Le cœur sensible est le **passage de commande** (`back-end/db/orders.js`) :

1. **Rejeu idempotent** : une clé d'idempotence déjà traitée renvoie la commande existante (pas de doublon).
2. **Verrouillage** : `SELECT … FOR UPDATE` sur les produits concernés (lignes triées par id → pas d'interblocage).
3. **Vérification du stock** en base ; insuffisance ⇒ **409**.
4. **Recalcul serveur du montant** à partir des prix en base (le montant client est **ignoré**).
5. **Décrément atomique** : `UPDATE products SET stock = stock - $2 WHERE id=$1 AND stock >= $2` → **jamais de stock négatif**.
6. **Insertion transactionnelle** de la commande (`ON CONFLICT (idempotency_key) DO NOTHING`) et de ses lignes (prix figés) ; toute erreur ⇒ `ROLLBACK`.

Tout s'exécute dans une transaction SQL unique (`BEGIN … COMMIT / ROLLBACK`).

---

## 5. Haute disponibilité & failover

Le failover est **scripté** (`infra/scripts/failover.mjs`), volontairement sans Patroni (contrainte Windows natif). Il est **conscient des rôles** (détection dynamique via `pg_is_in_recovery()`), donc correct même après permutation.

```mermaid
sequenceDiagram
    participant App as Applications (DATABASE_URL :6432)
    participant HA as HAProxy db_active :6432
    participant P as Primaire (ex. :5434)
    participant S as Standby (ex. :5433)

    Note over P,S: Réplication synchrone → RPO = 0
    P--xP: PANNE (crash / arrêt immédiat)
    Note over HA: failover.mjs
    Note over P: 1. FENCE — arrêt forcé + confirmation que P est bien DOWN
    Note over P: 2. (anti split-brain : abandon si P reste vivant)
    S->>S: 3. PROMOTE (pg_ctl promote)
    HA->>S: 4. REPOINT (set server db_active/db → :5433)
    App->>HA: 5. reconnexion AUTO (DATABASE_URL inchangée)
    HA->>S: écritures / lectures
    Note over S: 6. Vérification lecture/écriture OK
```

**Prévention du split-brain** : la promotion est **refusée** tant que l'ancien primaire reste accessible en écriture ; le *fencing* (arrêt forcé + confirmation) doit réussir avant toute promotion.

**Réintégration** (`failover.mjs rejoin`) : l'ex-nœud est reconstruit comme réplica (`pg_basebackup -R -C`), avec un `postgresql.auto.conf` propre (nom `depot_standby`), puis la réplication synchrone est réactivée.

---

## 6. Supervision

`infra/scripts/monitor.mjs` agrège les 4 niveaux en une vue unique (mode `--watch` disponible) et renvoie un **code de sortie 0/1** (utilisable comme sonde) :

- **Tier 2** : santé des deux instances (`/health`, latence DB, uptime) ;
- **Tier 3** : répartition round-robin (échantillonnage via HAProxy) et état des serveurs (socket admin `show stat`) ;
- **Tier 4** : primaire/standby (`pg_is_in_recovery`), `pg_stat_replication` (état, `sync_state`, lag), `synchronous_commit` ;
- **Tier 1** : disponibilité Nginx (:8081 / :8082).

---

## 7. Tests de défaillance (Phase 9)

Harnais reproductible : `infra/scripts/failure-tests.mjs` (`--all` ou `--scenario <1..4>`).
**Résultat de la campagne : 19 OK / 0 FAIL (exit 0).**

| # | Scénario | Observation |
|---|---|---|
| 1 | **Panne d'une instance applicative** (kill `backend-1`) | HAProxy détecte la panne et draine l'instance (~12,8 s, borné par la granularité des sondages ; params `fall 3`) ; **100 %** des requêtes en **HTTP 200**, **tout** le trafic routé vers `backend-2` |
| 2 | **Retour de l'instance** | Redémarrage sain ; **ré-admission automatique** dans le pool par HAProxy (`rise 2`) |
| 3 | **Panne du primaire PostgreSQL** | Refus du failover tant que l'ancien primaire est vivant (**anti split-brain OK**) ; après panne : promotion du réplica, **RTO ≈ 15 s**, **RPO = 0** (témoin pré-panne présent), **reconnexion automatique** via `:6432` sans reconfiguration ; service rétabli ~21 s |
| 4 | **Réintégration du nœud défaillant** | Réplica reconstruit (`pg_basebackup`) puis redémarré ; réplication **streaming**, **`sync_state=quorum`**, **lag = 0** rétablie |

**Non-régression fonctionnelle** après le drill : `test-order-integrity.mjs` → **10 OK / 0** (montant recalculé 1→180, stock 50→48, idempotence, 409 stock insuffisant, 400 quantité nulle, 400 produit inexistant, 401 sans jeton).

**État final** (`monitor.mjs`) : **SAIN** — :5433 primaire, :5434 standby (timeline 3), 2 backends UP, HAProxy OK, Nginx OK.

---

## 8. Procédures d'exploitation (runbook)

> Contrainte d'environnement Windows : les processus **détachés** sont tués à la fin du shell qui les a lancés. En exploitation, les composants persistants sont démarrés en **premier plan** (`serve`) dans des terminaux dédiés.

```powershell
# --- Base de données (2 nœuds) ---
node infra/scripts/pg.mjs init   <primary|standby>     # initdb (une seule fois)
node infra/scripts/pg.mjs serve  <primary|standby>     # démarre (premier plan, persistant)
node infra/scripts/pg.mjs status <primary|standby>

# --- Réplication ---
node infra/scripts/replication.mjs setup                # rôle + base backup
node infra/scripts/replication.mjs sync [--primary P]   # active la réplication synchrone
node infra/scripts/replication.mjs status               # état + latence
node infra/scripts/replication.mjs check                # exit 0 si standby connecté

# --- Serveurs applicatifs (2 instances) ---
node infra/scripts/backends.mjs serve backend-1         # :5001
node infra/scripts/backends.mjs serve backend-2         # :5002
node infra/scripts/backends.mjs status

# --- Load balancer / serveur web ---
infra\bin\haproxy\haproxy.exe -f infra\haproxy\haproxy.cfg
infra\bin\nginx\nginx.exe -p infra/nginx -c nginx.conf

# --- Exploitation ---
node infra/scripts/monitor.mjs                          # tableau de bord 4 niveaux
node infra/scripts/failover.mjs status                  # rôles courants
node infra/scripts/failover.mjs failover [--force]      # bascule (fencing + promotion + repointage)
node infra/scripts/failover.mjs rejoin                  # réintègre l'ex-nœud comme réplica
node infra/scripts/failure-tests.mjs --all              # tests de défaillance 1-4
```

---

## 9. Cartographie des ports et des fichiers

### Ports

| Composant | Port | Rôle |
|---|---|---|
| Nginx storefront | 8081 | Frontend client |
| Nginx dashboard | 8082 | Frontend admin |
| HAProxy HTTP | 8080 | **Point d'entrée API public unique** |
| HAProxy DB (TCP) | 6432 | **Endpoint de base virtuel** (repointé au failover) |
| HAProxy stats | 8404 | Statistiques authentifiées (`admin:depotstats`) |
| HAProxy socket admin | 9999 | Commandes runtime (`set server`) |
| backend-1 / backend-2 | 5001 / 5002 | Instances applicatives |
| PostgreSQL primaire | 5433 | Nœud A (`runtime/pg/primary`) |
| PostgreSQL standby | 5434 | Nœud B (`runtime/pg/standby`) |

### Fichiers clés

| Fichier | Rôle |
|---|---|
| `infra/pg/schema.sql` | Schéma PostgreSQL (idempotent) |
| `back-end/config/db.js` | Pool `pg`, parseurs NUMERIC/BIGINT, `withTransaction`, `checkHealth` |
| `back-end/db/orders.js` | Intégrité commande/stock (idempotence, transaction, décrément atomique) |
| `back-end/routes/health.route.js` | `GET /health` (sans secret) |
| `infra/haproxy/haproxy.cfg` | Load balancer + endpoint DB virtuel + stats |
| `infra/nginx/nginx.conf` | Hébergement des deux SPA |
| `infra/scripts/pg.mjs` | Contrôle des clusters PostgreSQL |
| `infra/scripts/replication.mjs` | Configuration/supervision de la réplication |
| `infra/scripts/backends.mjs` | Gestion des instances applicatives |
| `infra/scripts/failover.mjs` | Failover fencé conscient des rôles |
| `infra/scripts/monitor.mjs` | Supervision 4 niveaux |
| `infra/scripts/failure-tests.mjs` | Tests de défaillance 1-4 |
| `infra/scripts/test-order-integrity.mjs` | Vérification de l'intégrité commandes/stock |

---

## 10. Limites et évolutions

- **Failover semi-automatique** : la bascule est déclenchée par script (pas de supervisor type Patroni), conformément à la contrainte Windows natif. Une automatisation par sonde externe est envisageable.
- **Réplication synchrone = disponibilité en écriture conditionnée** au réplica (voir §3.5) : à arbitrer selon le besoin (RPO=0 vs disponibilité).
- **Processus détachés** non persistants sur cet environnement → usage de `serve` en terminaux dédiés.
- **Fichiers d'origine conservés** comme trace de la migration : `back-end/models/*.js` (Mongoose) et `back-end/seed10Products.js` ne sont plus utilisés par l'application PostgreSQL.
