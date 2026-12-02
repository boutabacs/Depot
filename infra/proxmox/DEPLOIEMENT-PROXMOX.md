# Déploiement DEPOT Store sur Proxmox VE

> Cible : architecture distribuée **multi-niveaux** (4 tiers) hébergée sur des
> **machines virtuelles Proxmox**, conformément à la consigne (Proxmox recommandé).
> Le travail natif Windows déjà réalisé sert de **prototype/lab** : la logique
> métier (Express, SQL, intégrité, JWT, réplication, failover) est **réutilisée telle quelle**.
>
> Phases couvertes par ce document : **P0 (hôte)** et **P1 (création des VMs)**.
> Les phases P2–P8 (services, failover, tests, rapport) sont décrites en fin de document.

---

## 1. Périmètre et principes

| Principe              | Détail                                                                           |
| --------------------- | -------------------------------------------------------------------------------- |
| Isolation par nœud    | 1 service = 1 VM → une panne n'affecte qu'un nœud.                               |
| Sans état (stateless) | Les backends ne gardent rien en mémoire locale (scaling horizontal).             |
| Point d'entrée unique | Les frontends n'appellent QUE HAProxy (`192.168.10.12:8080`).                    |
| Endpoint DB virtuel   | L'app utilise `192.168.10.12:6432` ; le failover repointe HAProxy, jamais l'app. |
| RPO = 0               | Réplication PostgreSQL **synchrone** (`remote_apply`).                           |

---

## 2. Prérequis matériels / hôte

Deux scénarios acceptés :

- **A — Machine physique dédiée** (recommandé) : installer Proxmox VE directement.
- **B — Proxmox imbriqué** dans VirtualBox/VMware (pour un rendu) : activer la
  virtualisation imbriquée (sur VirtualBox : `VBoxManage modifyvm <vm> --nested-hw-virt on`).

Dimensionnement minimal de l'hôte : **8 Go RAM, 4 vCPU, ~80 Go disque, 1 carte réseau**.

---

## 3. Plan d'adressage (vmbr0 — 192.168.10.0/24)

| Nœud         | Tier | Rôle                                    | vCPU | RAM  | Disque | IP            |
| ------------ | ---- | --------------------------------------- | ---- | ---- | ------ | ------------- |
| `pve` (hôte) | —    | Hyperviseur + bridge                    | —    | —    | —      | 192.168.10.10 |
| `web`        | 1    | Nginx (boutique + dashboard)            | 1    | 1 Go | 8 Go   | 192.168.10.11 |
| `lb`         | 3    | HAProxy (API 8080, stats 8404, DB 6432) | 1    | 1 Go | 8 Go   | 192.168.10.12 |
| `app-1`      | 2    | Backend Node — instance 1               | 1    | 1 Go | 10 Go  | 192.168.10.21 |
| `app-2`      | 2    | Backend Node — instance 2               | 1    | 1 Go | 10 Go  | 192.168.10.22 |
| `db-primary` | 4    | PostgreSQL primaire                     | 2    | 2 Go | 20 Go  | 192.168.10.31 |
| `db-standby` | 4    | PostgreSQL réplica (streaming)          | 2    | 2 Go | 20 Go  | 192.168.10.32 |

