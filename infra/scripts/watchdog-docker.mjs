// =============================================================================
//  watchdog-docker.mjs - Supervision AUTOMATIQUE de la haute disponibilite DB
//
//  Scenario couvert (demande) :
//    * db-primary tombe            -> failover AUTOMATIQUE vers db-standby.
//    * db-primary redemarre        -> reconstruction AUTOMATIQUE en standby,
//                                     rattrapage, PUIS switchover : db-primary
//                                     redevient le primaire (etat initial).
//    * les deux noeuds tombent      -> plus aucun service DB (le site affiche
//                                     "base de donnees indisponible").
//    * redemarrage noeud par noeud  -> le watchdog remet la topologie en place.
//
//  Le watchdog BOUCLE et applique une machine a etats IDEMPOTENTE. Il reutilise
//  toute la logique eprouvee de failover-docker.mjs (detection dynamique des
//  roles, fence, promote, repoint HAProxy, rejoin basebackup).
//
//  Il gere AUSSI le mode de replication :
//    * des qu'un standby est de nouveau en streaming -> SYNCHRONE (RPO = 0) ;
//    * sans standby -> ASYNCHRONE (pour ne JAMAIS bloquer les ecritures, car
//      synchronous_commit=remote_apply sans standby fige le primaire).
//
//  Principe anti split-brain : le watchdog "fence" (arrete) toujours l'ancien
//  primaire AVANT de promouvoir, et reconstruit (basebackup) tout noeud
//  redemarre avec des donnees obsoletes.
//
//  Usage :
//    node infra/scripts/watchdog-docker.mjs                  # boucle (4 s)
//    node infra/scripts/watchdog-docker.mjs --once           # un seul cycle
//    node infra/scripts/watchdog-docker.mjs --interval=2000  # periode (ms)
// =============================================================================

import {
  commands,
  serviceState,
  psqlOn,
  inspectIp,
  haproxyCmd,
  sleep,
  SERVICES,
  HAPROXY_BACKEND,
  HAPROXY_SERVER,
} from "./failover-docker.mjs";

// Noeud qui DOIT etre primaire en regime nominal (retour a l'etat initial).
const DESIRED_PRIMARY = "db-primary";
const OTHER = "db-standby";

const args = process.argv.slice(2);
const ONCE = args.includes("--once");
const intervalArg = args.find((a) => a.startsWith("--interval="));
const INTERVAL = intervalArg ? Number(intervalArg.split("=")[1]) : 4000;

const ts = () => new Date().toLocaleTimeString();
const log = (...a) => console.log(`[${ts()}] [wd]`, ...a);

// ----- suivi d'etat (evite le bruit : on ne log que sur changement) ----------
let lbTarget = null; // service vers lequel pointe actuellement lb:6432
let lastSig = "";
function summarise(st, msg) {
  const sig = `${st[DESIRED_PRIMARY]}|${st[OTHER]}|${msg}`;
  if (sig === lastSig) return;
  lastSig = sig;
  log(`db-primary=${st[DESIRED_PRIMARY]}  db-standby=${st[OTHER]}  :: ${msg}`);
}

// ----- helpers LSN (rattrapage) ---------------------------------------------
function lsnToBigInt(lsn) {
  const m = /^([0-9A-Fa-f]+)\/([0-9A-Fa-f]+)$/.exec(String(lsn).trim());
  if (!m) return null;
  return (BigInt("0x" + m[1]) << 32n) + BigInt("0x" + m[2]);
}

// Attend que "standby" ait rejoue un LSN >= celui du "primary" (RPO avant switch).
async function waitCatchUp(standby, primary, timeoutMs = 60000) {
  const t0 = Date.now();
  const deadline = t0 + timeoutMs;
  while (Date.now() < deadline) {
    const p = psqlOn(primary, "SELECT pg_current_wal_lsn();");
    const s = psqlOn(standby, "SELECT pg_last_wal_replay_lsn();");
    const a = p.ok ? lsnToBigInt(p.out) : null;
    const b = s.ok ? lsnToBigInt(s.out) : null;
    if (a !== null && b !== null && b >= a) return true;
    await sleep(1000);
  }
  return false;
}

// ----- HAProxy : pointage de l'endpoint virtuel ------------------------------
async function repointTo(svc) {
  const ip = inspectIp(svc);
  if (!ip) return false;
  const target = `${HAPROXY_BACKEND}/${HAPROXY_SERVER}`;
  await haproxyCmd(`set server ${target} addr ${ip} port 5432`);
  await haproxyCmd(`set server ${target} state ready`);
  lbTarget = svc;
  return true;
}

async function ensureLb(primary) {
  if (lbTarget === primary) return;
  try {
    if (await repointTo(primary))
      log(`endpoint virtuel lb:6432 -> ${primary} (${inspectIp(primary)})`);
  } catch (err) {
    log("repoint HAProxy impossible :", err.message);
  }
}

