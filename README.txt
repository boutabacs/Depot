================================================================================
                    DEPOT STORE - PLATEFORME E-COMMERCE DISTRIBUEE
================================================================================
Projet M1 RSE - Administration Systemes & Reseaux
Universite d'Alger 1 - Benyoucef Benkhedda

Application e-commerce (boutique + tableau de bord d'administration) deployee
sur une architecture 4 niveaux, hautement disponible et tolerance aux pannes,
entierement conteneurisee avec Docker / Docker Compose.


================================================================================
1. PRESENTATION
================================================================================

DEPOT Store comprend :
  - une boutique client React/Vite (catalogue, panier, commande, compte) ;
  - un tableau de bord d'administration React/Vite (ventes, commandes,
    stocks, utilisateurs) ;
  - une API REST Node.js / Express sans etat ;
  - une base PostgreSQL 15 repliquee en streaming.

Objectif du projet : supprimer tout point unique de defaillance (SPOF) en
passant d'un deploiement mono-noeud a une architecture distribuee :

  - 2 instances applicatives identiques et sans etat derriere un load
    balancer (HAProxy, round-robin + health checks) ;
  - 1 point d'entree API unique ;
  - 1 base primaire + 1 replica chaud en replication synchrone (RPO = 0) ;
  - 1 endpoint base "virtuel" (lb:6432) : lors d'un failover, les
    applications ne changent JAMAIS leur chaine de connexion ;
  - 1 superviseur automatique (watchdog) qui realise le failover, le
    switchover et la reconstruction des noeuds sans intervention manuelle.

L'application d'origine reste fonctionnelle : seuls le deploiement et la
couche donnees ont change (MongoDB -> PostgreSQL). Les contrats d'API sont
inchanges.


================================================================================
2. ARCHITECTURE
================================================================================