Passerelle = routeur du réseau physique (ou l'hôte `192.168.10.10` si réseau isolé).
DNS = `1.1.1.1` (ou serveur local).

**Flux applicatifs :**

```
Navigateur ──▶ web (.11:80)  ──▶  lb (.12:8080) ──▶ app-1 (.21:5001) ┐
                                                        └─▶ app-2 (.22:5002) ┤
                                        app-1/2 ──▶ lb (.12:6432) ──▶ db-primary (.31:5432)
                                                                        │ streaming (slot depot_standby)
                                                                        ▼
                                                                   db-standby (.32:5432)
```

---

## 4. Phase P0 — Installer l'hôte Proxmox VE

### 4.1 Télécharger l'ISO

Récupérer `proxmox-ve_8.x.iso` sur https://www.proxmox.com/en/downloads puis écrire sur une clé USB (Rufus / `dd`).

### 4.2 Installer

1. Booter sur la clé → **Install Proxmox VE (graphical)**.
2. Choisir le disque, le fuseau, le mot de passe `root`, et l'e-mail.
3. Configuration réseau : **Hostname** `pve.depot.local`, **IP** `192.168.10.10/24`, **gateway** `192.168.10.1`, **DNS** `1.1.1.1`.
4. Redémarrer et retirer la clé.

### 4.3 Configuration réseau de l'hôte

Éditer `/etc/network/interfaces` (remplacer `enp1s0` par le nom réel de la carte) :

```
auto lo
iface lo inet loopback

iface enp1s0 inet manual

auto vmbr0
iface vmbr0 inet static
    address 192.168.10.10/24
    gateway 192.168.10.1
    bridge-ports enp1s0
    bridge-stp off
    bridge-fd 0
```

Appliquer :

```bash
ifreload -a
ip -br a           # vérifier vmbr0 = 192.168.10.10
ping -c1 1.1.1.1
```

### 4.4 Interface web

Depuis un poste du même réseau : **https://192.168.10.10:8006** (login `root@pam`).

> Si `pve-enterprise` affiche une erreur de dépôt : désactiver le dépôt entreprise et
> activer `pve-no-subscription` dans **Datacenter → pve → Repositories**, puis `apt update`.

---

## 5. Phase P1 — Créer les VMs invitées (Debian 12)

### 5.1 Récupérer l'ISO Debian 12

- **UI** : Datacenter → `pve` → `local` → ISO Images → **Upload** `debian-12.x-amd64-netinst.iso`.
- **CLI** : copier l'ISO dans `/var/lib/vz/template/iso/`.

### 5.2 Créer la VM de référence (`web`)

Via l'assistant **Create VM** (UI) ou en CLI, paramètres identiques :

| Paramètre   | Valeur                                                                          |
| ----------- | ------------------------------------------------------------------------------- |
| Node        | `pve`                                                                           |
| VM ID / Nom | 110 / `web`                                                                     |
| OS          | ISO Debian 12                                                                   |
| Système     | q35, disque **VirtIO SCSI**, QEMU agent coché                                   |
| Disque      | 8 Go (local-lvm)                                                                |
| CPU         | 1 vCPU                                                                          |
| RAM         | 1024 Mo                                                                         |
| Réseau      | `vmbr0`, modèle **VirtIO (paravirtualized)**, firewall désactivé pour l'instant |

Équivalent CLI :

```bash
qm create 110 --name web --memory 1024 --cores 1 --ostype l26 --agent 1 \
  --scsihw virtio-scsi-pci --scsi0 local-lvm:8 \
  --ide2 local:iso/debian-12.x-amd64-netinst.iso,media=cdrom \
  --net0 virtio,bridge=vmbr0 --boot order=scsi0
qm start 110
```

Pendant l'installation Debian : choisir **SSH server** + **standard system utilities**,
créer un utilisateur (ex. `depot`), ne pas installer d'environnement graphique.

### 5.3 Cloner pour les autres VMs

Une fois la VM de référence configurée (voir 5.4) et éteinte :

```bash
qm shutdown 110
qm template 110
qm clone 110 120 --name lb        --full   # HAProxy
qm clone 110 121 --name app-1     --full   # backend 1
qm clone 110 122 --name app-2     --full   # backend 2
qm clone 110 130 --name db-primary --full  # PostgreSQL primaire
qm clone 110 131 --name db-standby --full  # PostgreSQL réplica
```

Ajuster les ressources (ex. base de données) :

```bash
qm set 130 --memory 2048 --cores 2
qm set 131 --memory 2048 --cores 2
```

> Astuce : renommer en plus descriptif est optionnel ; l'important est que **chaque VM
> change de `hostname` et d'IP** (étape suivante).

### 5.4 Configurer chaque invité

Dans chaque VM (console Proxmox ou SSH), appliquer `hostname` + IP statique.

`/etc/hostname` :

```
web
```

`/etc/hosts` (ajouter la ligne) :

```
192.168.10.11   web
```

`/etc/network/interfaces` (interface `ens18` = NIC VirtIO) :

```
auto ens18
iface ens18 inet static
    address 192.168.10.11/24
    gateway 192.168.10.1
    dns-nameservers 1.1.1.1
```

Appliquer :

```bash
hostnamectl set-hostname web
ifreload -a
ip -br a
```

Répéter pour chaque VM avec le couple **hostname/IP** du §3. Vérifier la connectivité
inter-VMs :

```bash
ping -c2 192.168.10.12    # lb
ping -c2 192.168.10.21    # app-1
```

### 5.5 Base commune des invités

Sur chaque VM :

```bash
apt update && apt upgrade -y
apt install -y curl git sudo ca-certificates
# Synchronisation horloge (importante pour JWT / réplication)
timedatectl set-timezone Africa/Algiers
```

Clé SSH (depuis le poste d'admin) pour éviter les mots de passe :

```bash
ssh-copy-id depot@192.168.10.11   # ... etc pour chaque VM
```

---

## 6. Étapes suivantes (P2–P8)

| Phase  | Cible                                  | Contenu                                                                                                                          |
| ------ | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **P2** | `web` (.11)                            | Nginx + build des frontends (boutique + dashboard), `try_files` SPA, `VITE_API_URL=http://192.168.10.12:8080`.                   |
| **P3** | `app-1` (.21), `app-2` (.22)           | Backend Node en **service systemd** (`INSTANCE_ID` = app-1 / app-2, mêmes `JWT_SEC`/`PASS_SEC`), `/health`.                      |
| **P4** | `lb` (.12)                             | HAProxy : frontend `:8080` (roundrobin + health check `/health`), stats `:8404`, endpoint DB virtuel `:6432`.                    |
| **P5** | `db-primary` (.31), `db-standby` (.32) | PostgreSQL 16, rôle `replicator`, slot `depot_standby`, réplication **synchrone** (`remote_apply`, `synchronous_standby_names`). |
| **P6** | `lb` + db                              | Adapter `failover.mjs` à Linux (socket HAProxy via `socat`, `pg_ctl` Linux), repointage `:6432`, fencing anti split-brain.       |
| **P7** | tous                                   | Adapter `monitor.mjs` + rejouer les **tests de défaillance 1–4** sur la topologie distribuée.                                    |
| **P8** | rapport                                | Diagrammes Proxmox, procédure de déploiement, résultats des tests.                                                               |

---

## 7. Différences avec le prototype Windows

| Élément                 | Windows (prototype)                                      | Proxmox/Linux (cible)                                   |
| ----------------------- | -------------------------------------------------------- | ------------------------------------------------------- |
| Orchestration           | scripts `.mjs` (`taskkill`, `pg_ctl.exe`, chemins `C:\`) | **systemd** + `pg_ctl` Linux + `kill`                   |
| Socket HAProxy          | TCP `127.0.0.1:9999`                                     | socket Unix + `socat`                                   |
| Lancement services      | terminaux `serve`                                        | unités **systemd** (démarrage auto)                     |
| Sécurité réseau         | —                                                        | `ufw`/`nftables` par VM (n'ouvrir que les ports utiles) |
| **Logique applicative** | —                                                        | **inchangée**                                           |

---

## 8. Dépannage rapide

| Symptôme                       | Piste                                                                     |
| ------------------------------ | ------------------------------------------------------------------------- |
| Pas d'accès à `:8006`          | vérifier `vmbr0`, `systemctl status pveproxy`.                            |
| VM sans réseau                 | NIC en VirtIO + `vmbr0` ; vérifier `/etc/network/interfaces` de l'invité. |
| Clone qui garde l'IP d'origine | oublier de changer `hostname`/IP → conflit d'adresse.                     |
| Horloge décalée                | `timedatectl` — sinon JWT invalides et réplication instable.              |
