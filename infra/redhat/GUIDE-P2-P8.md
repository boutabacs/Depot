# DEPOT Store sur RHEL — Guide complet des étapes restantes (P2 → P8)

> Prérequis : 6 VMs RHEL 9 créées (P0/P1) — `web .11`, `lb .12`, `app-1 .21`, `app-2 .22`,
> `db-primary .31`, `db-standby .32` — réseau Host-only `192.168.10.0/24`,
> SELinux `Enforcing`, firewalld actif, clés SSH (host ↔ VMs) en place.
>
> Éléments réels du dépôt utilisés :
>
> - backend : `back-end/server.js` (Express), lit `.env` (`PORT`, `INSTANCE_ID`, `DATABASE_URL`, `JWT_SEC`, `PASS_SEC`…)
> - frontends : `front-end/` (boutique) et `dashboard/` (admin), Vite → `dist/`, variable **`VITE_API_URL`**
> - schéma SQL : `infra/pg/schema.sql`
> - secrets de labo : DB `depot` / user `depot` / pass `depot` — réplication `replicator` / `repl_pass` — slot `depot_standby`

---

## 0. Récapitulatif (topologie + identifiants)

| Nœud       | IP            | Rôle                | Ports                                         |
| ---------- | ------------- | ------------------- | --------------------------------------------- |
| web        | 192.168.10.11 | nginx               | 80 (boutique), 8081 (admin)                   |
| lb         | 192.168.10.12 | haproxy             | 8080 (API), 8404 (stats), 6432 (DB virtuelle) |
| app-1      | 192.168.10.21 | Node backend        | 5001                                          |
| app-2      | 192.168.10.22 | Node backend        | 5002                                          |
| db-primary | 192.168.10.31 | PostgreSQL primaire | 5432                                          |
| db-standby | 192.168.10.32 | PostgreSQL réplica  | 5432                                          |

Flux de code (rappel) :

```
back-end/        → app-1, app-2      (service systemd, port 5001/5002)
front-end/dist   → web:/srv/depot/shop   (nginx :80)
dashboard/dist   → web:/srv/depot/admin  (nginx :8081)
infra/pg/schema.sql → db-primary
```

---

## P2 — Nginx + frontends (VM `web` .11)

### 2.1 Construire les frontends (sur ton PC Windows)

Les variables Vite sont **figées au build** → pointer vers le LB **avant** de compiler.

Dans `front-end/.env` et `dashboard/.env` :

```
VITE_API_URL=http://192.168.10.12:8080/api/v1
```

Puis :

```powershell
cd front-end ;  npm install ; npm run build      # produit front-end/dist
cd ..\dashboard ; npm install ; npm run build    # produit dashboard/dist
```

### 2.2 Copier les builds vers la VM `web`

```powershell
scp -r front-end/dist depot@192.168.10.11:/tmp/shop
scp -r dashboard/dist depot@192.168.10.11:/tmp/admin
```

### 2.3 Installer et configurer nginx (dans `web`)

```bash
sudo dnf install -y nginx
sudo mkdir -p /srv/depot/shop /srv/depot/admin
sudo cp -r /tmp/shop/.  /srv/depot/shop/
sudo cp -r /tmp/admin/. /srv/depot/admin/
sudo chown -R root:root /srv/depot
```

Fichier **`/etc/nginx/conf.d/depot.conf`** :

```nginx
server {
    listen 80;
    server_name _;
    root /srv/depot/shop;
    index index.html;
    location / { try_files $uri $uri/ /index.html; }
}
server {
    listen 8081;
    server_name _;
    root /srv/depot/admin;
    index index.html;
    location / { try_files $uri $uri/ /index.html; }
}
```

### 2.4 SELinux + firewalld

