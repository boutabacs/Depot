# Discours de soutenance — DEPOT Store

**Projet :** Plateforme de commerce en ligne distribuée
**Cadre :** M1-RSE — Administration des systèmes et réseaux — Université d'Alger 1
**Durée cible :** 15 minutes de parole + démonstration + questions

---

## Mode d'emploi

- Le texte qui suit est écrit pour être **dit**, pas lu mot à mot : gardez les
  idées, les chiffres et les transitions, adaptez les phrases à votre voix.
- Les blocs `[À l'écran]` sont des indications de diapositive ou de capture :
  **ne les lisez pas**.
- Trois chiffres à ne jamais rater : **6 conteneurs**, **RTO mesuré 6,36 s**,
  **RPO = 0**, et **0 incohérence** dans l'audit SQL.
- Si vous disposez de 10 minutes : supprimez la slide 5 et raccourcissez la
  slide 10. Si vous disposez de 20 minutes : développez la slide 11 et la
  démonstration.
- Ne dites pas « le système ne perd jamais de données en toutes
  circonstances ». Dites : « aucune transaction acquittée n'est perdue en mode
  synchrone, soit RPO = 0 ». La nuance fait partie de l'évaluation.

---

## Plan et minutage

| # | Séquence | Durée | Cumul |
|---|----------|-------|-------|
| 1 | Ouverture et annonce du plan | 0:40 | 0:40 |
| 2 | Contexte, problématique, méthode | 1:20 | 2:00 |
| 3 | Du cahier des charges aux choix techniques | 1:30 | 3:30 |
| 4 | Topologie : 6 conteneurs, 2 réseaux | 1:30 | 5:00 |
| 5 | Applicatif sans état et authentification | 1:15 | 6:15 |
| 6 | Load balancer et sondes de santé | 1:30 | 7:45 |
| 7 | Données : réplication synchrone | 1:30 | 9:15 |
| 8 | Failover fencé et watchdog | 1:30 | 10:45 |
| 9 | Intégrité transactionnelle | 1:30 | 12:15 |
| 10 | Validation expérimentale | 1:30 | 13:45 |
| 11 | Analyse critique et limites | 0:55 | 14:40 |
| 12 | Conclusion | 0:20 | 15:00 |

---

## Discours

### Slide 1 — Titre (0:00 → 0:40)

`[À l'écran : titre du projet, nom(s), université, module.]`

Bonjour à toutes et à tous. Je m'appelle **[Prénom Nom]** et je vais vous
présenter **DEPOT Store**, une plateforme de commerce en ligne distribuée,
réalisée dans le cadre du module Administration des systèmes et réseaux.

Le fil conducteur de cette soutenance tient en une phrase : **montrer qu'un
site de vente en ligne peut continuer à fonctionner, et surtout à rester
cohérent, lorsqu'un de ses composants tombe.**

Je vais d'abord rappeler le contexte et la méthode, puis présenter
l'architecture et ses mécanismes de haute disponibilité. J'exposerai ensuite
les résultats de nos campagnes de panne, avant une analyse critique de ce que
le projet démontre — et de ce qu'il ne démontre pas encore.

### Slide 2 — Contexte, problématique, méthode (0:40 → 2:00)

`[À l'écran : contexte de l'énoncé ; schéma simple « utilisateur → site ». ]`

Un site de vente en ligne est un système qui ne peut pas se permettre de
s'arrêter : il doit rester joignable pendant les pics de charge, et il doit
conserver des données exactes — un stock, un montant, une commande — même
lorsqu'une machine tombe.

Le cahier des charges demande trois niveaux : une interface web, des serveurs
d'application, et une base de données répliquée, le tout derrière un
répartiteur de charge avec des contrôles de santé. Il exige aussi un
fonctionnement en **mode dégradé** et une validation de la résilience par des
scénarios de panne.

