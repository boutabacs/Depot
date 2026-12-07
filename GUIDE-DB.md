# GUIDE BASE DE DONNÉES — DEPOT Store (PostgreSQL + réplication)

Ce guide couvre **toutes** les opérations base de données demandées :
se connecter, **choisir db1 ou db2**, lister les tables, lire/écrire des
données, vérifier la réplication et la haute disponibilité, faire un
failover/rejoin, sauvegarder/restaurer, et réinitialiser.

> Toutes les commandes partent de la racine du projet
> (`c:\Users\Hp\Desktop\Depot-main\Depot-main`) dans **PowerShell**.

---

## 0. Rappels indispensables

| Élément                | Valeur                                                           |
| ---------------------- | ---------------------------------------------------------------- |
| Base                   | `depot`                                                          |
| Superutilisateur       | `postgres` / `postgres` (accès local `trust`, sans mot de passe) |
| Rôle applicatif        | `depot` / `depot`                                                |
| Rôle de réplication    | `replicator` / `repl_pass`                                       |
| **db1**                | conteneur **`db-primary`** (volume `depot_db-primary-data`)      |
| **db2**                | conteneur **`db-standby`** (volume `depot_db-standby-data`)      |
| Endpoint virtuel       | **`lb:6432`** → pointe TOUJOURS vers le primaire **actif**       |
| Port publié sur l'hôte | **`6432`** (donc `localhost:6432` depuis Windows)                |
| Tables                 | `users`, `products`, `orders`, `order_items`, `contacts`         |

⚠️ **Important** : `db-primary` / `db-standby` sont des **NOMS de conteneurs**, pas
des rôles figés. Après un failover, les **rôles s'inversent**. Donc :

- Pour lire la **structure** d'un nœud précis → utilise les noms `db-primary` / `db-standby`.
- Pour **écrire** ou être sûr de taper le primaire actif → utilise l'endpoint virtuel `lb:6432`.

Vérifier qui est primaire à tout moment :

```powershell
node infra/scripts/failover-docker.mjs status
```

Résultat attendu en régime nominal :

```
[fo] db-primary  role=primary
[fo] db-standby  role=standby
```

---

## 1. Se connecter à la base

### Méthode A — en interactif dans un conteneur (le plus simple)

**Sur db1 (db-primary) :**

```powershell
docker compose exec db-primary psql -U postgres -d depot
```

**Sur db2 (db-standby) :**

```powershell
docker compose exec db-standby psql -U postgres -d depot
```

Une fois dans `psql`, on tape les requêtes et on quitte avec `\q`.

### Méthode B — via l'endpoint virtuel `lb:6432` (toujours le primaire, R/W)

```powershell
docker run --rm -it --network depot_net_back postgres:15 psql "postgres://depot:depot@lb:6432/depot"
```

C'est la seule méthode garantie « je tape le nœud actif » même après un failover.

### Méthode C — depuis Windows (pgAdmin ou psql local)

Le port **6432** est publié sur la machine hôte. Dans pgAdmin :

- **Host** : `localhost`
- **Port** : `6432`
- **Maintenance database** : `depot`
- **Username** : `depot`
- **Password** : `depot`