```bash
# Contexte SELinux pour le contenu servi
sudo semanage fcontext -a -t httpd_sys_content_t "/srv/depot(/.*)?"
sudo restorecon -Rv /srv/depot
# Déclarer le port 8081 comme port web
sudo semanage port -a -t http_port_t -p tcp 8081
# Pare-feu
sudo firewall-cmd --permanent --add-service=http --add-port=8081/tcp
sudo firewall-cmd --reload
```

### 2.5 Démarrer + vérifier

```bash
sudo systemctl enable --now nginx
curl -I http://localhost/            # 200
curl -I http://localhost:8081/       # 200
```

Depuis le PC : http://192.168.10.11/ (boutique) et http://192.168.10.11:8081/ (admin).

> La page peut afficher des erreurs réseau pour l'instant — normal, le LB/P3+P4 ne sont pas encore déployés.

---

## P3 — Backends Node en service systemd (VMs `app-1` .21 et `app-2` .22)

À faire **sur les deux VMs**, seules 2 valeurs changent (`PORT`, `INSTANCE_ID`).

### 3.1 Installer Node.js

```bash
sudo dnf module reset nodejs -y
sudo dnf module enable nodejs:20 -y
sudo dnf install -y nodejs
node -v   # v20.x
```

### 3.2 Déployer le code

```bash
sudo mkdir -p /opt/depot
sudo chown depot:depot /opt/depot
# depuis ton PC (PowerShell), pour chaque VM app-1 / app-2 :
```

```powershell
scp -r back-end depot@192.168.10.21:/opt/depot/
scp -r back-end depot@192.168.10.22:/opt/depot/
```

Puis dans chaque VM :

```bash
cd /opt/depot/back-end
npm ci --omit=dev
```

### 3.3 Fichier `.env` (spécifique par instance)

`app-1` → **`/opt/depot/back-end/.env`** :

```
PORT=5001
INSTANCE_ID=app-1
DATABASE_URL=postgres://depot:depot@192.168.10.12:6432/depot
PG_POOL_MAX=10
PASS_SEC=depot-enc-key-CHANGE-ME
JWT_SEC=depot-jwt-secret-CHANGE-ME
STRIPE_SECRET_KEY=sk_test_xxx
EMAIL_USER=
EMAIL_PASS=
```

`app-2` → même fichier avec `PORT=5002` et `INSTANCE_ID=app-2`.

> **`PASS_SEC` et `JWT_SEC` doivent être IDENTIQUES sur les deux instances**, sinon l'authentification casse quand le LB change d'instance.

### 3.4 Unité systemd

Fichier **`/etc/systemd/system/depot-api.service`** :

```ini
[Unit]
Description=DEPOT Store API (Node backend)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=depot
WorkingDirectory=/opt/depot/back-end
ExecStart=/usr/bin/node server.js
Restart=on-failure
RestartSec=2

[Install]
WantedBy=multi-user.target
```

### 3.5 Pare-feu (n'accepter QUE le load balancer)

```bash
# app-1 (5001) :
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.12 port port=5001 protocol=tcp accept'
# app-2 (5002) :
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.12 port port=5002 protocol=tcp accept'
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --reload
```

### 3.6 Démarrer + vérifier

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now depot-api
sudo systemctl status depot-api --no-pager
curl -s http://localhost:5001/health | jq   # sur app-1  (5002 sur app-2)
```

Attendu : `{"status":"ok","instanceId":"app-1",...,"db":{"connected":true}}`.

> `db.connected` peut être `false` tant que P4/P5 ne sont pas faits — normal à ce stade.

---

## P4 — HAProxy (VM `lb` .12)

### 4.1 Installer

```bash
sudo dnf install -y haproxy socat
```

### 4.2 Configuration **`/etc/haproxy/haproxy.cfg`** (remplacer tout)

```
global
    log stdout local0
    maxconn 2000
    stats socket /var/lib/haproxy/stats mode 660 level admin
    user haproxy
    group haproxy

defaults
    log     global
    mode    http
    option  httplog
    option  dontlognull
    retries 3
    timeout connect 3s
    timeout client  30s
    timeout server  30s
    timeout check   2s