Notre méthode a été simple et systématique. Nous avons d'abord **identifié les
points uniques de défaillance** : un seul serveur web, un seul serveur
d'application, une seule base, un seul chemin réseau. Puis nous avons appliqué
deux principes : **dupliquer** ce qui peut l'être — les serveurs
d'application — et **protéger avec bascule automatique** ce qui ne peut pas
être dupliqué simplement — la base de données. Enfin, nous avons validé chaque
mécanisme par une panne réelle, pas seulement par une configuration supposée
correcte.

C'est cette démarche qui nous a conduits à une architecture à **quatre niveaux
physiques** et **six conteneurs**, que je vais maintenant détailler.

### Slide 3 — Du cahier des charges aux choix techniques (2:00 → 3:30)

`[À l'écran : tableau exigence → composant → fichier de configuration.]`

Trois choix structurants méritent d'être justifiés.

**Premier choix : PostgreSQL pour la couche données.** Le sujet impose une
base relationnelle répliquée. PostgreSQL nous apporte exactement ce dont nous
avons besoin : les transactions ACID, les contraintes `CHECK`, le verrouillage
de lignes avec `SELECT ... FOR UPDATE`, et surtout une réplication physique en
streaming, native et éprouvée. L'application d'origine utilisait MongoDB ; nous
avons migré vers PostgreSQL **en conservant les contrats d'API**, en exposant
par exemple `id` sous le nom `_id` pour ne pas casser les frontends. C'est un
point important : la migration n'a pas été un prétexte pour réécrire
l'application.

**Deuxième choix : HAProxy comme répartiteur.** HAProxy sait faire deux choses
que nous exploitions simultanément : de l'équilibrage HTTP de niveau 7 vers
les instances applicatives, et du proxy TCP de niveau 4 pour exposer un
**endpoint base de données virtuel** sur le port 6432. Il fournit aussi une
page de statistiques et un socket d'administration qui permet de repointer la
base **à chaud**, sans redémarrer les applications.

**Troisième choix : Docker Compose.** Il garantit la reproductibilité : un
`docker compose up` recrée les six services, les deux réseaux, les volumes et
les contrôles de santé. Nous avons écarté Kubernetes volontairement : sur une
machine unique, il aurait ajouté de la complexité sans apporter de haute
disponibilité réelle, et il aurait masqué les mécanismes que ce projet doit
précisément démontrer.

Le frontal, lui, reste volontairement simple : **nginx** sert les deux
interfaces React construites par Vite, la boutique sur le port 80 et
l'administration sur le port 8081.

### Slide 4 — Topologie : 6 conteneurs, 2 réseaux (3:30 → 5:00)

`[À l'écran : schéma d'architecture ; capture 01-docker-compose-ps.png.]`

Voici la topologie. Six conteneurs, répartis sur quatre niveaux.

Le niveau frontal est le conteneur **web** : nginx sert la boutique et le
tableau de bord. Le niveau répartition est le conteneur **lb** : HAProxy
expose l'API sur le port 8080, les statistiques sur 8404, l'endpoint base sur
6432 et le socket d'administration sur 9999.

Le niveau applicatif est constitué de **app-1** et **app-2**, deux instances
Node.js identiques. Le niveau données est constitué de **db-primary** et
**db-standby**, deux instances PostgreSQL 15 en réplication streaming.

Deux réseaux isolent les flux. `net_edge` est la zone exposée : elle contient
uniquement le frontal et le répartiteur. `net_back` est interne : elle contient
le répartiteur, les applications et les bases. Conséquence directe : **les
applications et les bases ne sont pas joignables depuis l'extérieur** ; tout
le trafic API passe par HAProxy. C'est à la fois une mesure de sécurité et une
manière de rendre le chemin de communication explicite.

Le point le plus important du schéma est peut-être le plus discret : les
applications ne connaissent qu'une seule adresse de base,
`postgres://depot:depot@lb:6432/depot`. Elles ne savent pas quel nœud
PostgreSQL est primaire. C'est HAProxy, et derrière lui le superviseur, qui
décident où va le trafic. C'est ce qui rend le failover transparent pour la
couche métier.