2.1 Vue d'ensemble (6 conteneurs)

                 Navigateur
                     |
        +------------+-------------+
        |                          |
     [ web ]                    [ lb ]
   nginx :80 / :8081         HAProxy :8080 (API)
   boutique + admin          :8404 (stats)  :6432 (BDD virtuelle)
                             :9999 (socket d'administration)
                                   |
                        reseau net_back (interne)
                                   |
          +------------------------+------------------------+
          |                        |                        |
       [ app-1 ]               [ app-2 ]            [ db-primary ]
       Node :5000              Node :5000           PostgreSQL :5432
          +------------------------+                        |
                       |                          streaming (WAL)
                       +--------------------> [ db-standby ]
                          (les apps se           PostgreSQL :5432
                           connectent a
                           lb:6432)

2.2 Roles des conteneurs

  Conteneur      Niveau          Image                  Role
  ---------------------------------------------------------------------------
  web            1 - Frontal     nginx:1.27             Sert la boutique (:80)
                                                        et l'admin (:8081)
  lb             3 - Repartition haproxy:2.9            LB HTTP de l'API,
                                                        endpoint BDD virtuel,
                                                        stats, socket admin
  app-1          2 - Applicatif  depot/app:latest       Instance API n°1
                                                        (Node 20, sans etat)
  app-2          2 - Applicatif  depot/app:latest       Instance API n°2
                                                        (Node 20, sans etat)
  db-primary     4 - Donnees     postgres:15            Primaire lecture/ecriture
  db-standby     4 - Donnees     depot/db-standby       Replica chaud en
                                                        streaming synchrone

2.3 Reseaux et isolation

  - net_edge (expose) : web + lb. Seule zone joignable depuis l'hote.
  - net_back (interne) : lb + app-1 + app-2 + db-primary + db-standby.

  Les instances applicatives et les bases ne sont PAS accessibles depuis
  l'exterieur : tout le trafic API passe obligatoirement par HAProxy.

2.4 Endpoint base de donnees virtuel (lb:6432)

  Les applications se connectent toujours a :
      postgres://depot:depot@lb:6432/depot

  HAProxy expose un frontend TCP :6432 qui redirige vers le noeud PostgreSQL
  actif. Lors d'un failover, le superviseur deplace cet endpoint vers le noeud
  promu via le socket d'administration (:9999), sans toucher aux applications.

2.5 Replication et continuite

  - Replication physique streaming SYNCHRONE :
        synchronous_commit = remote_apply
        synchronous_standby_names = 'ANY 1 (depot_standby)'
    => aucune transaction n'est acquittee sans application du WAL sur le
       replica : perte de donnees nulle (RPO = 0).
  - Role de replication dedie : replicator, slot physique : depot_standby.
  - Failover "fence" : l'ancien primaire est arrete et son arret confirme
    AVANT la promotion du replica (prevention du split-brain).
  - Retour de l'ancien primaire : reconstruction automatique en replica
    (pg_basebackup), rattrapage du WAL, puis switchover.
  - Si aucun replica n'est disponible : bascule temporaire en mode
    asynchrone pour ne jamais bloquer les ecritures.


================================================================================
3. FONCTIONNALITES
================================================================================

Boutique client (http://localhost/) :
  - catalogue produits, filtres par categorie, fiche produit ;
  - panier persistant (localStorage) avec controle de disponibilite
    reelle = stock - reserved ;
  - commande en paiement a la livraison (COD) ou par carte (Stripe) ;
  - suivi des commandes et gestion du compte utilisateur ;
  - bandeau d'alerte automatique si la base est indisponible.

Tableau de bord admin (http://localhost:8081/) :
  - indicateurs : produits, commandes, utilisateurs, chiffre d'affaires ;
  - gestion du cycle de vie des commandes (pending, delivered, cancelled) ;
  - gestion des stocks et des produits ;
  - gestion des utilisateurs et des parametres.

API REST (http://localhost:8080/api/v1/...) :
  - /auth      : inscription, connexion (JWT dans l'en-tete "token") ;
  - /product   : catalogue et gestion des produits ;
  - /order     : creation/suivi des commandes (transactionnel, idempotent) ;
  - /stripe    : PaymentIntent et confirmation de paiement ;
  - /contact   : messages de contact.

Garanties transactionnelles :
  - transactions ACID + verrouillage pessimiste (SELECT ... FOR UPDATE) ;
  - reservation de stock atomique, contraintes SQL anti-survente ;
  - idempotence des commandes (cle unique idempotency_key) ;
  - recalcul serveur du montant (le montant client est ignore) ;
  - liberation automatique des reservations expirees (TTL 15 min).

Haute disponibilite :
  - round-robin entre app-1 et app-2, option redispatch ;
  - sondes separees liveness / readiness ;
  - failover et switchover PostgreSQL automatiques (watchdog) ;
  - RTO observe : environ 5 a 8 secondes ; RPO = 0.


================================================================================
4. PREREQUIS
================================================================================

  - Docker Desktop (backend WSL 2 sous Windows) ou Docker Engine + Compose v2
    sous Linux/macOS. Les conteneurs sont des conteneurs Linux.
  - Espace disque : quelques Go (images + volumes PostgreSQL).
  - Ports libres sur l'hote : 80, 8080, 8081, 6432, 8404, 9999.
  - Node.js (uniquement pour lancer les scripts de supervision/tests
    infra/scripts/*.mjs, pas pour executer le stack).

Windows : verifier qu'aucun HAProxy natif ni ancien process Node n'occupe les
ports 8080/6432/8404/9999 avant le lancement :

    Get-Process haproxy,node -ErrorAction SilentlyContinue | Stop-Process -Force


================================================================================
5. DEMARRAGE RAPIDE
================================================================================

Depuis la racine du depot :

  # 1) Construire les images et demarrer les 6 conteneurs
  docker compose up -d --build

  # 2) Attendre que PostgreSQL soit pret et le replica synchronise (~20 s)
  #    (sous PowerShell : Start-Sleep -Seconds 20)

  # 3) Charger les donnees de demonstration (catalogue + compte admin)
  docker compose exec -T app-1 npm run seed
  docker compose exec -T app-1 npm run seed:admin

  # 4) Verifier l'etat des roles de la base
  node infra/scripts/failover-docker.mjs status

  # 5) Activer la replication synchrone (RPO = 0)
  node infra/scripts/failover-docker.mjs sync

Sortie attendue de l'etape 4 :

  [fo] db-primary  role=primary
  [fo] db-standby  role=standby

Verification rapide :

  docker compose ps
  curl http://localhost:8080/health/live
  curl http://localhost:8080/health

Remarque : si "docker compose up -d --build" echoue avec une erreur DNS
("lookup registry-1.docker.io: no such host"), relancer simplement sans
--build (les images sont deja en cache).


================================================================================
6. ACCES ET IDENTIFIANTS
================================================================================

6.1 URLs

  Service                  URL                              Remarque
  ---------------------------------------------------------------------------
  Boutique                 http://localhost/                Frontend magasin
  Dashboard admin          http://localhost:8081/           Administration
  API (via load balancer)  http://localhost:8080/api/v1/    Seul point
                                                            d'entree API
  Statistiques HAProxy     http://localhost:8404/           Authentification
                                                            requise
  Sante (liveness)         http://localhost:8080/health/live
  Sante (readiness)        http://localhost:8080/health

6.2 Identifiants de demonstration

  Usage                        Identifiant              Mot de passe
  ---------------------------------------------------------------------------
  Dashboard admin              admin@depot.com          admin123
  Statistiques HAProxy         admin                    depotstats
  PostgreSQL superutilisateur  postgres                 postgres
  PostgreSQL applicatif        depot (base depot)       depot
  PostgreSQL replication       replicator               repl_pass

  Ces valeurs sont definies dans :
    - back-end/seedAdmin.js (admin@depot.com)
    - docker/haproxy/haproxy.cfg (stats auth)
    - docker-compose.yml (POSTGRES_*)
    - docker/db/init/01-roles.sql (depot, replicator)

6.3 Secrets applicatifs (developpement)

  PASS_SEC           : cle de chiffrement des mots de passe (CryptoJS)
  JWT_SEC            : secret de signature des jetons JWT
  STRIPE_SECRET_KEY  : cle Stripe de test (fichier .env a la racine)

  ATTENTION : ces secrets doivent etre IDENTIQUES sur app-1 et app-2, sinon
  l'authentification casse des qu'une requete est load-balancee.
  Ce sont des valeurs de developpement : les remplacer avant tout
  deploiement reel et ne jamais commiter le fichier .env.

6.4 Se connecter a la base

  Via l'endpoint virtuel (ce que voient les applications), en passant par une
  instance de la base (le port 5432 n'est pas expose a l'hote) :

    docker compose exec -T db-primary psql -U postgres -d depot -c "SELECT count(*) FROM products;"

  Le meme controle peut cibler l'endpoint applicatif (lb:6432) depuis un
  conteneur du reseau interne :

    docker compose exec -T db-primary \
      psql "postgres://depot:depot@lb:6432/depot" -c "SELECT count(*) FROM products;"


================================================================================
7. SONDES DE SANTE
================================================================================

Deux sondes distinctes, pour isoler les couches :

  Endpoint           Type        Signification                 Consommateur
  ---------------------------------------------------------------------------
  GET /health/live   Liveness    200 tant que le process       HAProxy (pool)
                                 applicatif repond (ne teste
                                 pas la base)
  GET /health        Readiness   200 si la base est            Monitoring
                                 joignable, 503 sinon

Pourquoi deux sondes ? Une panne de la base ne doit pas retirer les
instances applicatives du load balancer (elles sont vivantes). HAProxy teste
donc /health/live, tandis que /health reflete la couche donnees.

Exemple sous PowerShell :

  Invoke-RestMethod http://localhost:8080/health/live
  Invoke-RestMethod http://localhost:8080/health


================================================================================
8. SUPERVISION AUTOMATIQUE (WATCHDOG) ET FAILOVER
================================================================================

8.1 Role du watchdog

  infra/scripts/watchdog-docker.mjs est une boucle de supervision idempotente
  (machine a etats, intervalle par defaut 4 s). Il applique automatiquement :

  - perte du primaire        -> fence + promotion du standby + repointage
                                HAProxy + verification ;
  - retour du primaire       -> reconstruction en standby (pg_basebackup),
                                rattrapage WAL puis switchover (le primaire
                                d'origine redevient primaire) ;
  - perte du standby         -> passage temporaire en replication asynchrone
                                pour ne pas bloquer les ecritures ;
  - retour du standby        -> retour en replication synchrone (RPO = 0) ;
  - perte des deux noeuds    -> aucune promotion (etat "aucun noeud actif"),
                                l'interface affiche "base de donnees
                                indisponible".

8.2 Lancement

  # Boucle continue (a laisser tourner dans un terminal)
  node infra/scripts/watchdog-docker.mjs

  # Un seul cycle de verification
  node infra/scripts/watchdog-docker.mjs --once

  # Intervalle personnalise (millisecondes)
  node infra/scripts/watchdog-docker.mjs --interval=2000

8.3 Failover manuel (script principal)

  node infra/scripts/failover-docker.mjs status    # etat des roles
  node infra/scripts/failover-docker.mjs sync      # replication synchrone
  node infra/scripts/failover-docker.mjs failover  # bascule vers le standby
  node infra/scripts/failover-docker.mjs rejoin    # reintegration de l'ancien
                                                   # primaire en standby

  Sequence du failover (chaque etape verifiee, sinon abandon) :
    1. DETECT  : identification du standby a promouvoir ;
    2. FENCE   : arret de l'ancien primaire et confirmation de son arret ;
    3. PROMOTE : SELECT pg_promote() sur le standby ;
    4. REPOINT : deplacement de l'endpoint HAProxy :6432 vers le nouveau
                 primaire via le socket :9999 ;
    5. VERIFY  : transaction d'ecriture de test via lb:6432.


================================================================================
9. SCENARIOS DE DEMONSTRATION
================================================================================

  Les commandes ci-dessous sont fournies pour Git Bash / bash. Sous
  PowerShell, remplacer les boucles par Invoke-RestMethod et curl par
  Invoke-WebRequest (voir README.md pour les equivalents PowerShell).

Scenario 1 - Round-robin applicatif

  1..6 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }

  Attendu : alternance app-1 / app-2.

Scenario 2 - Panne brutale d'une instance applicative

  docker compose kill app-1
  1..8 | ForEach-Object { (Invoke-RestMethod "http://localhost:8080/health/live").instanceId }
  docker compose start app-1

  Attendu : toutes les requetes servies par app-2 (0 erreur), puis retour
  progressif de app-1 apres validation de ses health checks (rise 2).

Scenario 3 - Panne totale des instances applicatives

  docker compose kill app-1 app-2
  curl -i http://localhost:8080/health/live

  Attendu : pool HAProxy DOWN, reponse 503 Service Unavailable.
  Redemarrer ensuite : docker compose start app-1 app-2

Scenario 4 - Arret et retour du standby

  docker compose stop db-standby
  # le watchdog detecte l'absence de replica et passe en mode ASYNCHRONE
  docker compose start db-standby
  node infra/scripts/failover-docker.mjs status

  Attendu : journal du watchdog (ASYNCHRONE -> reconstruction -> SYNCHRONE),
  retour a pg_stat_replication "streaming | quorum" (RPO = 0).

Scenario 5 - Panne du primaire avec failover automatique

  # Terminal 1 : watchdog en continu
  node infra/scripts/watchdog-docker.mjs

  # Terminal 2 : provoquer la panne
  docker compose stop db-primary

  # verifier : role du standby promu, commande rejouable, N+1 commandes
  node infra/scripts/failover-docker.mjs status

  # remettre la topologie initiale
  docker compose start db-primary

  Attendu : RTO d'environ 5 a 8 s, RPO = 0, aucune reconfiguration des
  applications (elles utilisent toujours lb:6432), switchover automatique
  au retour de db-primary.

Scenario 6 - Panne simultanee des deux bases

  docker compose stop db-primary db-standby
  curl -i http://localhost:8080/health        # 503 (readiness)
  curl -i http://localhost:8080/health/live   # 200 (liveness)
  # la boutique affiche "BASE DE DONNEES INDISPONIBLE"
  docker compose start db-primary db-standby

  Attendu : aucune promotion erronee ("aucun noeud actif"), les instances
  applicatives restent dans le pool HAProxy, puis restauration automatique
  des roles et de la replication synchrone.

Scenario 7 - Integration et coherence SQL

  node infra/scripts/failure-tests.mjs --all
  node infra/scripts/test-order-integrity.mjs

  Couvre : panne/retour d'une instance applicative, failover du primaire
  (RTO/RPO), reintegration ; et verification du recalcul serveur du montant,
  de la reservation de stock, de l'idempotence, du refus 409 en stock
  insuffisant, de la livraison et de l'annulation.

Controle SQL direct apres bascule :

  docker compose exec -T db-primary psql -U postgres -d depot -c "
    SELECT count(*) AS commandes, COALESCE(sum(amount),0) AS total FROM orders;"
  docker compose exec -T db-primary psql -U postgres -d depot -c "
    SELECT count(*) AS incoherences FROM products
    WHERE reserved > stock OR stock < 0;"

  Attendu : 0 incoherence.


================================================================================
10. SCRIPTS DISPONIBLES (infra/scripts)
================================================================================

  watchdog-docker.mjs       Supervision automatique DB (failover, switchover,
                            mode synchrone/asynchrone). Script recommande.
  failover-docker.mjs       Moteur de bascule : status | sync | failover |
                            rejoin (Docker).
  failure-tests.mjs         Suite de tests de defaillance :
                            --all ou --scenario 1..4.
  test-order-integrity.mjs  Tests d'integrite transactionnelle des commandes.
  monitor.mjs               Surveillance continue (console).
  backends.mjs              Outils lies aux instances applicatives.
  replication.mjs, pg.mjs   Utilitaires PostgreSQL (version native).
  failover.mjs              Ancienne version "native" (hors Docker), conservee
                            a titre de reference.

Utilisation typique :

  node infra/scripts/failover-docker.mjs status
  node infra/scripts/failure-tests.mjs --all
  node infra/scripts/test-order-integrity.mjs


================================================================================
11. STRUCTURE DU PROJET
================================================================================

  .
  |- docker-compose.yml          Definition des 6 services, 2 reseaux, volumes
  |- .env                        Secrets lus par Compose (NON versionne)
  |- README.txt                  Ce fichier
  |- README.md                   Documentation detaillee (Markdown)
  |- GUIDE-DB.md                 Guide base de donnees, replication, failover
  |- GUIDE-SIMULATION.md         Guide de demonstration pas a pas
  |- RAPPORT.md                  Rapport de projet (version anterieure)
  |
  |- back-end/                   API Node.js / Express (sans etat)
  |  |- server.js                Point d'entree (montage des routes)
  |  |- routes/                  health, product, user (auth), order,
  |  |                           stripe, contact
  |  |- controllers/             Logique metier
  |  |- middleware/verifyToken.js Verification JWT (en-tete "token")
  |  |- config/db.js             Pool pg + checkHealth()
  |  |- seed.js                  8 produits de demonstration (idempotent)
  |  |- seedAdmin.js             Compte admin@depot.com
  |  |- scripts/                 Migration MongoDB -> PostgreSQL
  |  |- Dockerfile
  |
  |- front-end/                  Boutique React / Vite
  |- dashboard/                  Dashboard admin React / Vite
  |
  |- docker/
  |  |- web/                     Image nginx : build des 2 frontends + conf
  |  |- haproxy/haproxy.cfg      LB HTTP, endpoint BDD virtuel, stats, admin
  |  |- db/
  |     |- pg_hba.conf           Regles d'authentification PostgreSQL
  |     |- init/01-roles.sql     Roles depot + replicator, slot physique
  |     |- init/03-grants.sql    Privileges
  |     |- standby/              Image du replica (entrypoint + Dockerfile)
  |
  |- infra/
  |  |- pg/schema.sql            Schema PostgreSQL (idempotent)
  |  |- scripts/                 Supervision, failover, tests (voir section 10)
  |  |- haproxy/, nginx/, bin/   Configurations de la version "native"
  |
  |- docs/captures/              17 captures d'ecran de la campagne de tests
  |  |- raw/                     Sorties brutes des commandes (preuves)
  |
  |- latex/
     |- main.tex                  Memoire LaTeX
     |- captures/                 Captures integrees (noms attendus par main.tex)


================================================================================
12. DEVELOPPEMENT LOCAL (optionnel)
================================================================================

Le stack applicatif peut tourner hors conteneurs, tout en utilisant la base
et le load balancer Docker :

  1) Demarrer l'infrastructure :
       docker compose up -d db-primary db-standby lb

  2) Backend :
       cd back-end
       npm install
       # creer .env a partir de .env.example, avec par exemple :
       #   DATABASE_URL=postgres://depot:depot@127.0.0.1:6432/depot
       #   PORT=5000
       #   PASS_SEC / JWT_SEC identiques aux instances
       npm run dev

  3) Boutique et dashboard (deux terminaux) :
       cd front-end && npm install && npm run dev
       cd dashboard && npm install && npm run dev

  Les fichiers front-end/.env et dashboard/.env definissent
  VITE_API_URL=http://localhost:8080/api/v1 (API passee par HAProxy).

  Note : le port 6432 est publie par le conteneur lb ; 5432 n'est pas
  expose a l'hote.


================================================================================
13. ARRET, RESET ET REJEU
================================================================================

  # Arret (les donnees sont conservees)
  docker compose down

  # Arret + suppression des volumes (reset complet des bases)
  docker compose down -v --remove-orphans

  # Rejeu complet depuis zero
  docker compose up -d --build
  docker compose exec -T app-1 npm run seed
  docker compose exec -T app-1 npm run seed:admin
  node infra/scripts/failover-docker.mjs sync

  Apres un cycle failover + rejoin, "docker compose down -v" doit supprimer
  les deux volumes (db-primary-data, db-standby-data) sans message
  "Skipped". Sinon, supprimer les volumes orphelins manuellement :

    docker volume rm depot_db-primary-data depot_db-standby-data


================================================================================
14. DEPANNAGE
================================================================================

  Symptome                                  Cause / solution
  ---------------------------------------------------------------------------
  Failover en boucle, messages d'echec      Un HAProxy natif ou un ancien
                                            process Node occupe :9999 sur
                                            l'hote. Les arreter :
                                            Get-Process haproxy,node |
                                            Stop-Process -Force
  HAProxy conserve une ancienne config      Bind-mount mis en cache :
                                            docker compose up -d --force-recreate lb
  "set server addr ... only supported       HAProxy a demarre avant que les
  through configuration file"               cibles DNS existent : demarrer
                                            tout le stack avant un failover.
  "down -v" affiche "Skipped Volume ..."    Volume orphelin cree hors Compose :
                                            docker volume rm (voir section 13).
  Seed : "cannot execute INSERT in a        Un standby s'est retrouve primaire
  read-only transaction"                    (split-brain) : reset propre
                                            (down -v, up, seed) puis verifier
                                            les roles avec "status".
  "up --build" : "lookup registry-1...      DNS Docker Desktop ponctuel :
  no such host"                             relancer sans --build.
  "exec format error" au build (web/lb)     Couche alpine corrompue : les
                                            images Debian (nginx:1.27,
                                            haproxy:2.9) sont utilisees
                                            volontairement.
  Base indisponible sur la boutique         Verifier "docker compose ps" puis
                                            "node infra/scripts/failover-docker.mjs status" ;
                                            le watchdog restaure la topologie
                                            en quelques secondes.


================================================================================
15. DOCUMENTATION ET CAPTURES
================================================================================

  README.md              Documentation Markdown detaillee du projet.
  GUIDE-DB.md            Guide base de donnees : replication, failover,
                         watchdog, procedures de reprise.
  GUIDE-SIMULATION.md    Scenario de demonstration pas a pas (soutenance).
  RAPPORT.md             Rapport redige (decrit une version anterieure du
                         projet, a mettre a jour).
  docs/captures/         17 captures : conteneurs, stats HAProxy, replication,
                         boutique, panier, admin, round-robin, pannes
                         applicatives, 503, arret/retour du standby,
                         failover RTO/RPO, pannes totales, coherence SQL.
  docs/captures/raw/     Sorties brutes des commandes utilisees comme preuves.
  latex/main.tex         Memoire LaTeX ; les captures sont dans
                         latex/captures/ (les autres visuels du memoire,
                         logos et diagrammes, doivent etre places dans le
                         meme dossier pour compiler).


================================================================================
16. SECURITE ET LIMITES
================================================================================

  - Tous les secrets et mots de passe fournis sont des valeurs de
    DEVELOPPEMENT. Les remplacer avant tout deploiement (fichier .env non
    versionne, secrets Docker ou gestionnaire dedie).
  - Pas de TLS : le trafic HTTP n'est pas chiffre (a ajouter via un reverse
    proxy HTTPS en production).
  - Le watchdog est un processus separe, lance manuellement ; il n'est pas
    supervise par Docker Compose. Pour un usage reel, le faire tourner comme
    service (systemd, conteneur dedie) sur une machine distincte du cluster.
  - Le cluster repose sur une seule machine hote Docker : une panne physique
    de l'hote interrompt l'ensemble des services. Une vraie haute
    disponibilite exigerait plusieurs hotes.
  - Les migrations et le schema sont initialises au premier demarrage des
    volumes ; penser au reset (down -v) apres une modification du schema.

================================================================================
Fin du fichier.
================================================================================