// ----- mode de replication (sync si standby en streaming, sinon async) ------
async function ensureSyncMode(primary) {
  const streams = psqlOn(
    primary,
    "SELECT count(*) FROM pg_stat_replication " +
      "WHERE application_name='depot_standby' AND state='streaming';",
  );
  const wantSync = streams.ok && streams.out.trim() === "1";

  const cur = psqlOn(primary, "SHOW synchronous_standby_names;");
  if (!cur.ok) return;
  const isSync = cur.out.trim() !== "";
  if (isSync === wantSync) return;

  if (wantSync) {
    psqlOn(
      primary,
      "ALTER SYSTEM SET synchronous_standby_names = 'ANY 1 (depot_standby)'",
    );
    psqlOn(primary, "ALTER SYSTEM SET synchronous_commit = 'remote_apply'");
  } else {
    psqlOn(primary, "ALTER SYSTEM SET synchronous_standby_names = ''");
    psqlOn(primary, "ALTER SYSTEM SET synchronous_commit = 'on'");
  }
  psqlOn(primary, "SELECT pg_reload_conf()");
  log(
    `mode replication -> ${
      wantSync
        ? "SYNCHRONE (RPO = 0)"
        : "ASYNCHRONE (aucun standby en streaming)"
    }`,
  );
}

// ----- un cycle de supervision ----------------------------------------------
async function tick() {
  const st = {
    [DESIRED_PRIMARY]: serviceState(DESIRED_PRIMARY),
    [OTHER]: serviceState(OTHER),
  };
  const primaries = SERVICES.filter((s) => st[s] === "primary");
  const standbys = SERVICES.filter((s) => st[s] === "standby");

  // (0) Aucun noeud joignable -> le site affichera "base indisponible".
  if (primaries.length === 0 && standbys.length === 0) {
    lbTarget = null;
    return summarise(st, "aucun noeud actif (site = base indisponible)");
  }

  // (1) SPLIT-BRAIN : deux primaires (db-primary redemarre avec d'anciennes
  //     donnees alors que db-standby a ete promu). On fene + reconstruit
  //     db-primary depuis le primaire ACTIF (db-standby).
  if (primaries.length === 2) {
    log(
      "SPLIT-BRAIN : deux primaires -> fencage + reconstruction de " +
        `${DESIRED_PRIMARY} en standby`,
    );
    await commands.rejoin(DESIRED_PRIMARY, OTHER);
    return;
  }

  // (2) Aucun primaire -> promouvoir un standby (failover automatique).
  if (primaries.length === 0) {
    if (standbys.length === 0)
      return summarise(st, "aucun primaire ni standby pret");
    log(`aucun primaire -> promotion automatique de ${standbys[0]}`);
    await commands.failover();
    lbTarget = null; // re-pointage force au prochain cycle
    await ensureSyncMode(standbys[0]);
    return;
  }

  // (3) Exactement un primaire.
  const active = primaries[0];
  await ensureSyncMode(active);

  if (active === DESIRED_PRIMARY) {
    // Etat nominal attendu : db-primary est primaire.
    if (st[OTHER] === "standby") {
      await ensureLb(DESIRED_PRIMARY);
      return summarise(st, "nominal (db-primary = primaire)");
    }
    if (st[OTHER] === "down") {
      await ensureLb(DESIRED_PRIMARY);
      log("db-standby absent -> reconstruction automatique en standby");
      await commands.rejoin(OTHER, DESIRED_PRIMARY);
      return;
    }
    await ensureLb(DESIRED_PRIMARY);
    return summarise(st, "db-standby en demarrage");
  }

  // active === OTHER : db-standby a pris le relais apres un failover.
  await ensureLb(OTHER);

  if (st[DESIRED_PRIMARY] === "down") {
    return summarise(
      st,
      "db-standby = primaire ; attente du retour de db-primary",
    );
  }
  if (st[DESIRED_PRIMARY] === "starting") {
    return summarise(st, "db-primary en cours de demarrage");
  }
  if (st[DESIRED_PRIMARY] === "standby") {
    log(
      "db-primary revenu en standby : attente du rattrapage avant switchover",
    );
    const ok = await waitCatchUp(DESIRED_PRIMARY, OTHER, 60000);
    if (!ok) return summarise(st, "rattrapage en cours...");
    log("db-primary a rattrape -> SWITCHOVER : db-primary redevient primaire");
    await commands.failover();
    lbTarget = DESIRED_PRIMARY;
    await ensureSyncMode(DESIRED_PRIMARY);
    log("topologie initiale restauree (db-primary = primaire)");
    return;
  }

  return summarise(st, "etat transitoire, attente");
}

// ----- boucle ---------------------------------------------------------------
let running = true;
process.on("SIGINT", () => {
  if (!running) return;
  running = false;
  log("arret demande (Ctrl+C).");
  process.exit(0);
});

(async () => {
  log("=== WATCHDOG HA (Docker) demarre ===");
  log(
    `primaire attendu=${DESIRED_PRIMARY}  periode=${ONCE ? "unique" : INTERVAL + "ms"}`,
  );
  log("Ctrl+C pour arreter.\n");

  if (ONCE) {
    await tick().catch((e) => log("ERREUR cycle :", e.message));
    return;
  }
  while (running) {
    try {
      await tick();
    } catch (e) {
      log("ERREUR cycle :", e.message);
    }
    await sleep(INTERVAL);
  }
})();