La capture `01-docker-compose-ps.png` montre les six conteneurs démarrés et
sains : c'est notre état de référence avant chaque campagne de tests.

### Slide 5 — Applicatif sans état et authentification (5:00 → 6:15)

`[À l'écran : extrait de server.js, du middleware JWT ; capture boutique 04.]`

Le niveau applicatif est **sans état**, et ce n'est pas un détail : c'est la
condition pour qu'un load balancer puisse envoyer n'importe quelle requête à
n'importe quelle instance.

Concrètement, l'authentification ne repose pas sur une session stockée en
mémoire du serveur. L'utilisateur se connecte, le serveur vérifie son mot de
passe puis signe un **jeton JWT valable trois jours**. Le jeton est conservé
côté navigateur et transmis dans un en-tête personnalisé, `token`. Les deux
instances partagent les mêmes secrets `JWT_SEC` et `PASS_SEC` : une requête
signée par `app-1` est donc acceptée par `app-2`, sans aucune session
partagée. C'est ce qui permet à l'utilisateur de rester connecté pendant
qu'on tue une instance.

L'API, dans `back-end/`, expose les routes attendues par l'énoncé :
authentification, catalogue, commandes, paiement Stripe, contact. Les
frontends React — la boutique et le dashboard — sont servis par nginx et
appellent tous deux l'API via HAProxy, jamais directement une instance.

Un détail que je tiens à souligner, car il est facile à manquer : dans
`back-end/config/db.js`, le pool PostgreSQL intercepte les erreurs de
connexion inactive. Sans cela, la perte d'une connexion pendant un failover
pourrait faire planter le processus Node. Avec ce gestionnaire, l'instance
survit à la bascule et recycle simplement ses connexions. C'est un petit
morceau de code, mais il fait partie de la haute disponibilité.

### Slide 6 — Load balancer et sondes de santé (6:15 → 7:45)

`[À l'écran : extrait haproxy.cfg ; capture 02-haproxy-stats.png ;
capture 10-haproxy-panne-totale.png.]`

HAProxy est configuré en **round-robin** entre `app-1` et `app-2`, avec
`option redispatch` et trois tentatives : si une connexion échoue sur une
instance, la requête est immédiatement rejouée sur l'autre.

Le contrôle de santé interroge `GET /health/live` toutes les deux secondes,
avec `fall 3` et `rise 2` : une instance est retirée après trois échecs
consécutifs, et réadmise après deux succès. Le choix de la sonde est
volontaire. `GET /health/live` ne teste **que le processus applicatif**. La
sonde `GET /health`, elle, teste la base et renvoie 503 si la base est
injoignable. Nous avons donc **deux sondes distinctes** : une pour le
répartiteur, une pour la supervision. Pourquoi ? Parce qu'une panne de la
base ne doit pas retirer les serveurs applicatifs du pool : ils sont vivants,
et ils redeviennent utiles dès que la base revient.

Les résultats sont visibles sur la page de statistiques. En fonctionnement
nominal, les deux instances ont des compteurs quasi identiques — sur la
capture, 72 sessions et 71 requêtes chacune. Après un `kill` brutal de
`app-1`, les huit requêtes suivantes sont toutes servies par `app-2`, avec un
code 200, sans aucune erreur côté client. Au redémarrage, `app-1` repasse ses
contrôles et réintègre automatiquement le pool.

Et lorsque les deux instances sont arrêtées, HAProxy ne s'effondre pas : il
renvoie proprement **503 Service Unavailable**. C'est le comportement attendu
d'un répartiteur : il protège contre la panne unitaire, pas contre la
disparition totale de son pool.

### Slide 7 — Données : réplication synchrone (7:45 → 9:15)

`[À l'écran : capture 03-postgres-roles-replication.png ; extrait de
pg_stat_replication.]`

Passons au niveau données, qui est le cœur du sujet.

Le standby est construit par `pg_basebackup` depuis le primaire, avec un slot
physique dédié, `depot_standby`, et il se présente toujours sous ce nom
d'application. Cela permet au primaire d'appliquer une règle simple :
`synchronous_standby_names = 'ANY 1 (depot_standby)'`.