# --- Entrée API publique (les frontends n'appellent QUE ceci) ---
frontend http_in
    bind *:8080
    mode http
    option forwardfor
    default_backend app_servers

backend app_servers
    mode http
    balance roundrobin
    option httpchk GET /health
    http-check expect status 200
    default-server inter 2s fall 3 rise 2
    server app-1 192.168.10.21:5001 check
    server app-2 192.168.10.22:5002 check

# --- Endpoint DB virtuel (repointé au failover) ---
frontend db_in
    bind *:6432
    mode tcp
    option tcplog
    default_backend db_active

backend db_active
    mode tcp
    server db 192.168.10.31:5432 check

# --- Statistiques authentifiées ---
listen stats
    bind *:8404
    mode http
    stats enable
    stats uri /
    stats refresh 5s
    stats auth admin:depotstats
```

### 4.3 SELinux (indispensable sur RHEL)

```bash
sudo setsebool -P haproxy_connect_any 1
# Ports non standard
sudo semanage port -a -t http_port_t    -p tcp 8080 || sudo semanage port -m -t http_port_t    -p tcp 8080
sudo semanage port -a -t http_port_t    -p tcp 8404 || sudo semanage port -m -t http_port_t    -p tcp 8404
sudo semanage port -a -t haproxy_port_t -p tcp 6432 || sudo semanage port -m -t haproxy_port_t -p tcp 6432
```

> Si `haproxy_port_t` est inconnu : `sudo semanage port -a -t unreserved_port_t -p tcp 6432`.

### 4.4 Pare-feu

```bash
sudo firewall-cmd --permanent --add-port=8080/tcp --add-port=8404/tcp --add-port=6432/tcp
sudo firewall-cmd --permanent --add-service=ssh
sudo firewall-cmd --reload
```

### 4.5 Démarrer + vérifier

```bash
sudo systemctl enable --now haproxy
sudo systemctl status haproxy --no-pager
# Le LB doit répartir sur app-1 et app-2 :
for i in $(seq 1 4); do curl -s http://localhost:8080/health | grep -o '"instanceId":"[^"]*"'; done
# Stats admin : http://192.168.10.12:8404/  (admin / depotstats)
```

---

## P5 — PostgreSQL primaire + réplica (VMs `db-primary` .31, `db-standby` .32)

### 5.1 Installer PostgreSQL (sur LES DEUX)

```bash
sudo dnf module reset postgresql -y
sudo dnf module enable postgresql:15 -y
sudo dnf module install -y postgresql:15/server
sudo postgresql-setup --initdb
sudo systemctl enable --now postgresql
```

> Chemin des données : **`/var/lib/pgsql/data`** (déjà étiqueté SELinux correctement).

### 5.2 Paramétrage commun aux deux — `/var/lib/pgsql/data/postgresql.conf`

```
listen_addresses = '*'
wal_level = replica
max_wal_senders = 10
wal_keep_size = 128MB
hot_standby = on
```

> **Ne pas** activer le mode synchrone maintenant (sinon les écritures bloqueront tant qu'aucun réplica n'est connecté). On l'active en 5.6.

### 5.3 `pg_hba.conf` (sur LES DEUX) — ajouter à la fin

```
# Réplication
host    replication   replicator   192.168.10.32/32   scram-sha-256
# Application (depot) + admin
host    all           all          192.168.10.0/24    scram-sha-256
```

### 5.4 Base, utilisateurs, schéma (sur `db-primary`)

```bash
sudo systemctl restart postgresql
sudo -u postgres psql -c "CREATE ROLE depot LOGIN PASSWORD 'depot';"
sudo -u postgres psql -c "CREATE DATABASE depot OWNER depot;"
sudo -u postgres psql -c "CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'repl_pass';"
```

Copier le schéma depuis ton PC :

```powershell
scp infra/pg/schema.sql depot@192.168.10.31:/tmp/
```

Puis sur `db-primary` :

```bash
PGPASSWORD=depot psql -h 127.0.0.1 -U depot -d depot -f /tmp/schema.sql
```

### 5.5 Préparer le réplica (sur `db-standby`)

⚠️ **D'abord** créer le slot sur le primaire :

```bash
# sur db-primary
sudo -u postgres psql -c "SELECT pg_create_physical_replication_slot('depot_standby');"
```

Puis sur `db-standby` :

```bash
sudo systemctl stop postgresql
sudo rm -rf /var/lib/pgsql/data/*
sudo -u postgres PGPASSWORD=repl_pass pg_basebackup \
  -h 192.168.10.31 -D /var/lib/pgsql/data \
  -U replicator -X stream -S depot_standby -P -R
# Forcer le bon application_name (sert à synchronous_standby_names)
sudo sed -i "s/application_name=[^']*/application_name=depot_standby/" /var/lib/pgsql/data/postgresql.auto.conf
grep primary_conninfo /var/lib/pgsql/data/postgresql.auto.conf
sudo systemctl start postgresql
```

> `-R` crée automatiquement `standby.signal` + `primary_conninfo`.

### 5.6 Activer la réplication SYNCHRONE (sur `db-primary`, APRÈS que le réplica soit connecté)

```bash
sudo -u postgres psql -c "ALTER SYSTEM SET synchronous_commit = 'remote_apply';"
sudo -u postgres psql -c "ALTER SYSTEM SET synchronous_standby_names = 'ANY 1 (depot_standby)';"
sudo -u postgres psql -c "SELECT pg_reload_conf();"
```

### 5.7 Vérifications

```bash
# Sur db-primary :
sudo -u postgres psql -c "SELECT application_name, state, sync_state FROM pg_stat_replication;"
#   -> state=streaming, sync_state=quorum   (RPO = 0)
sudo -u postgres psql -c "SHOW synchronous_commit;"        # remote_apply
# Sur db-standby :
sudo -u postgres psql -c "SELECT pg_is_in_recovery();"     # t
```

Pare-feu (les deux) :

```bash
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.21 port port=5432 protocol=tcp accept'
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.22 port port=5432 protocol=tcp accept'
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.12 port port=5432 protocol=tcp accept'
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.32 port port=5432 protocol=tcp accept'
sudo firewall-cmd --reload
```

### 5.8 Injecter les données de départ (depuis `app-1`)

```bash
cd /opt/depot/back-end
npm run seed        # produits
npm run seed:admin  # compte admin (si le script est bien en version PostgreSQL)
```

Test écriture via l'endpoint virtuel (depuis `app-1`) :

```bash
curl -s http://192.168.10.12:6432 -o /dev/null -w "%{http_code}\n" || true
PGPASSWORD=depot psql -h 192.168.10.12 -p 6432 -U depot -d depot -c "SELECT count(*) FROM products;"
```

---

## P6 — Failover (Linux) + repointage HAProxy

Le principe reste celui du prototype (`failover.mjs`) : **détecter → fencer l'ancien primaire →
promouvoir le standby → repointer l'endpoint virtuel `:6432`**, avec **anti split-brain**.

### 6.1 Script **`/opt/depot/scripts/failover.sh`** (à exécuter sur `lb`)

```bash
#!/usr/bin/env bash
set -euo pipefail

