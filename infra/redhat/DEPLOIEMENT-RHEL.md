# Déploiement DEPOT Store sur Red Hat Enterprise Linux (RHEL)

> Cible : architecture distribuée **multi-niveaux** (4 tiers) hébergée sur des
> **machines virtuelles RHEL 9**, avec la pile d'outils Red Hat (systemd, SELinux,
> firewalld, dnf/AppStream, Podman en option).
>
> Le prototype natif Windows sert de **référence fonctionnelle** : la logique métier
> (Express, SQL, intégrité, JWT, réplication, failover) est **réutilisée telle quelle**.
>
> ⚠️ RHEL est un **système d'exploitation**, pas un hyperviseur : il faut malgré tout
> un hôte (voir §2). Ce document couvre **P0 (hôte + VMs RHEL)** et la **base RHEL** ;
> les phases P2–P8 sont synthétisées en §6.

---

## 1. Périmètre et principes

| Principe | Détail |
|---|---|
| Isolation par nœud | 1 service = 1 VM RHEL → une panne n'affecte qu'un nœud. |
| Sans état (stateless) | Les backends ne gardent rien en mémoire locale (scaling horizontal). |
| Point d'entrée unique | Les frontends n'appellent QUE HAProxy (`192.168.10.12:8080`). |
| Endpoint DB virtuel | L'app utilise `192.168.10.12:6432` ; le failover repointe HAProxy, jamais l'app. |
| RPO = 0 | Réplication PostgreSQL **synchrone** (`remote_apply`). |
| Sécurité | SELinux en **enforcing**, pare-feu **firewalld**, comptes non-root. |

---

## 2. Choix de l'hôte (RHEL ne s'auto-héberge pas)

| Option | Description | Remarque |
|---|---|---|
| **A — RHEL hôte + KVM/libvirt** (recommandé, 100 % Red Hat) | RHEL 9 comme hyperviseur, VMs créées via `virt-manager` / Cockpit | Le plus « entreprise », tout est Red Hat. Nécessite une machine dédiée. |
| **B — VirtualBox sous Windows** | RHEL 9 en invités dans VirtualBox | Le plus simple sur ton PC Windows actuel. |
| C — Proxmox hôte, invités RHEL | Voir [DEPLOIEMENT-PROXMOX.md](../proxmox/DEPLOIEMENT-PROXMOX.md) | Alternative déjà documentée. |

Dimensionnement hôte minimal : **8 Go RAM, 4 vCPU, ~80 Go disque**.

---

## 3. Plan d'adressage (192.168.10.0/24)

| Nœud | Tier | Rôle | vCPU | RAM | Disque | IP |
|---|---|---|---|---|---|---|
| hôte | — | Hyperviseur | — | — | — | 192.168.10.10 |
| `web` | 1 | nginx (boutique + dashboard) | 1 | 1 Go | 8 Go | 192.168.10.11 |
| `lb` | 3 | haproxy (API 8080, stats 8404, DB 6432) | 1 | 1 Go | 8 Go | 192.168.10.12 |
| `app-1` | 2 | Backend Node — instance 1 | 1 | 1 Go | 10 Go | 192.168.10.21 |
| `app-2` | 2 | Backend Node — instance 2 | 1 | 1 Go | 10 Go | 192.168.10.22 |
| `db-primary` | 4 | PostgreSQL primaire | 2 | 2 Go | 20 Go | 192.168.10.31 |
| `db-standby` | 4 | PostgreSQL réplica (streaming) | 2 | 2 Go | 20 Go | 192.168.10.32 |