> Pour aller **directement** sur db1 ou db2 (et pas sur l'endpoint virtuel), on
> passe par la méthode A (`docker compose exec`), car les ports 5432 des nœuds
> ne sont **pas** exposés à l'extérieur (réseau `net_back` interne = bonne pratique sécurité).

---

## 2. Afficher TOUTES les tables (en choisissant db1 ou db2)

### 2.1 Depuis le shell (une seule commande, sans entrer dans psql)

**db1 (db-primary) :**

```powershell
docker compose exec -T db-primary psql -U postgres -d depot -c "\dt"
```

**db2 (db-standby) :**

```powershell
docker compose exec -T db-standby psql -U postgres -d depot -c "\dt"
```

> `-T` = pas de pseudo-terminal (obligatoire pour un affichage propre sous Windows).

### 2.2 En SQL pur (portable, marche partout)

```sql
-- Tables du schéma public
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;

-- Tables avec leur taille
SELECT relname AS table, pg_size_pretty(pg_total_relation_size(relid)) AS taille
FROM pg_catalog.pg_statio_user_tables
ORDER BY pg_total_relation_size(relid) DESC;
```

### 2.3 Dans le shell `psql` interactif (`\` = méta-commandes)

```text
\dt              -- liste les tables du schéma courant
\dt *.*          -- TOUTES les tables, tous les schémas
\dt+             -- avec la taille et la description
\d  products     -- structure (colonnes, types, index, contraintes) de "products"
\d+ products     -- idem + colonnes étendues
\l               -- liste des bases de données
\du              -- liste des rôles
\dn              -- liste des schémas
\q               -- quitter
```

### 2.4 Voir le contenu d'une table

```sql
SELECT * FROM products  LIMIT 20;
SELECT * FROM users     LIMIT 20;
SELECT * FROM orders    ORDER BY created_at DESC LIMIT 20;
SELECT * FROM contacts  ORDER BY created_at DESC LIMIT 20;

-- Nombre de lignes par table
SELECT 'users'       AS table, count(*) FROM users
UNION ALL SELECT 'products',    count(*) FROM products
UNION ALL SELECT 'orders',      count(*) FROM orders
UNION ALL SELECT 'order_items', count(*) FROM order_items
UNION ALL SELECT 'contacts',    count(*) FROM contacts;
```

---

## 3. ENREGISTRER des informations (INSERT / UPDATE / DELETE)

> ⚠️ Les écritures doivent viser le **primaire**. Le plus sûr : passer par
> `lb:6432` (méthode B) ou par `db-primary` quand il est bien primaire.
> Le standby est **en lecture seule** (voir §5.3).

### 3.1 Ajouter un produit

Sous PowerShell, on entoure le SQL de **guillemets simples** (les guillemets
doubles internes — `"desc"` est un mot réservé — sont ainsi préservés) :

```powershell
docker compose exec -T db-primary psql -U postgres -d depot -c 'INSERT INTO products (id, title, "desc", img, categories, price, in_stock, stock) VALUES (gen_random_uuid()::text, ''Produit Test'', ''Description du produit'', ''/assets/images/product-1.jpg'', ''{decoration}'', 19.99, true, 10);'
```

Plus simple : entrez dans `psql` interactif (méthode A) et tapez directement :

```sql
INSERT INTO products (id, title, "desc", img, categories, price, in_stock, stock)
VALUES (gen_random_uuid()::text, 'Produit Test', 'Ma description',
        '/assets/images/product-1.jpg', '{decoration}', 19.99, true, 10);
```

`gen_random_uuid()` (natif à PostgreSQL 15) évite de calculer un `id` à la main
(certaines tables n'ont pas de valeur par défaut sur `id`).

### 3.2 Ajouter un utilisateur

```sql
INSERT INTO users (id, username, email, password, first_name, last_name, is_admin)
VALUES (gen_random_uuid()::text, 'testuser', 'test@depot.com',
        'motdepasse-chiffre', 'Test', 'User', false);
```

### 3.3 Ajouter un message de contact

```sql
INSERT INTO contacts (id, name, email, subject, message)
VALUES (gen_random_uuid()::text, 'Ali', 'ali@example.com', 'Bonjour', 'Test contact');
```

### 3.4 Ajouter une commande (+ ses lignes)

```sql
-- 1) la commande (user_id doit exister dans users)
INSERT INTO orders (id, user_id, amount, address, status, payment_method)
VALUES (gen_random_uuid()::text,
        (SELECT id FROM users LIMIT 1),
        59.97,
        '{"line1":"12 rue X","city":"Alger","zip":"16000"}',
        'pending', 'cash');

-- 2) les lignes de la commande (order_id = id de la commande ci-dessus)
INSERT INTO order_items (order_id, product_id, quantity, unit_price, title)
SELECT 'COLLER-ICI-L-ID-COMMANDE', id, 1, price, title
FROM products LIMIT 2;
```

### 3.5 Modifier / supprimer

```sql
UPDATE products SET stock = 5,  in_stock = true WHERE title = 'Produit Test';
UPDATE products SET price = 24.99 WHERE id = '...';
UPDATE contacts SET replied = true, reply_message = 'Merci !', replied_at = now()
WHERE email = 'ali@example.com';

DELETE FROM order_items WHERE order_id = '...';
DELETE FROM orders      WHERE id = '...';
DELETE FROM products    WHERE title = 'Produit Test';
```

### 3.6 Vérifier une écriture

```sql
SELECT id, title, price, stock FROM products ORDER BY created_at DESC LIMIT 5;
```

---

## 4. Réplication & haute disponibilité — vérifications

### 4.1 État des rôles

Sur n'importe quel nœud :

```sql
SELECT pg_is_in_recovery();
--  f  => ce nœud est PRIMAIRE (accepte les écritures)
--  t  => ce nœud est STANDBY (en lecture seule)
```

### 4.2 Sur le PRIMAIRE : voir le(s) standby(s) connecté(s)

```sql
SELECT application_name, state, sync_state, sent_lsn, replay_lsn,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn)) AS retard
FROM pg_stat_replication;
```

- `state = streaming`, `sync_state = quorum` → réplication **synchrone** (RPO = 0).

### 4.3 Sur le PRIMAIRE : slots de réplication

```sql
SELECT slot_name, slot_type, active, restart_lsn FROM pg_replication_slots;
```

### 4.4 Mode synchrone / asynchrone

```sql
SHOW synchronous_commit;         -- remote_apply = synchrone
SHOW synchronous_standby_names;  -- 'ANY 1 (depot_standby)' = 1 standby exigé
```

### 4.5 Sur le STANDBY : LSN rejoué + retard

```sql
SELECT pg_last_wal_replay_lsn();
SELECT now() - pg_last_xact_replay_timestamp() AS retard_replication;
```

### 4.6 Prouver que le standby est en LECTURE SEULE (démo classique)

```powershell
docker compose exec -T db-standby psql -U postgres -d depot -c "BEGIN; INSERT INTO contacts (id,name,email,subject,message) VALUES ('t','t','t@t.t','t','t'); ROLLBACK;"
```

Résultat attendu :

```
ERROR:  cannot execute INSERT in a read-only transaction
```

Le `BEGIN ... ROLLBACK` garantit qu'aucune donnée n'est modifiée si la commande
était lancée par erreur sur le primaire.

---

## 5. Failover, rejoin et supervision automatique

### 5.1 Scripts disponibles

```powershell
# Voir l'état des rôles
node infra/scripts/failover-docker.mjs status

# Activer la réplication SYNCHRONE (RPO = 0)
node infra/scripts/failover-docker.mjs sync

# Failover MANUEL : promeut le standby et repointe le LB
node infra/scripts/failover-docker.mjs failover

# Réintégrer l'ex-primaire comme standby (reconstruction automatique)
node infra/scripts/failover-docker.mjs rejoin
```

### 5.2 Supervision AUTOMATIQUE (watchdog) — le mode recommandé

```powershell
# BOUCLE : failover auto + retour auto à l'état initial + gestion du mode synchrone
node infra/scripts/watchdog-docker.mjs

# Un seul cycle (diagnostic)
node infra/scripts/watchdog-docker.mjs --once

# Période personnalisée (ms)
node infra/scripts/watchdog-docker.mjs --interval=2000
```

Le watchdog applique automatiquement :

| Situation                                        | Action automatique                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `db-primary` tombe                               | **Failover** : `db-standby` promu primaire, LB repointé                              |
| `db-primary` redémarre (données périmées)        | **Fence + reconstruction** en standby (basebackup)                                   |
| `db-primary` est de nouveau en standby et à jour | **Switchover** : `db-primary` redevient primaire                                     |
| Les **deux** nœuds tombent                       | Rien (site = « base indisponible »)                                                  |
| Un nœud redémarré seul                           | Topologie remise en place (rejoin)                                                   |
| Un standby est de nouveau en streaming           | Repasse en **synchrone** (RPO = 0) ; sinon asynchrone (jamais de blocage d'écriture) |

### 5.3 Déroulé d'une démo failover typique

```powershell
# Terminal 1 : le watchdog tourne en continu
node infra/scripts/watchdog-docker.mjs

# Terminal 2 : on provoque la panne du primaire
docker compose stop db-primary          # le watchdog bascule vers db-standby

docker compose start db-primary         # le watchdog reconstruit + switchover :
                                        # db-primary redevient primaire
docker compose stop db-primary
docker compose stop db-standby          # tout est HS -> le site affiche le bandeau

docker compose start db-standby
docker compose start db-primary         # retour à la normale
```

---

## 6. Sauvegarde & restauration

### 6.1 Dump logique (SQL texte)

```powershell
docker compose exec -T db-primary pg_dump -U postgres -d depot > backup.sql
```

### 6.2 Dump format custom (compressé)

```powershell
docker compose exec -T db-primary pg_dump -U postgres -Fc -d depot > backup.dump
```

### 6.3 Restaurer

```powershell
# Copier le fichier dans le conteneur puis l'exécuter
docker cp backup.sql depot-db-primary-1:/tmp/backup.sql
docker compose exec -T db-primary psql -U postgres -d depot -f /tmp/backup.sql
```

### 6.4 Voir les volumes (où vivent réellement les données)

```powershell
docker volume ls
docker volume inspect depot_db-primary-data
docker volume inspect depot_db-standby-data
```

---

## 7. Réinitialiser et re-seed (repartir de zéro)

```powershell
# 1) Tout détruire, Y COMPRIS les volumes (données)
docker compose down -v

# 2) Reconstruire et démarrer
docker compose up -d --build

# 3) Injecter les produits de démonstration (via l'endpoint virtuel du LB)
docker compose exec app-1 npm run seed

# 4) Créer le compte administrateur
docker compose exec app-1 npm run seed:admin
```

Compte admin (dashboard : http://localhost:8081) :
**`admin` / `admin123`** (email `admin@depot.com`).

> Le `seed` est **idempotent** (upsert par titre) : on peut le relancer sans
> créer de doublons ni casser les clés étrangères des commandes.

---

## 8. FAQ — « tout ce que la prof peut demander »

**Q : Combien de lignes dans chaque table ?**

```sql
SELECT 'products' t, count(*) FROM products
UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'orders', count(*) FROM orders
UNION ALL SELECT 'order_items', count(*) FROM order_items
UNION ALL SELECT 'contacts', count(*) FROM contacts;
```

**Q : Quel nœud est primaire / lequel est standby ?**

```powershell
node infra/scripts/failover-docker.mjs status
# ou
docker compose exec -T db-primary psql -U postgres -d postgres -c "SELECT pg_is_in_recovery();"
```

**Q : La réplication est-elle synchrone ?**

```sql
SHOW synchronous_commit;                              -- remote_apply
SELECT sync_state FROM pg_stat_replication;           -- quorum
```

**Q : Quel est le retard de réplication ?** (à exécuter sur le standby)

```sql
SELECT now() - pg_last_xact_replay_timestamp() AS retard;
```

**Q : Que se passe-t-il si le primaire tombe ?**
Réponse : HAProxy détecte l'arrêt, l'endpoint `lb:6432` retourne 503 (le site
affiche « base indisponible »), puis le **watchdog** promeut le standby et
re-pointe `lb:6432` ; les applications n'ont **jamais** changé de `DATABASE_URL`.

**Q : Quel est le RPO / le RTO ?**
RPO = **0** (réplication synchrone `remote_apply`) ; RTO mesuré ≈ **6 à 8 s**
(promotion + repointage du LB).

**Q : Où sont stockées les données ?**
Dans des **volumes Docker nommés** : `depot_db-primary-data` et
`depot_db-standby-data` (voir §6.4).

**Q : Comment prouver que le standby ne peut pas écrire ?**
Voir §4.6 (`cannot execute INSERT in a read-only transaction`).

**Q : Comment revenir à l'état initial après une bascule ?**
Lancer le **watchdog** (§5.2) : il reconstruit et fait le switchover tout seul.
En manuel : `failover-docker.mjs rejoin` puis `... sync`.

**Q : Comment voir les rôles / bases / schémas ?**

```text
\du    \l    \dn
```

**Q : Quelle est la taille de la base ?**

```sql
SELECT pg_size_pretty(pg_database_size('depot'));
```

**Q : Comment insérer n'importe quelle donnée ?**
Voir §3 (un exemple par table).

---

## 9. Aide-mémoire (les 12 commandes à connaître)

```powershell
# Connexion
docker compose exec db-primary psql -U postgres -d depot      # sur db1
docker compose exec db-standby psql -U postgres -d depot      # sur db2
docker run --rm -it --network depot_net_back postgres:15 psql "postgres://depot:depot@lb:6432/depot"  # primaire actif

# Tables
docker compose exec -T db-primary psql -U postgres -d depot -c "\dt"

# État HA
node infra/scripts/failover-docker.mjs status
node infra/scripts/watchdog-docker.mjs

# Réparation manuelle
node infra/scripts/failover-docker.mjs failover
node infra/scripts/failover-docker.mjs rejoin
node infra/scripts/failover-docker.mjs sync

# Sauvegarde / reset
docker compose exec -T db-primary pg_dump -U postgres -d depot > backup.sql
docker compose down -v ; docker compose up -d --build
```