PRIMARY=192.168.10.31     # primaire initial
STANDBY=192.168.10.32     # réplica à promouvoir
SOCK=/var/lib/haproxy/stats

psqlc() { ssh postgres@"$1" "sudo -u postgres psql -tA -c \"$2\"" ; }
is_primary() { [ "$(psqlc "$1" 'SELECT pg_is_in_recovery();')" = "f" ] ; }

echo "[1] Détection des rôles…"
echo "   $PRIMARY = $(psqlc $PRIMARY 'SELECT pg_is_in_recovery();' || echo DOWN)"
echo "   $STANDBY = $(psqlc $STANDBY 'SELECT pg_is_in_recovery();' || echo DOWN)"

echo "[2] Fencing de l'ancien primaire (anti split-brain)…"
ssh root@$PRIMARY "systemctl stop postgresql" || true
sleep 2
if ssh root@$PRIMARY "systemctl is-active --quiet postgresql"; then
  echo "ABORT : l'ancien primaire est encore actif -> risque de split-brain"; exit 1
fi

echo "[3] Promotion du réplica…"
ssh postgres@$STANDBY "sudo -u postgres pg_ctl promote -D /var/lib/pgsql/data"
sleep 2
psqlc "$STANDBY" 'SELECT pg_is_in_recovery();'   # doit afficher f

