# GUIDE DE SIMULATION — DEPOT Store (Docker, haute disponibilité)

> **À qui s'adresse ce guide ?** À une personne **débutante** qui doit faire la
> démonstration complète du projet devant la professeure.
> Tu n'as **rien à coder** : tu **copies-colles** les commandes, dans l'ordre,
> et tu vérifies ce qui s'affiche.
>
> **Toutes les commandes se lancent depuis la racine du projet** :
> `c:\Users\Hp\Desktop\Depot-main\Depot-main`

---

## Sommaire

- [0. Vocabulaire minimal (à comprendre avant de commencer)](#0-vocabulaire-minimal)
- [1. Avant la démo — préparer la machine](#1-avant-la-démo--préparer-la-machine)
- [2. Démarrer le projet (une seule fois)](#2-démarrer-le-projet)
- [3. Ouvrir les interfaces dans le navigateur](#3-ouvrir-les-interfaces-dans-le-navigateur)
- [4. Le plan de démonstration (ordre à suivre)](#4-le-plan-de-démonstration)
- [5. Démo pas-à-pas des 8 scénarios](#5-démo-pas-à-pas)
- [6. Les questions probables de la prof (et les réponses)](#6-les-questions-probables-de-la-prof)
- [7. Dépannage express (si ça plante pendant la démo)](#7-dépannage-express)
- [8. Arrêter / refaire la démo](#8-arrêter--refaire-la-démo)
- [9. Aide-mémoire — TOUTES les commandes](#9-aide-mémoire)

---

## 0. Vocabulaire minimal

Quelques mots à savoir pour ne pas être perdue pendant les questions.

| Mot | Signification simple |
| --- | --- |
| **Conteneur** | Un « mini-ordinateur » isolé qui exécute un logiciel (ici : nginx, HAProxy, Node, PostgreSQL). |
| **Haut Dispo (HA)** | Le système **continue de fonctionner** même si un composant tombe. |
| **Load Balancer (LB)** | Le « répartiteur » : il distribue les requêtes entre plusieurs serveurs. |
| **Failover** | La **bascule automatique** vers le serveur de secours quand le principal tombe. |
| **Switchover** | La bascule **de retour** vers le serveur principal quand il est réparé. |
| **RPO** | Combien de données on peut perdre. **RPO = 0** = on ne perd **rien**. |
| **RTO** | Combien de temps le service est indisponible pendant la bascule (≈ 5 à 8 s ici). |
| **Split-brain** | Situation dangereuse où **deux** bases se croient « principales ». On l'évite en **arrêtant l'ancien** avant de promouvoir l'autre. |
| **Watchdog** | Le « chien de garde » : notre script qui surveille et répare **tout seul**. |

### Architecture en 1 image

```
   Navigateur (toi)
        │
   ┌────┴───────────────┐   réseau net_edge (seul visible de l'extérieur)
 [web :80/:8081]     [lb :8080 API · :8404 stats · :6432 DB · :9999 admin]
   nginx                       HAProxy
        │
        │   réseau net_back (interne, invisible de l'extérieur)
   ┌────┼──────────────┬──────────────────┐
 [app-1]          [app-2]          [db-primary]──réplication──▶[db-standby]
 Node :5000       Node :5000       PostgreSQL :5432            PostgreSQL :5432
        └── les apps se connectent TOUTES à lb:6432 (jamais modifié)
```

**Idée clé à retenir pour la prof** : les applications ne changent **jamais**
leur adresse de base de données (`lb:6432`). C'est **HAProxy** qui redirige
cette adresse vers la base active. C'est ce qui rend le failover **transparent**.

---

## 1. Avant la démo — préparer la machine

### 1.1 Ouvrir un terminal au bon endroit

**Méthode simple (Windows)** : ouvre le dossier `Depot-main` dans l'explorateur,
puis clique dans la **barre d'adresse**, tape `powershell` et appuie sur **Entrée**.
Un terminal s'ouvre directement dans le bon dossier.

**Méthode VS Code** : `Terminal` → `Nouveau terminal`.

> Toutes les commandes de ce guide sont à taper dans **PowerShell**.

### 1.2 Vérifier que Docker tourne

```powershell
docker version
```

Tu dois voir une section `Server:` avec des informations. Si tu vois une erreur :
**démarre Docker Desktop** et attends que la baleine soit verte, puis réessaie.

### 1.3 Vérifier qu'aucun ancien service ne bloque les ports

```powershell
Get-Process haproxy,node -ErrorAction SilentlyContinue | Stop-Process -Force
```

> Cette commande arrête d'éventuels HAProxy/Node « natifs » qui occuperaient les
> ports `8080 / 6432 / 8404 / 9999`. C'est **normal** qu'elle n'affiche rien.

### 1.4 Vérifier que les ports sont libres

```powershell
foreach ($p in 80,8080,8081,6432,8404,9999) { if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { "PORT $p  OCCUPE" } else { "PORT $p  libre" } }
```

Les 6 ports doivent afficher **`libre`**. Sinon, ferme le logiciel qui les occupe.

---

## 2. Démarrer le projet

> **À faire UNE SEULE FOIS avant la démo** (laisse les conteneurs allumés ensuite).

### 2.1 Construire et démarrer les 6 conteneurs

```powershell
docker compose up -d --build
```

- `-d` = en arrière-plan (le terminal reste utilisable).
- `--build` = construit les images (la **première** fois c'est plus long).

> ⚠️ **Si tu vois** `lookup registry-1.docker.io: no such host`
> c'est un souci DNS **passager** de Docker Desktop : relance simplement
> **sans** `--build` (les images sont déjà construites) :
>
> ```powershell
> docker compose up -d
> ```

### 2.2 Attendre que la base soit prête et synchronisée

```powershell
Start-Sleep -Seconds 20
```

### 2.3 Charger les données de démonstration (catalogue + compte admin)

```powershell
docker compose exec -T app-1 npm run seed
docker compose exec -T app-1 npm run seed:admin
```

Tu dois voir `Initial products seeded successfully!` puis le rappel du compte admin.

### 2.4 Vérifier l'état des rôles de la base

```powershell
node infra/scripts/failover-docker.mjs status
```

**Résultat attendu** :

```
[fo] db-primary  role=primary
[fo] db-standby  role=standby
```

### 2.5 Activer la réplication SYNCHRONE (RPO = 0)

```powershell
node infra/scripts/failover-docker.mjs sync
```

**C'est fait : le projet tourne.** Tu peux maintenant faire la démo.

---

## 3. Ouvrir les interfaces dans le navigateur

Ouvre ces 4 onglets **avant** de commencer à parler :

| Onglet | URL | Identifiants |
| --- | --- | --- |
| 🛒 **Boutique** | http://localhost/ | — |
| 🛠️ **Dashboard admin** | http://localhost:8081/ | `admin` / `admin123` |
| 📊 **Stats HAProxy** | http://localhost:8404/ | `admin` / `depotstats` |
| 🩺 **Santé API** | http://localhost:8080/health | — |

> Le dashboard admin a besoin des identifiants : **`admin`** / **`admin123`**
> (email `admin@depot.com`).

---

## 4. Le plan de démonstration

Déroulé conseillé (~15 min), du plus simple au plus impressionnant :

| # | Scénario | Ce que tu prouves |
| --- | --- | --- |
| 1 | Montrer les 6 conteneurs | L'architecture multi-niveaux existe |
| 2 | Load balancing (round-robin) | 2 serveurs applicatifs se partagent la charge |
| 3 | Panne d'une app (`kill app-1`) | Le service continue **sans coupure** |
| 4 | Panne de la base (`stop db-primary`) | **Failover automatique** vers db-standby |
| 5 | Réparation (`start db-primary`) | **Switchover automatique** (retour à l'état initial) |
| 6 | Les 2 bases tombées | Le site affiche « base indisponible » |
| 7 | Vérifs réplication | Réplication synchrone + standby en lecture seule |
| 8 | Persistance des données | Les données survivent dans des volumes Docker |

---

## 5. Démo pas-à-pas

> **Conseil de pro** : ouvre **2 terminaux** (Terminal 1 + Terminal 2).
> Dans VS Code : `Terminal` → `Split Terminal`.
> Le **watchdog** (le réparateur automatique) tourne dans le Terminal 1,
> et **toi** tu tapes tes commandes dans le Terminal 2.

---

### Scénario 1 — Montrer l'architecture (≈ 2 min)

**Ce que tu tapes :**

```powershell
docker compose ps
```

**Ce que tu vois :** les 6 conteneurs `running` : `web`, `lb`, `app-1`, `app-2`,
`db-primary`, `db-standby`.

**Ce que tu dis :**
> « Le projet est une architecture à 4 niveaux : un frontend (nginx), un load
> balancer (HAProxy), deux serveurs applicatifs identiques, et une base de
> données primaire + un réplica. Aucun composant n'est seul : si l'un tombe,
> un autre prend le relais. »

---

### Scénario 2 — Load balancing (≈ 2 min)

Le load balancer répartit les requêtes entre `app-1` et `app-2`.

**Ce que tu tapes :**

```powershell
1..6 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }
```

**Ce que tu vois** (les deux noms alternent = round-robin) :

```
app-1
app-2
app-1
app-2
app-1
app-2
```

**Ce que tu dis :**
> « La requête est distribuée en alternance entre les deux serveurs
> applicatifs : c'est le load balancing round-robin. »

> 💡 Ouvre aussi http://localhost:8404/ (stats HAProxy) : tu vois les deux
> serveurs `UP` et le nombre de requêtes sur chacun.

---

### Scénario 3 — Panne d'un serveur applicatif (≈ 3 min)

On coupe **brutalement** `app-1`. Grâce au load balancer, l'utilisateur ne
voit **rien**.

**Ce que tu tapes :**

```powershell
# 1) On tue app-1 (arrêt brutal, comme une vraie panne machine)
docker compose kill app-1

# 2) On redemande 8 fois : tout doit partir sur app-2, sans erreur
1..8 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }
```

**Ce que tu vois :** `app-2` répété 8 fois, **aucune erreur**.

**Ce que tu dis :**
> « app-1 est tombé, mais HAProxy a redirigé 100 % du trafic vers app-2 :
> zéro interruption pour l'utilisateur. »

Ensuite, on le répare :

```powershell
docker compose start app-1
Start-Sleep 8
1..6 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }
```

**Ce que tu vois :** `app-1` et `app-2` réapparaissent en alternance → **réintégré automatiquement**.

> 💡 Préfère `kill` à `stop` : `stop` coupe gracieusement et peut laisser
> **une** requête en erreur ; `kill` est totalement transparent.

---

### Scénario 4 — ⭐ Failover automatique de la base (≈ 3 min)

**C'est LE scénario clé.** On démarre le **watchdog** (qui répare tout seul),
puis on coupe la base principale.

**Terminal 1 — démarrer le watchdog (à laisser tourner) :**

```powershell
node infra/scripts/watchdog-docker.mjs --interval=3000
```

Tu dois voir apparaître :

```
[wd] endpoint virtuel lb:6432 -> db-primary (...)
[wd] db-primary=primary  db-standby=standby  :: nominal (db-primary = primaire)
```

**Terminal 2 — provoquer la panne de la base principale :**

```powershell
docker compose stop db-primary
```

**Attends ~15 secondes**, puis regarde le **Terminal 1** :

```
[wd] aucun primaire -> promotion automatique de db-standby
=== FAILOVER ... ===
[3/5] promote db-standby -> primaire
[4/5] repoint HAProxy db_active/db -> db-standby
[5/5] verify  nouveau primaire OK : db-standby (via lb:6432)
=== FAILOVER COMPLETE === RTO=4.76s, RPO=0 (si synchrone) ===
```

**Vérifie que le site marche toujours (Terminal 2) :**

```powershell
Invoke-RestMethod http://localhost:8080/health
```

**Ce que tu vois :** `status : ok` et `db.connected : true`.
Va sur http://localhost/ → **la boutique fonctionne normalement**.

**Ce que tu dis :**
> « La base principale est tombée. En moins de 5 secondes, le watchdog a promu
> le réplica en base principale et redirigé le load balancer. Les applications
> n'ont **rien** changé : leur adresse de base est restée `lb:6432`.
> **RPO = 0** : aucune donnée perdue, car la réplication est synchrone. »

---

### Scénario 5 — ⭐ Switchover automatique (retour à l'état initial) (≈ 3 min)

On **répare** `db-primary`. Le watchdog va le reconstruire en réplica, attendre
qu'il rattrape, puis **rendre le rôle principal à db-primary** (retour à l'état
initial, automatiquement).

**Terminal 2 :**

```powershell
docker compose start db-primary
```

**Attends ~35 secondes**, puis regarde le **Terminal 1** :

```
[wd] db-primary revenu en standby : attente du rattrapage avant switchover
[wd] db-primary a rattrape -> SWITCHOVER : db-primary redevient primaire
=== FAILOVER COMPLETE === RTO=7.70s, RPO=0 ===
[wd] topologie initiale restauree (db-primary = primaire)
[wd] db-standby absent -> reconstruction automatique en standby
[wd] db-primary=primary  db-standby=standby  :: nominal (db-primary = primaire)
```

**Vérifie (Terminal 2) :**

```powershell
node infra/scripts/failover-docker.mjs status
```

**Ce que tu vois :**

```
[fo] db-primary  role=primary
[fo] db-standby  role=standby
```

**Ce que tu dis :**
> « db-primary est réparé. Le watchdog l'a reconstruit comme réplica, a attendu
> qu'il ait rattrapé les données, puis lui a **rendu son rôle principal**.
> On est revenu **exactement** à la topologie de départ, sans intervention. »

---

### Scénario 6 — Les deux bases tombées → site indisponible (≈ 2 min)

On coupe **les deux** bases : plus aucun serveur de données.

**Terminal 2 :**

```powershell
docker compose stop db-primary db-standby
Start-Sleep -Seconds 20
Invoke-WebRequest http://localhost:8080/health | Select-Object StatusCode
Invoke-RestMethod http://localhost:8080/health
```

**Ce que tu vois :**

```
StatusCode : 503
status     : degraded
db         : @{connected=False; latencyMs=...}
```

**Et dans le navigateur** : sur http://localhost/ une **bande rouge** apparaît
en haut : **« Base de données indisponible »**.

Le **Terminal 1** affiche :

```
[wd] db-primary=down  db-standby=down  :: aucun noeud actif (site = base indisponible)
```

**Ce que tu dis :**
> « Quand toute la couche données est hors service, la sonde `/health` renvoie
> **503** et le site affiche un **bandeau d'alerte** à l'utilisateur.
> C'est une dégradation **contrôlée et visible**, pas un plantage silencieux. »

Puis on répare, **un nœud à la fois** :

```powershell
docker compose start db-primary
Start-Sleep -Seconds 18
Invoke-RestMethod http://localhost:8080/health
```

**Ce que tu vois :** `status : ok` → le site **redevient opérationnel**.
(Laisse le watchdog reconstruire automatiquement le standby : regarde le Terminal 1
afficher `reconstruction automatique en standby` puis `nominal`.)

**Ce que tu dis :**
> « On peut rallumer les nœuds dans **n'importe quel ordre** : dès qu'un nœud
> valide est là, le service reprend, et le watchdog remet la réplication en place. »

---

### Scénario 7 — Prouver la réplication (≈ 3 min)

**a) Qui est primaire / standby ?**

```powershell
node infra/scripts/failover-docker.mjs status
```

**b) La réplication est-elle synchrone ? (sur le primaire)**

```powershell
docker compose exec -T db-primary psql -U postgres -d depot -c "SHOW synchronous_commit;"
docker compose exec -T db-primary psql -U postgres -d depot -c "SELECT application_name, state, sync_state FROM pg_stat_replication;"
```

**Ce que tu vois :** `remote_apply` et `state=streaming`, `sync_state=quorum`
→ **réplication synchrone** (RPO = 0).

**c) Le standby est bien en LECTURE SEULE** (démo classique) :

```powershell
docker compose exec -T db-standby psql -U postgres -d depot -c "BEGIN; INSERT INTO contacts (id,name,email,subject,message) VALUES ('t','t','t@t.t','t','t'); ROLLBACK;"
```

**Ce que tu vois** (c'est **normal** et **voulu**) :

```
ERROR:  cannot execute INSERT in a read-only transaction
```

**Ce que tu dis :**
> « Le réplica est en lecture seule : toute écriture est refusée. Ce n'est pas
> un bug, c'est la garantie qu'on ne peut pas écrire sur les deux nœuds en même
> temps (protection contre le split-brain). »

**d) Voir les données réelles** (les 8 produits) :

```powershell
docker compose exec -T db-primary psql -U postgres -d depot -c "SELECT title, price, stock FROM products ORDER BY title;"
```

---

### Scénario 8 — Persistance des données (≈ 1 min)

**Ce que tu tapes :**

```powershell
docker volume ls
docker volume inspect depot_db-primary-data
```

**Ce que tu dis :**
> « Les données ne sont **pas** dans les conteneurs, mais dans des **volumes
> Docker nommés** (`depot_db-primary-data` et `depot_db-standby-data`).
> C'est pour ça qu'on peut supprimer/recréer un conteneur sans perdre les données. »

> ⚠️ **À savoir** : la réplication **n'est pas** une sauvegarde. Un `DELETE`
> accidentel se réplique **instantanément** sur le réplica. Pour une vraie
> sauvegarde, on fait un `pg_dump` (voir §9).

---

## 6. Les questions probables de la prof

| Question | Réponse courte |
| --- | --- |
| **Quels sont les 4 niveaux ?** | 1 frontend (nginx) · 3 load balancer (HAProxy) · 2 applicatif (app-1/app-2 Node) · 4 données (PostgreSQL primaire + standby). |
| **Comment évitez-vous le point unique de défaillance ?** | Chaque tier est dupliqué : 2 apps derrière le LB, 2 bases en réplication. |
| **Que se passe-t-il si app-1 tombe ?** | HAProxy redirige tout vers app-2 (`option redispatch`) → **aucune coupure**. |
| **Que se passe-t-il si la base primaire tombe ?** | Le **watchdog** promeut le standby et repointe `lb:6432` → **RTO ≈ 5 s**. |
| **Combien de données sont perdues ?** | **RPO = 0** grâce à la réplication **synchrone** (`remote_apply`). |
| **Comment évitez-vous le split-brain ?** | On **arrête et confirme l'arrêt** de l'ancien primaire (**fence**) **avant** de promouvoir l'autre. |
| **Les applications changent-elles de config après un failover ?** | **Non** : elles pointent toujours `lb:6432`, c'est HAProxy qui redirige. |
| **Comment l'utilisateur voit-il une panne ?** | Un **bandeau** dans la boutique et le dashboard (polling de `/health` toutes les 5 s). |
| **Différence `/health` et `/health/live` ?** | `/health/live` = le **process app** vit (utilisé par le LB). `/health` = la **base** répond (200/503). |
| **Où sont les données ?** | Volumes Docker nommés : `depot_db-primary-data` / `depot_db-standby-data`. |
| **Comment revenir à l'état initial après une bascule ?** | Le **watchdog** le fait tout seul (switchover). En manuel : `rejoin` puis `sync`. |
| **Que se passe-t-il si les 2 bases tombent ?** | `/health` → 503, bandeau « base indisponible » ; on rallume les nœuds un par un. |
| **RPO / RTO ?** | RPO = **0**, RTO ≈ **5 à 8 s**. |

---

## 7. Dépannage express

| Symptôme | Solution |
| --- | --- |
| `docker compose up` : `no such host` | Relance **sans** `--build` : `docker compose up -d` |
| Le failover boucle (« bascule en cours… ») | Un HAProxy/Node natif bloque un port : `Get-Process haproxy,node -ErrorAction SilentlyContinue \| Stop-Process -Force` |
| Une app ne redémarre pas | `docker compose start app-1` (ou `app-2`) |
| `INSERT ... read-only transaction` | Normal si tu as visé le **standby**. Vise `db-primary` ou `lb:6432`. |
| Le bandeau n'apparaît pas sur le site | Le frontend n'a pas été reconstruit : `docker compose up -d --build web` |
| Tout est cassé, je veux repartir propre | `docker compose down -v` puis refaire §2 |
| Le watchdog ne réagit pas | Vérifie qu'il tourne (Terminal 1) ; sinon relance `node infra/scripts/watchdog-docker.mjs --interval=3000` |

> **Pour arrêter le watchdog** : clique sur le Terminal 1 et fais **Ctrl + C**.

---

## 8. Arrêter / refaire la démo

```powershell
# Arrêter le watchdog : Ctrl+C dans le Terminal 1

# Arrêter le projet (les données sont conservées)
docker compose down

# Tout réinitialiser (supprime AUSSI les données) — pour rejouer de zéro
docker compose down -v
docker compose up -d --build
Start-Sleep -Seconds 20
docker compose exec -T app-1 npm run seed
docker compose exec -T app-1 npm run seed:admin
node infra/scripts/failover-docker.mjs sync
```

---

## 9. Aide-mémoire

### Démarrage
```powershell
docker compose up -d --build
Start-Sleep -Seconds 20
docker compose exec -T app-1 npm run seed
docker compose exec -T app-1 npm run seed:admin
node infra/scripts/failover-docker.mjs sync
```

### URLs
| Service | URL | Login |
| --- | --- | --- |
| Boutique | http://localhost/ | — |
| Dashboard admin | http://localhost:8081/ | admin / admin123 |
| Stats HAProxy | http://localhost:8404/ | admin / depotstats |
| Santé API | http://localhost:8080/health | — |

### Supervision & réparation de la base
```powershell
node infra/scripts/watchdog-docker.mjs --interval=3000   # supervision auto (Ctrl+C pour stop)
node infra/scripts/watchdog-docker.mjs --once            # un seul cycle (diagnostic)
node infra/scripts/failover-docker.mjs status            # qui est primaire ?
node infra/scripts/failover-docker.mjs sync              # réplication synchrone
node infra/scripts/failover-docker.mjs failover          # bascule manuelle
node infra/scripts/failover-docker.mjs rejoin            # réintégrer un nœud
```

### Provoquer des pannes (démo)
```powershell
docker compose kill app-1                 # panne d'un serveur applicatif
docker compose stop db-primary            # panne de la base principale
docker compose start db-primary           # réparation -> switchover auto
docker compose stop db-primary db-standby # panne totale de la base
```

### Base de données
```powershell
# Lister les tables (db1 / db2)
docker compose exec -T db-primary psql -U postgres -d depot -c "\dt"
docker compose exec -T db-standby psql -U postgres -d depot -c "\dt"

# Voir les produits
docker compose exec -T db-primary psql -U postgres -d depot -c "SELECT title, price, stock FROM products;"

# Sauvegarde / restauration
docker compose exec -T db-primary pg_dump -U postgres -d depot > backup.sql
```

### Mots de passe (rappel)
| Usage | Identifiant | Mot de passe |
| --- | --- | --- |
| Dashboard admin | `admin` (`admin@depot.com`) | `admin123` |
| Stats HAProxy | `admin` | `depotstats` |
| PostgreSQL superutilisateur | `postgres` | `postgres` |
| PostgreSQL applicatif | `depot` | `depot` |
| Réplication | `replicator` | `repl_pass` |

---

> 📚 Pour aller plus loin sur la base de données (toutes les tables, insertions,
> vérifications, FAQ), voir **`GUIDE-DB.md`**.
> Pour l'architecture détaillée et les procédures, voir **`README.md`**.