La réplication est **synchrone stricte** : `synchronous_commit =
remote_apply`. Autrement dit, une transaction n'est acquittée à l'application
qu'après avoir été **appliquée** sur le standby. La conséquence est directe :
si le primaire tombe brutalement, toute transaction déjà confirmée au client
existe aussi sur le réplica. C'est la définition de **RPO = 0** : aucune perte
des transactions acquittées.

La capture `03` montre l'état attendu : les rôles sont corrects et
`pg_stat_replication` affiche `streaming` avec `sync_state = quorum`, sans
décalage entre les positions WAL envoyées et rejouées.

Mais ce choix a un prix, et il faut le dire clairement : si le standby
disparaît, le primaire ne peut plus acquitter d'écriture synchrone et les
`COMMIT` finiraient par bloquer. C'est l'arbitrage classique du théorème CAP :
en mode nominal, nous choisissons la cohérence ; en mode dégradé sans réplica,
nous choisissons la disponibilité. Le superviseur bascule alors temporairement
en asynchrone, puis rétablit le mode synchrone dès que le standby revient.

### Slide 8 — Failover fencé et watchdog (9:15 → 10:45)

`[À l'écran : capture 13-db-standby-arret-retour.png ;
capture 14-failover-rto-rpo.png.]`

Le mécanisme de bascule est assuré par deux scripts Node.js :
`failover-docker.mjs`, qui contient le moteur de bascule, et
`watchdog-docker.mjs`, qui le pilote en boucle toutes les quatre secondes.
Le watchdog est une **machine à états idempotente** : il peut être relancé ou
exécuté plusieurs fois sans casser l'état courant.

La séquence de failover comporte cinq étapes, chacune vérifiée avant de
passer à la suivante. **Détecter** quel nœud est primaire et quel nœud est
standby. **Fencer**, c'est-à-dire arrêter et confirmer l'arrêt de l'ancien
primaire avant toute promotion : c'est la protection anti-split-brain.
**Promouvoir** le standby avec `pg_promote()`. **Repointer** l'endpoint
HAProxy `:6432` vers le nouveau primaire via le socket d'administration.
Enfin, **vérifier** qu'une écriture de test passe bien par `lb:6432`.

Ce dernier point est essentiel : le repointage se fait **à chaud**, sans
redémarrer `app-1` ni `app-2`. Les applications ne changent jamais leur
chaîne de connexion, puisqu'elles ne connaissent que `lb:6432`.

Quand l'ancien primaire redémarre, le watchdog orchestre le **switchover** :
il le reconstruit comme standby avec `pg_basebackup` dans le volume existant,
attend le rattrapage du WAL, puis lui rend le rôle de primaire. Nous avons
même corrigé un piège classique : reconstruire dans un volume créé hors de
Docker Compose produisait un volume orphelin, que `down -v` ne supprimait
plus. La reconstruction réutilise donc le volume Compose avec `FORCE_INIT=1`.

Les mesures sont là : **RTO de 6,36 secondes** pour le failover, **RPO = 0**,
et une commande rejouée après la bascule qui renvoie **le même identifiant**
et incrémente le compteur de commandes de exactement un, sans doublon. Si les
deux nœuds de base tombent simultanément, le watchdog ne promeut rien : il
signale « aucun nœud actif » et le site passe en mode dégradé explicite.

### Slide 9 — Intégrité transactionnelle (10:45 → 12:15)

`[À l'écran : extraits schema.sql et db/orders.js ; capture 15-coherence-sql.png.]`

La haute disponibilité ne sert à rien si elle duplique des données fausses.
La dernière brique est donc l'intégrité transactionnelle, et elle répond
directement à trois exigences de l'énoncé : pas de double soumission, pas de
stock négatif, intégrité préservée après bascule.