echo "[4] Repointage de l'endpoint virtuel HAProxy (:6432)…"
echo "set server db_active/db addr $STANDBY port 5432" | socat stdio "$SOCK"

echo "[5] Vérification d'écriture via :6432…"
PGPASSWORD=depot psql -h 127.0.0.1 -p 6432 -U depot -d depot -c "SELECT now();"
echo "Failover terminé : nouveau primaire = $STANDBY"
```

```bash
sudo mkdir -p /opt/depot/scripts
sudo chmod +x /opt/depot/scripts/failover.sh
# Prérequis : SSH sans mot de passe lb -> db-*, et socat installé (§4.1)
```

### 6.2 Réintégrer l'ancien primaire comme réplica

Sur l'ancien primaire (ex. `.31`), le reconstruire en standby du **nouveau** primaire (`.32`) :

```bash
sudo systemctl stop postgresql
sudo rm -rf /var/lib/pgsql/data/*
sudo -u postgres PGPASSWORD=repl_pass pg_basebackup \
  -h 192.168.10.32 -D /var/lib/pgsql/data -U replicator -X stream -S depot_standby -P -R
sudo sed -i "s/application_name=[^']*/application_name=depot_standby/" /var/lib/pgsql/data/postgresql.auto.conf
sudo systemctl start postgresql
# puis ré-activer le mode synchrone sur le nouveau primaire (.32) :
ssh postgres@192.168.10.32 "sudo -u postgres psql -c \"ALTER SYSTEM SET synchronous_standby_names = 'ANY 1 (depot_standby)';\" -c 'SELECT pg_reload_conf();'"
```

---

## P7 — Supervision + tests de défaillance

### 7.1 Script **`/opt/depot/scripts/monitor.sh`** (sur `lb`)

```bash
#!/usr/bin/env bash
echo "== Tier 2 : backends =="
for p in 5001 5002; do
  echo -n "  :$p -> "; curl -s -m2 "http://192.168.10.$([ $p = 5001 ] && echo 21 || echo 22):$p/health" | head -c 120; echo
done
echo "== Tier 3 : HAProxy =="
echo "show stat" | socat stdio /var/lib/haproxy/stats | awk -F, 'NR>1 && $1=="app_servers"{print "  "$2" status="$18}'
echo "== Tier 4 : réplication =="
for h in 31 32; do
  echo -n "  192.168.10.$h -> "
  ssh postgres@192.168.10.$h "sudo -u postgres psql -tA -c 'SELECT CASE WHEN pg_is_in_recovery() THEN \"standby\" ELSE \"primaire\" END'" 2>/dev/null || echo DOWN
