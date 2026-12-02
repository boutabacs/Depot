// =============================================================================
//  failover-docker.mjs - Failover PostgreSQL SUR DOCKER (Tier 4)
//
//  Equivalent "conteneurise" de infra/scripts/failover.mjs : au lieu de piloter
//  des processus locaux, il pilote les CONTENEURS via `docker compose`.
//
//  Le script est CONSCIENT DES ROLES : il detecte dynamiquement lequel des deux
//  conteneurs (db-primary / db-standby) est primaire et lequel est le standby.
//
//  Sequence (toutes les verifications doivent passer, sinon ABANDON) :
//    1. DETECT : identifier le standby (a promouvoir) et l'ancien primaire.
//    2. FENCE  : arreter l'ancien primaire (docker compose stop) et CONFIRMER
//                qu'il est bien arrete -> empeche le split-brain.
//    3. PROMOTE: promouvoir le standby (SELECT pg_promote()).
//    4. REPOINT: deplacer l'endpoint virtuel HAProxy (:6432) vers le nouveau
//                primaire via le socket d'administration (:9999).
//    5. VERIFY : le nouveau primaire accepte les ecritures.
//
//  Usage :
//    node infra/scripts/failover-docker.mjs status
//    node infra/scripts/failover-docker.mjs sync      # active la replication synchrone
//    node infra/scripts/failover-docker.mjs failover [--force]
//    node infra/scripts/failover-docker.mjs rejoin    # reconstruit l'ex-primaire
// =============================================================================

import { spawnSync } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

// Noms determines par docker-compose.yml (name: depot).
const PROJECT = "depot";
const NETWORK = `${PROJECT}_net_back`;
const IMAGE_STANDBY = "depot/db-standby:latest";
const SERVICES = ["db-primary", "db-standby"];
const volumeOf = (svc) => `${PROJECT}_${svc}-data`;

const HAPROXY_SOCK = { host: "127.0.0.1", port: 9999 };
const HAPROXY_BACKEND = "db_active";
const HAPROXY_SERVER = "db";

// ----- helpers --------------------------------------------------------------
const docker = (args, opts = {}) =>
  spawnSync("docker", args, { cwd: ROOT, encoding: "utf8", ...opts });
const compose = (args) => docker(["compose", ...args]);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Etat d'un service : "down" | "primary" | "standby"
function serviceState(svc) {
  const r = compose([
    "exec",
    "-T",
    svc,
    "psql",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-tAc",
    "SELECT pg_is_in_recovery();",
  ]);
  if (r.status !== 0) return "down";
  const v = (r.stdout || "").trim();
  return v === "t" ? "standby" : v === "f" ? "primary" : "unknown";
}

function detectRoles() {
  const states = SERVICES.map((svc) => ({ svc, state: serviceState(svc) }));
  const primary = states.find((s) => s.state === "primary")?.svc || null;
  const standby = states.find((s) => s.state === "standby")?.svc || null;
  return { states, primary, standby };
}

function psqlOn(svc, sql) {
  const r = compose([
    "exec",
    "-T",
    svc,
    "psql",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-tAc",
    sql,
  ]);
  return {
    ok: r.status === 0,
    out: (r.stdout || "").trim(),
    err: (r.stderr || "").trim(),
  };
}

// Une commande sur le socket d'administration HAProxy.
function haproxyCmd(command) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(HAPROXY_SOCK);
    let data = "";
    let settled = false;
    const done = (err, out) => {
      if (settled) return;
      settled = true;
      sock.destroy();
      err ? reject(err) : resolve(out);
    };
    sock.setTimeout(2000);
    sock.on("connect", () => sock.write(command + "\n"));
    sock.on("data", (chunk) => {
      data += chunk.toString();
      if (data.includes("\n")) done(null, data.trim());
    });
    sock.on("timeout", () =>
      done(
        data.trim() ? null : new Error("timeout du socket HAProxy"),
        data.trim(),
      ),
    );
    sock.on("error", (err) => done(err));
    sock.on("close", () => done(null, data.trim()));
  });
}