À la création d'une commande, tout s'exécute dans une seule transaction. Le
panier est d'abord normalisé : quantités entières positives, doublons
fusionnés, et identifiants produits **triés** pour imposer un ordre
d'acquisition déterministe et éviter les interblocages. Les lignes produits
sont verrouillées avec `SELECT ... FOR UPDATE`. Le montant est **recalculé
côté serveur** à partir des prix lus en base : le montant envoyé par le client
est ignoré.

Le stock suit un modèle de réservation : la disponibilité réelle vaut
`stock - reserved`. L'incrément de réservation est conditionnel —
`UPDATE ... WHERE reserved + quantité <= stock` — et si aucune ligne n'est
modifiée, la transaction est annulée avec un code **409 Conflict**. Au niveau
du schéma, des contraintes `CHECK` interdisent physiquement un stock négatif
ou un `reserved` supérieur au stock. La base elle-même refuse un état
incohérent, même si le code applicatif se trompait.

L'idempotence est garantie par une clé unique `idempotency_key`. En cas de
rejeu — double clic, retry réseau, ou rejeu après failover — le serveur
retourne la commande existante au lieu d'en créer une seconde. Enfin, les
commandes Stripe non payées réservent le stock pendant quinze minutes ; un
planificateur les libère avec `FOR UPDATE SKIP LOCKED`, ce qui permet aux deux
instances de nettoyer en parallèle sans se bloquer.

L'audit SQL final, visible dans la capture `15`, donne : **5 commandes,
859,97 dollars, 8 produits, 346 unités en stock, 1 réservée, et
0 incohérence**. C'est la preuve que la bascule n'a pas corrompu l'état.

### Slide 10 — Validation expérimentale (12:15 → 13:45)

`[À l'écran : tableau des 7 scénarios ; captures 09 à 17.]`

Nous avons exécuté sept scénarios, tous rejouables, et conservé les preuves :
17 captures d'écran et les sorties brutes des commandes dans le dossier
`docs/captures`.

Le scénario nominal confirme le round-robin : les requêtes alternent entre
`app-2` et `app-1`. La panne d'une instance donne 8 requêtes sur 8 servies par
l'autre, puis une réadmission automatique. La panne totale des applications
donne un 503 propre. L'arrêt du standby fait passer le primaire en asynchrone,
puis le retour du standby rétablit `ANY 1 (depot_standby)` et
`streaming | quorum`.

Le scénario central est la panne du primaire. Le watchdog détecte, fence,
promeut, repointe et vérifie en **6,36 secondes**. La commande envoyée pendant
l'incident est rejouée avec la même clé : même identifiant, compteur qui passe
de 4 à 5, aucune perte, aucun doublon. Au retour de l'ancien primaire, la
topologie initiale est restaurée automatiquement.

La panne simultanée des deux bases ne provoque aucune promotion erronée : le
watchdog signale l'absence de nœud actif, la sonde de readiness renvoie 503,
la sonde de liveness reste à 200, et la boutique affiche le bandeau « base de
données indisponible ». Enfin, l'audit SQL après tous les basculements
retrouve zéro incohérence.

Ces résultats sont regroupés dans le rapport LaTeX, avec les captures
intégrées et les tableaux de synthèse.

### Slide 11 — Analyse critique et limites (13:45 → 14:40)

`[À l'écran : tableau forces / limites / perspectives.]`

Ce que le projet démontre : une architecture à quatre niveaux cohérente, une
bascule applicative transparente, un failover de base automatique et fencé,
une intégrité transactionnelle vérifiée, et une campagne de tests reproductible.

Ce qu'il ne démontre pas, et qu'il faut assumer. **Première limite : l'hôte
unique.** Une panne physique de la machine Docker arrête les six conteneurs :
notre haute disponibilité est au niveau des composants, pas au niveau du
site. **Deuxième limite : le répartiteur lui-même.** HAProxy est une instance
unique ; sa perte couperait l'accès à l'API. La parade classique serait deux
HAProxy avec une adresse virtuelle et Keepalived. **Troisième limite : le
watchdog.** C'est un processus Node lancé à côté de Docker Compose, non
supervisé par lui ; en production, il faudrait le placer sous systemd ou,
mieux, utiliser un orchestrateur à quorum comme Patroni avec etcd.