done
echo "== Tier 1 : nginx =="
curl -s -o /dev/null -w "  boutique :80 -> %{http_code}\n" http://192.168.10.11/
curl -s -o /dev/null -w "  admin :8081 -> %{http_code}\n" http://192.168.10.11:8081/
```

### 7.2 Tests de défaillance (les 4 exigés)

| #     | Test                         | Commande                                                                                        | Résultat attendu                                                                        |
| ----- | ---------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **1** | Panne d'une instance backend | `ssh app-1 'sudo systemctl stop depot-api'` puis boucle `curl http://192.168.10.12:8080/health` | 100 % des réponses OK, `instanceId` = uniquement `app-2` ; HAProxy draine `app-1`.      |
| **2** | Retour de l'instance         | `ssh app-1 'sudo systemctl start depot-api'` puis reboucle                                      | `app-1` réapparaît automatiquement (rise).                                              |
| **3** | Panne du primaire DB         | arrêter `db-primary`, lancer `failover.sh`                                                      | Bascule OK, écriture via `:6432` sans changer `DATABASE_URL`, **aucune perte** (RPO=0). |
| **4** | Réintégration du nœud        | étape 6.2                                                                                       | Ancien primaire redevient réplica `streaming / quorum`.                                 |

Exemple de boucle de vérification (test 1) :

```bash
for i in $(seq 1 20); do curl -s http://192.168.10.12:8080/health | grep -o '"instanceId":"[^"]*"'; sleep 0.5; done
```

### 7.3 Test de non-régression fonctionnelle (intégrité)

Depuis `app-1`, avec un token utilisateur : créer une commande avec un `amount` falsifié → vérifier que le montant est **recalculé serveur**, que le **stock** diminue, et que le **rejeu** (même clé d'idempotence) ne décrémente pas deux fois. (Le harnais `infra/scripts/test-order-integrity.mjs` du prototype peut être adapté en pointant `DATABASE_URL` sur `192.168.10.12:6432`.)

---

## P8 — Rapport et livrables

À inclure dans le rapport final :

1. **Schéma logique** des 4 niveaux + **schéma physique Proxmox/VirtualBox** (hôte = 6 VMs RHEL).
2. **Plan d'adressage** et flux (P2 §0).
3. **Choix techniques** : RHEL 9 (systemd, SELinux, firewalld), HAProxy, PostgreSQL streaming synchrone.
4. **Procédure de déploiement** (reprise de P0→P7).
5. **Résultats des 4 tests de défaillance** (RTO/RPO mesurés).
6. **Supervision** : captures de `monitor.sh`, stats HAProxy `:8404`.
7. **Justification de l'outil** : pourquoi RHEL (exigence prof) vs Proxmox/Docker (comparatif étudié).
8. **Limites** : failover semi-automatique (script fencé, pas de Patroni) ; possibilité d'évoluer vers Pacemaker/Corosync (option « Red Hat HA »).

---

## Annexe — Ordre d'exécution (checklist)

```
[ ] P2  web  : nginx + frontends        → http://192.168.10.11/  et  :8081/
[ ] P3  app-1/app-2 : node + systemd    → /health local OK (instanceId distinct)
[ ] P4  lb   : haproxy                  → :8080 répartit sur app-1/app-2 ; :8404 stats
[ ] P5  db-* : postgres + réplication   → pg_stat_replication = streaming/quorum
[ ] P3bis app : npm run seed            → produits présents
[ ] P6  lb   : failover.sh              → bascule testée
[ ] P7  tous : monitor.sh + 4 tests     → sain
[ ] P8  rapport
```

### Pièges RHEL les plus fréquents

| Symptôme                             | Cause                                    | Correctif                                 |
| ------------------------------------ | ---------------------------------------- | ----------------------------------------- |
| nginx 403 sur `/srv/depot`           | contexte SELinux                         | `semanage fcontext` + `restorecon` (§2.4) |
| haproxy ne démarre pas / ne bind pas | port interdit par SELinux                | `semanage port` (§4.3)                    |
| backends injoignables                | firewalld                                | règle rich source `192.168.10.12` (§3.5)  |
| écriture DB bloquée                  | `synchronous_standby_names` sans réplica | l'activer **après** 5.5 (§5.6)            |
| `dnf` refuse d'installer             | non abonné                               | `subscription-manager` ou Rocky/Alma      |
| auth cassée via LB                   | `JWT_SEC`/`PASS_SEC` différents          | mêmes valeurs sur app-1 et app-2 (§3.3)   |