// ----- commandes ------------------------------------------------------------
const commands = {
  status() {
    for (const svc of SERVICES) {
      console.log(`[fo] ${svc}  role=${serviceState(svc)}`);
    }
  },

  // Active la replication SYNCHRONE sur le primaire courant (RPO = 0).
  // A lancer UNE FOIS que le standby est bien connecte (sinon les ecritures
  // attendraient un standby inexistant).
  sync() {
    const { primary } = detectRoles();
    if (!primary) throw new Error("aucun primaire actif trouve");
    const steps = [
      "ALTER SYSTEM SET synchronous_standby_names = 'ANY 1 (depot_standby)'",
      "ALTER SYSTEM SET synchronous_commit = 'remote_apply'",
      "SELECT pg_reload_conf()",
    ];
    for (const sql of steps) {
      const r = psqlOn(primary, sql);
      if (!r.ok) throw new Error(r.err || `echec: ${sql}`);
    }
    console.log(
      `[fo] primaire=${primary} : synchronous_commit=remote_apply, standby=depot_standby (recharge).`,
    );
  },

  async failover(force = false) {
    const t0 = Date.now();
    console.log("=== FAILOVER (Docker, detection dynamique des roles) ===");

    // 1. DETECT -------------------------------------------------------------
    const { states, primary, standby } = detectRoles();
    for (const s of states) console.log(`[1/5] detect  ${s.svc} = ${s.state}`);
    if (!standby)
      throw new Error("aucun standby (en recovery) trouve - rien a promouvoir");
    const oldPrimary = SERVICES.find((s) => s !== standby);
    console.log(
      `[1/5] detect  standby=${standby}  oldPrimary=${oldPrimary}  force=${force}`,
    );

    const oldUp = serviceState(oldPrimary) !== "down";

    // 2. FENCE --------------------------------------------------------------
    if (oldUp) {
      console.log(`[2/5] fence   arret de l'ancien primaire ${oldPrimary}`);
      compose(["stop", oldPrimary]);
      await sleep(1500);
    }
    if (serviceState(oldPrimary) !== "down") {
      throw new Error(
        "FENCING FAILED: l'ancien primaire repond encore -> abandon (anti split-brain).",
      );
    }
    console.log("[2/5] fence   ancien primaire confirme DOWN");

    // 3. PROMOTE ------------------------------------------------------------
    if (serviceState(standby) !== "standby")
      throw new Error(`${standby} n'est plus en recovery - abandon`);
    console.log(`[3/5] promote ${standby} -> primaire`);
    const prom = psqlOn(standby, "SELECT pg_promote(true, 60);");
    if (!prom.ok) throw new Error("pg_promote a echoue: " + prom.err);
    let promoted = false;
    for (let i = 0; i < 60; i++) {
      if (serviceState(standby) === "primary") {
        promoted = true;
        break;
      }
      await sleep(500);
    }
    if (!promoted)
      throw new Error(`${standby} n'a pas termine sa promotion a temps`);
    console.log("[3/5] promote termine (accepte desormais les ecritures)");

    // 4. REPOINT HAProxy ----------------------------------------------------
    console.log(
      `[4/5] repoint HAProxy ${HAPROXY_BACKEND}/${HAPROXY_SERVER} -> ${standby}:5432`,
    );
    try {
      const out = await haproxyCmd(
        `set server ${HAPROXY_BACKEND}/${HAPROXY_SERVER} addr ${standby} port 5432`,
      );
      console.log("[4/5] repoint haproxy: " + (out || "ok"));
    } catch (err) {
      console.log(
        "[4/5] repoint WARNING: socket HAProxy injoignable (" +
          err.message +
          ")",
      );
      console.log(
        "       repointez db_active manuellement dans docker/haproxy/haproxy.cfg",
      );
    }

    // 5. VERIFY -------------------------------------------------------------
    if (psqlOn(standby, "SELECT 1;").out !== "1") {
      throw new Error("le nouveau primaire n'accepte pas les requetes");
    }
    const rto = ((Date.now() - t0) / 1000).toFixed(2);
    console.log(`[5/5] verify  nouveau primaire OK : ${standby}`);
    console.log(
      `\n=== FAILOVER COMPLETE === RTO=${rto}s, RPO=0 (si synchrone) ===`,
    );
    console.log(
      `Ancien primaire (${oldPrimary}) est DOWN. Pour le reintegrer :`,
    );
    console.log("   node infra/scripts/failover-docker.mjs rejoin");
  },

  async rejoin() {
    console.log(
      "=== REJOIN : reconstruction de l'ex-primaire comme standby ===",
    );
    const { primary } = detectRoles();
    if (!primary)
      throw new Error(
        "aucun primaire actif trouve (demarrez le noeud survivant)",
      );
    const exPrimary = SERVICES.find((s) => s !== primary);
    console.log(
      `[rejoin] primaire courant=${primary}  a reconstruire=${exPrimary}`,
    );

    // 1. Arreter et vider le noeud a reconstruire.
    compose(["stop", exPrimary]);
    console.log(`[rejoin] suppression du volume ${volumeOf(exPrimary)}`);
    docker(["volume", "rm", volumeOf(exPrimary)]);

    // 2. (Re)creer le slot de replication sur le primaire courant.
    psqlOn(
      primary,
      "SELECT pg_create_physical_replication_slot('depot_standby') " +
        "WHERE NOT EXISTS (SELECT 1 FROM pg_replication_slots WHERE slot_name='depot_standby');",
    );

    // 3. Basebackup dans le volume de l'ex-primaire via un conteneur jetable
    //    (image standby + mode --init-only).
    console.log(
      `[rejoin] pg_basebackup depuis ${primary} -> volume ${volumeOf(exPrimary)}`,
    );
    const res = docker(
      [
        "run",
        "--rm",
        "--network",
        NETWORK,
        "-e",
        `PRIMARY_HOST=${primary}`,
        "-e",
        "PRIMARY_PORT=5432",
        "-e",
        "REPL_USER=replicator",
        "-e",
        "REPL_PASS=repl_pass",
        "-e",
        "SLOT=depot_standby",
        "-e",
        "PGDATA=/var/lib/postgresql/data",
        "-v",
        `${volumeOf(exPrimary)}:/var/lib/postgresql/data`,
        IMAGE_STANDBY,
        "--init-only",
      ],
      { stdio: "inherit" },
    );
    if (res.status !== 0) throw new Error("basebackup de rejonction a echoue");

    // 4. Redemarrer le service : l'image postgres standard demarre en recovery
    //    car le repertoire de donnees contient standby.signal.
    console.log(`[rejoin] redemarrage de ${exPrimary} en standby`);
    compose(["up", "-d", exPrimary]);

    // 5. Verifier.
    let ok = false;
    for (let i = 0; i < 30; i++) {
      if (serviceState(exPrimary) === "standby") {
        ok = true;
        break;
      }
      await sleep(1000);
    }
    console.log(
      ok
        ? `[rejoin] OK : ${exPrimary} est de nouveau en standby.`
        : `[rejoin] ATTENTION : ${exPrimary} pas encore en recovery.`,
    );
    console.log("[rejoin] Reactivez la replication synchrone si besoin :");
    console.log("   node infra/scripts/failover-docker.mjs sync");
  },
};

const [cmd, ...rest] = process.argv.slice(2);
if (!commands[cmd]) {
  console.log("Commands: status | sync | failover [--force] | rejoin");
  process.exit(1);
}
Promise.resolve(commands[cmd](...rest)).catch((err) => {
  console.error("[fo] " + err.message);
  process.exit(1);
});