Sur la sécurité, les secrets du dépôt sont des valeurs de développement : pas
de TLS, un chiffrement AES des mots de passe plutôt qu'un hachage bcrypt ou
Argon2, et une page de statistiques protégée par mot de passe simple. Ce sont
des choix assumés pour un environnement de démonstration, mais ils
constituent la première chose à corriger avant un déploiement réel.

Enfin, il n'y a ni sauvegarde historique, ni PITR, ni supervision métrique de
type Prometheus : la résilience couvre la panne d'un composant, pas la
corruption ou la suppression accidentelle de données. Ce sont les perspectives
les plus utiles du projet.

### Slide 12 — Conclusion (14:40 → 15:00)

`[À l'écran : synthèse en trois lignes.]`

Pour conclure : DEPOT Store répond aux exigences fonctionnelles — authentifier,
parcourir le catalogue, commander, consulter ses commandes — et aux exigences
de résilience — répartir la charge, isoler une instance défaillante, basculer
la base, préserver l'intégrité. Le tout avec des mécanismes que nous pouvons
expliquer ligne par ligne, parce que nous les avons écrits et éprouvés.

Je vous remercie de votre attention et je suis à votre disposition pour vos
questions, ou pour une démonstration en direct.

---

## Démonstration en direct (3 à 4 minutes)

### Option sûre (recommandée)

1. **`docker compose ps`** — « Les six conteneurs sont démarrés ; `web` et
   `lb` sont les seuls exposés. »
2. **Ouvrir `http://localhost:8404/`** (admin / depotstats) — « Les deux
   instances applicatives et le nœud de base sont UP. »
3. **Round-robin** :

   ```bash
   1..6 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }
   ```

   « L'alternance app-2 / app-1 prouve que le répartiteur fonctionne. »
4. **Tuer une instance** :

   ```bash
   docker compose kill app-1
   1..8 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }
   docker compose start app-1
   ```

   « Huit requêtes sur huit sont servies par app-2, sans erreur ; app-1
   revient automatiquement dans le pool. »
5. **Failover DB** : soit en direct avec le watchdog (environ 60 à 90 s),
   soit en commentant la capture `14-failover-rto-rpo.png`. En direct :
   lancer `node infra/scripts/watchdog-docker.mjs` dans un terminal, puis
   `docker compose stop db-primary`, attendre, montrer `status`, rejouer la
   commande, puis `docker compose start db-primary`.
6. **Cohérence** : montrer la capture `15-coherence-sql.png` — 5 commandes,
   0 incohérence.

### Option courte (si le temps manque)

Montrer `01`, `02`, `09`, `14`, `15` dans cet ordre, en racontant les
résultats. Les captures sont des preuves réelles : les sorties brutes sont
conservées dans `docs/captures/raw/`.

### Pièges à éviter en démonstration

- Vérifier avant de commencer qu'aucun HAProxy ni Node natif n'occupe les
  ports 8080/6432/8404/9999.
- Ne jamais lancer un failover sans avoir démarré le watchdog **et** vérifié
  l'état initial avec `status`.
- Si une commande échoue en direct, ne pas improviser : basculer sur les
  captures et expliquer ce qui était attendu. Le jury évalue la maîtrise, pas
  la chance.
- Augmenter la taille de police du terminal avant la soutenance.

---

## Questions probables du jury (et réponses courtes)

**1. Différence entre RTO et RPO ?**
Le RTO est le temps de reprise : 6,36 s mesurées entre l'arrêt du primaire et
la vérification d'écriture sur le nouveau nœud. Le RPO est la perte de données
acceptée : ici 0 pour les transactions acquittées, grâce à
`synchronous_commit = remote_apply`.