Passerelle = routeur du réseau physique (ou l'hôte si réseau isolé). DNS = `1.1.1.1`.

```
Navigateur ─▶ web (.11:80) ─▶ lb (.12:8080) ─▶ app-1 (.21:5001) ┐
                                                └▶ app-2 (.22:5002) ┤
                          app-1/2 ─▶ lb (.12:6432) ─▶ db-primary (.31:5432)
                                                          │ streaming (slot depot_standby)
                                                          ▼
                                                     db-standby (.32:5432)
```

---

## 4. Phase P0 — Obtenir et préparer les VMs RHEL 9

### 4.1 Récupérer l'ISO RHEL

- **Abonnement gratuit Red Hat Developer** (jusqu'à 16 systèmes) : https://developers.redhat.com → *Download RHEL*.
- Récupérer `rhel-9.x-x86_64-dvd.iso`.
- **Alternative sans abonnement** (drop-in binaires compatibles RHEL, parfois tolérée en cours) :
  **Rocky Linux 9** ou **AlmaLinux 9**. Les commandes de ce guide s'appliquent à l'identique.

### 4.2 Créer la VM de référence (`web`)

Via l'assistant de l'hyperviseur (VirtualBox / virt-manager) :

| Paramètre | Valeur |
|---|---|
| Nom | `web` |
| OS | Red Hat Enterprise Linux 9 (64-bit) |
| Disque | 8 Go |
| CPU / RAM | 1 vCPU / 1024 Mo |
| Réseau | ponté (bridged) — pour rejoindre `192.168.10.0/24` |

Pendant l'installation RHEL :
- **Software Selection** : *Minimal Install* (pas d'interface graphique).
- Activer le **compte root** + créer un utilisateur (ex. `depot`) membre de `wheel`.
- Étiqueter la carte réseau (hostname `web`).

### 4.3 Abonnement logiciel (si RHEL, pas Rocky/Alma)

```bash
sudo subscription-manager register --username <ton-login-redhat>
sudo subscription-manager attach --auto
sudo subscription-manager status
sudo dnf update -y
```

> Sans abonnement attaché, `dnf` échoue avec *« This system is not registered »*.
> C'est la principale friction de RHEL par rapport à Rocky/Alma.

### 4.4 Réseau (RHEL utilise **NetworkManager**, pas `/etc/network/interfaces`)

```bash
ip -br a                                  # repérer le nom de l'interface (ex. ens18)
sudo nmcli con mod ens18 ipv4.addresses 192.168.10.11/24 \
                         ipv4.gateway 192.168.10.1 \
                         ipv4.dns 1.1.1.1 \
                         ipv4.method manual
sudo nmcli con up ens18
ip -br a                                  # vérifier 192.168.10.11
```

(Équivalent graphique : `sudo nmtui`.)

### 4.5 Cloner pour les 5 autres VMs

Arrêter la VM de référence, puis cloner 5 fois (VirtualBox : *Clone* ; libvirt : `virt-clone`).
**Changer obligatoirement `hostname` + IP de chaque clone** (sinon conflit d'adresse) :

```bash
sudo hostnamectl set-hostname lb
sudo nmcli con mod ens18 ipv4.addresses 192.168.10.12/24
sudo nmcli con up ens18
```

Répéter selon le §3 : `lb .12`, `app-1 .21`, `app-2 .22`, `db-primary .31`, `db-standby .32`.

---

## 5. Base RHEL commune (sécurité + outillage)

Sur **chaque** VM :

```bash
sudo dnf install -y policycoreutils-python-utils firewalld curl git
sudo systemctl enable --now firewalld chronyd
sudo timedatectl set-timezone Africa/Algiers
getenforce          # doit afficher Enforcing
```

Clé SSH depuis le poste d'admin :

```bash
ssh-copy-id depot@192.168.10.11   # ... etc.
```

> **SELinux reste en `Enforcing`.** Les réglages spécifiques par service sont en §7.
> Pour un test rapide uniquement : `sudo setenforce 0` (à ne PAS laisser en rendu).

---

## 6. Phases P2–P8 (spécificités RHEL)

| Phase | Cible | Paquets / actions RHEL |
|---|---|---|
| **P2** | `web` (.11) | `dnf install -y nginx` ; build des frontends ; `try_files` SPA ; `VITE_API_URL=http://192.168.10.12:8080` ; SELinux §7.1 ; `firewall-cmd` port 80. |
| **P3** | `app-1/.21`, `app-2/.22` | `dnf module enable nodejs:20 && dnf install -y nodejs` ; backend en **service systemd** (`INSTANCE_ID` = app-1/app-2, mêmes `JWT_SEC`/`PASS_SEC`). |
| **P4** | `lb` (.12) | `dnf install -y haproxy` ; `:8080` roundrobin + health check `/health` ; stats `:8404` ; endpoint DB virtuel `:6432` ; SELinux §7.2. |
| **P5** | `db-primary/.31`, `db-standby/.32` | `dnf module enable postgresql:15 && dnf module install -y postgresql:15/server` ; rôle `replicator`, slot `depot_standby`, **synchrone** (`remote_apply`). |
| **P6** | `lb` + db | Adapter `failover.mjs` à RHEL (socket HAProxy via `socat`, `pg_ctl` Linux, `systemctl`), repointage `:6432`, fencing anti split-brain. |
| **P7** | tous | Adapter `monitor.mjs` + rejouer les **tests de défaillance 1–4** sur la topologie distribuée. |
| **P8** | rapport | Diagrammes, procédure, résultats. |

> **Option HA « Red Hat »** : Pacemaker/Corosync (`dnf install pcs pacemaker corosync`) avec un
> `pcs resource` pour PostgreSQL. Plus « entreprise » que notre failover scripté, mais nettement
> plus lourd — à mentionner comme évolution, pas obligatoire pour le rendu.

---

## 7. SELinux & firewalld — le point sensible de RHEL

### 7.1 nginx (VM `web`)

nginx est confiné (`httpd_t`) : le reverse-proxy vers un amont distant est bloqué par défaut.

```bash
# Autoriser nginx à ouvrir des connexions réseau sortantes (proxy vers HAProxy/backends)
sudo setsebool -P httpd_can_network_connect 1
# Si le contenu web est ailleurs que /usr/share/nginx :
sudo semanage fcontext -a -t httpd_sys_content_t "/srv/depot(/.*)?"
sudo restorecon -Rv /srv/depot
```

### 7.2 haproxy (VM `lb`)

HAProxy doit écouter sur des ports non standard et joindre les backends + la base.

```bash
# Autoriser haproxy à se connecter à n'importe quel port distant (backends + PG)
sudo setsebool -P haproxy_connect_any 1
# Déclarer les ports d'écoute non standard (8080, 8404, 6432) comme ports « http »
sudo semanage port -a -t http_port_t -p tcp 8080   || sudo semanage port -m -t http_port_t -p tcp 8080
sudo semanage port -a -t http_port_t -p tcp 8404   || sudo semanage port -m -t http_port_t -p tcp 8404
# 6432 est du TCP brut (frontend mode tcp) : type générique suffisant
sudo semanage port -a -t haproxy_port_t -p tcp 6432 || sudo semanage port -m -t haproxy_port_t -p tcp 6432
```

### 7.3 PostgreSQL (VMs `db-*`)

Si le `PGDATA` reste dans l'emplacement par défaut (`/var/lib/pgsql/15/data`), SELinux est déjà correct.

```bash
sudo semanage fcontext -a -t postgresql_db_t "/var/lib/pgsql/15/data(/.*)?"
sudo restorecon -Rv /var/lib/pgsql/15/data
```

### 7.4 firewalld — règles par VM

```bash
# --- web (.11) ---
sudo firewall-cmd --permanent --add-service=http --add-service=https
sudo firewall-cmd --permanent --add-service=ssh

# --- lb (.12) ---
sudo firewall-cmd --permanent --add-port=8080/tcp --add-port=8404/tcp --add-port=6432/tcp
sudo firewall-cmd --permanent --add-service=ssh

# --- app-1 (.21) / app-2 (.22) : n'accepter QUE le load balancer ---
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.12 port port=5001 protocol=tcp accept'   # app-1 (5002 pour app-2)
sudo firewall-cmd --permanent --add-service=ssh

# --- db-primary (.31) / db-standby (.32) : PostgreSQL restreint ---
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.21 port port=5432 protocol=tcp accept'
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.22 port port=5432 protocol=tcp accept'
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.12 port port=5432 protocol=tcp accept'
sudo firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source address=192.168.10.32 port port=5432 protocol=tcp accept'  # réplication
sudo firewall-cmd --permanent --add-service=ssh

# Appliquer :
sudo firewall-cmd --reload
```

---

## 8. Différences avec le prototype Windows

| Élément | Windows (prototype) | RHEL (cible) |
|---|---|---|
| Gestion réseau | — | **NetworkManager** (`nmcli`/`nmtui`) |
| Orchestration | `.mjs` (`taskkill`, `pg_ctl.exe`, `C:\...`) | **systemd** + `pg_ctl` Linux + `kill` |
| Socket HAProxy | TCP `127.0.0.1:9999` | socket Unix + `socat` |
| Sécurité OS | — | **SELinux (enforcing)** + **firewalld** |
| Conteneurs (option) | — | **Podman** (natif RHEL, pas Docker) |
| **Logique applicative** | — | **inchangée** |

---

## 9. Dépannage rapide

| Symptôme | Piste |
|---|---|
| `dnf` refuse d'installer | système non abonné → `subscription-manager` ; ou utiliser Rocky/Alma. |
| Service qui démarre puis « permission denied » | **SELinux** → `sudo ausearch -m avc -ts recent` / `sealert -a /var/log/audit/audit.log`. |
| Impossible de joindre un port | **firewalld** → `sudo firewall-cmd --list-all`. |
| nginx renvoie 502 | `httpd_can_network_connect` non activé (§7.1). |
| HAProxy ne bind pas `:8080` | port non déclaré dans SELinux (§7.2). |
| Clone avec la même IP | `nmcli` non reconfiguré (§4.5). |
| Horloge décalée | `chronyd` arrêté → JWT invalides, réplication instable. |