**2. Pourquoi la réplication synchrone ne bloque-t-elle pas les ventes quand
le standby tombe ?**
Parce que sans standby, `remote_apply` figerait les `COMMIT`. Le watchdog
détecte l'absence du réplica, vide `synchronous_standby_names` et repasse en
asynchrone pour préserver la disponibilité, puis rétablit le mode synchrone
au retour. Nous l'avons vérifié avec `SHOW synchronous_standby_names` (vide en
dégradé, puis `ANY 1 (depot_standby)`).

**3. Comment évitez-vous le split-brain ?**
Le watchdog **fence** toujours l'ancien primaire — arrêt et confirmation —
avant de promouvoir le standby. C'est l'ordre des opérations qui protège.
Limite assumée : sur un hôte unique, ce fence est local ; une vraie
infrastructure exigerait un quorum externe et du STONITH.

**4. Que se passe-t-il pour une commande en cours pendant le failover ?**
Pendant la fenêtre de bascule, les requêtes base peuvent recevoir un 503
pendant quelques secondes. Le client rejoue avec la même clé d'idempotence :
la commande est retrouvée avec le même identifiant, sans doublon. La session
utilisateur, portée par le JWT, n'est pas perdue.

**5. Pourquoi PostgreSQL plutôt que MongoDB, qui était utilisé au départ ?**
Le sujet impose une base relationnelle répliquée. PostgreSQL apporte ACID,
les contraintes `CHECK`, le verrouillage pessimiste et la réplication physique
native. La migration a conservé les contrats d'API, donc les frontends n'ont
pas été réécrits.

**6. Pourquoi deux sondes de santé ?**
`/health/live` teste le processus pour HAProxy : une panne de base ne doit pas
retirer des applications vivantes du pool. `/health` teste la base pour la
supervision et renvoie 503 en mode dégradé. Séparer les deux évite les
retraits en cascade.

**7. Comment garantissez-vous l'absence de survente ?**
Trois barrières : verrouillage des produits avec `FOR UPDATE` dans un ordre
trié, mise à jour conditionnelle `reserved + q <= stock`, et contrainte SQL
`reserved <= stock` avec `stock >= 0`. En cas de conflit, la transaction est
annulée et le client reçoit 409.

**8. Le load balancer n'est-il pas un point unique de défaillance ?**
Oui, et nous le reconnaissons. HAProxy est une instance. La perspective est
deux HAProxy actifs/passifs avec une IP virtuelle (Keepalived/VRRP), ce qui
sortait du périmètre d'une machine unique.

**9. Pourquoi ne pas avoir utilisé Patroni ou Kubernetes ?**
Pour la lisibilité et le périmètre : nous voulions démontrer les mécanismes,
pas les masquer derrière un orchestrateur. Patroni + etcd est la réponse
industrielle ; nos scripts en sont une version pédagogique, avec fence,
promotion, repointage et vérification explicites.

**10. Comment le standby est-il reconstruit après un failover ?**
`pg_basebackup` depuis le primaire courant, dans le volume Compose existant,
avec `FORCE_INIT=1` pour éviter un volume orphelin. Le nœud rattrape le WAL,
puis le watchdog réalise le switchover et rétablit la réplication synchrone.

**11. Pourquoi 5 commandes dans la capture alors que la baseline en annonce 2 ?**
La baseline est l'état initial. Les scénarios précédents ont ajouté des
commandes de test ; au moment du scénario 5, il y en avait 4. Le rejeu en ajoute
exactement une — 4 puis 5, même identifiant pour la commande rejouée — ce qui
prouve à la fois la persistance et l'absence de doublon.

**12. Les mots de passe sont-ils hachés ?**
Non : ils sont chiffrés en AES via CryptoJS, ce qui est réversible et
insuffisant pour de la production. C'est identifié dans l'analyse critique ;
la correction est bcrypt ou Argon2.

**13. Que se passe-t-il si les deux bases tombent ?**
Aucune promotion n'est possible : le watchdog signale « aucun nœud actif ».
La sonde de readiness renvoie 503, la liveness reste 200, la boutique affiche
un bandeau explicite. Au redémarrage, la topologie se reconstruit nœud par
nœud.

**14. Comment mesurez-vous le RTO ?**
Le script horodate l'arrêt du primaire, exécute la séquence de bascule, puis
vérifie une écriture via `lb:6432`. Le RTO est la différence entre le début et
la vérification réussie ; nous avons mesuré 6,36 s.

**15. Le système est-il scalable ?**
Les instances applicatives sont sans état : on peut en ajouter derrière
HAProxy. La base, elle, reste un primaire unique en écriture ; la montée en
charge se ferait par réplicas de lecture et, à plus grande échelle, par
partitionnement. L'hôte unique reste la limite principale.

**16. Quelles seraient vos priorités pour une mise en production ?**
TLS, secrets externalisés, hachage des mots de passe, sauvegardes et PITR,
deux HAProxy avec IP virtuelle, watchdog sous supervision, métriques et
alertes, puis un orchestre de type Patroni sur plusieurs hôtes.

---

## Version courte (5 minutes)

`[À utiliser si le temps est réduit : garder les slides 1, 4, 7, 8, 10, 11.]`

Bonjour. Je vous présente DEPOT Store, une plateforme e-commerce distribuée
dont l'objectif est de continuer à vendre et à rester cohérente lorsqu'un
composant tombe.

Nous avons identifié les points uniques de défaillance et répondu par une
architecture à quatre niveaux et six conteneurs. nginx sert la boutique et
l'administration. HAProxy répartit les requêtes entre deux instances Node.js
sans état, et expose un endpoint base virtuel sur le port 6432. Deux
PostgreSQL 15 assurent la persistance, en réplication streaming synchrone :
`synchronous_commit = remote_apply` et `ANY 1 (depot_standby)`, donc RPO = 0
pour les transactions acquittées.

Les applications ne connaissent que `lb:6432` : lors d'un failover, elles ne
changent jamais leur chaîne de connexion. Un watchdog toutes les quatre
secondes détecte la panne, fence l'ancien primaire, promeut le standby,
repointe HAProxy et vérifie une écriture. Nous avons mesuré un RTO de 6,36 s,
avec une commande rejouée à l'identique et aucun doublon. Quand l'ancien
primaire revient, il est reconstruit et la topologie initiale est restaurée
automatiquement.

Côté applicatif, deux sondes séparées évitent qu'une panne de base retire les
serveurs du pool. Une instance tuée donne 100 % de réponses 200 sur l'autre ;
les deux instances arrêtées donnent un 503 propre.

Côté données, chaque commande est transactionnelle : verrouillage `FOR UPDATE`
dans un ordre trié, réservation `reserved`, contrainte `reserved <= stock`,
recalcul serveur du montant et clé d'idempotence. L'audit final donne zéro
incohérence.

Les limites sont assumées : un seul hôte, un seul HAProxy, un watchdog externe,
pas de TLS ni de sauvegarde. Ce sont nos perspectives prioritaires.

En conclusion, le projet couvre les exigences fonctionnelles et de résilience
du cahier des charges, avec des mécanismes explicables et une campagne de
tests reproductible. Merci de votre attention.

---

## Check-list avant la soutenance

- [ ] `docker compose ps` : six conteneurs `Up`, aucun redémarrage en boucle.
- [ ] Seeds chargés : 8 produits, compte `admin@depot.com` / `admin123`.
- [ ] `node infra/scripts/failover-docker.mjs status` : primaire et standby
      corrects.
- [ ] `node infra/scripts/failover-docker.mjs sync` : réplication synchrone
      active.
- [ ] Watchdog lancé si une démonstration de failover est prévue.
- [ ] Onglets ouverts : boutique, dashboard, stats HAProxy, dossier des
      captures.
- [ ] Terminal lisible : police agrandie, historique nettoyé.
- [ ] Captures et rapport LaTeX accessibles hors ligne (plan B).
- [ ] Aucun HAProxy/Node natif sur les ports 8080/6432/8404/9999.
- [ ] Chronomètre : répétition faite en 14–15 minutes.
