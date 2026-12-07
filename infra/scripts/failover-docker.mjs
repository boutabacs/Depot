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
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

// Noms determines par docker-compose.yml (name: depot).
export const PROJECT = "depot";
export const NETWORK = `${PROJECT}_net_back`;
export const IMAGE_STANDBY = "depot/db-standby:latest";
export const SERVICES = ["db-primary", "db-standby"];
export const volumeOf = (svc) => `${PROJECT}_${svc}-data`;

export const HAPROXY_SOCK = { host: "127.0.0.1", port: 9999 };
export const HAPROXY_BACKEND = "db_active";
export const HAPROXY_SERVER = "db";

// ----- helpers --------------------------------------------------------------
const docker = (args, opts = {}) =>
  spawnSync("docker", args, { cwd: ROOT, encoding: "utf8", ...opts });
const compose = (args) => docker(["compose", ...args]);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Le conteneur Docker est-il en cours d'execution ? (independant de l'etat PG)
// Permet de distinguer "conteneur arrete" (= vraie panne) de "conteneur en
// cours de demarrage" (= PG pas encore pret, il faut attendre avant de basculer).
export function containerRunning(svc) {
  const r = docker([
    "inspect",
    "-f",
    "{{.State.Running}}",
    `${PROJECT}-${svc}-1`,
  ]);
  return (r.stdout || "").trim() === "true";
}

// Etat d'un service : "down" | "starting" | "primary" | "standby" | "unknown"
export function serviceState(svc) {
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
  if (r.status !== 0) return containerRunning(svc) ? "starting" : "down";
  const v = (r.stdout || "").trim();
  return v === "t" ? "standby" : v === "f" ? "primary" : "unknown";
}

export function detectRoles() {
  const states = SERVICES.map((svc) => ({ svc, state: serviceState(svc) }));
  const primary = states.find((s) => s.state === "primary")?.svc || null;
  const standby = states.find((s) => s.state === "standby")?.svc || null;
  return { states, primary, standby };
}

export function psqlOn(svc, sql) {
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

// IP d'un service sur le reseau Docker (nom de conteneur : depot-<svc>-1).
// On re-pointe HAProxy par IP : c'est fiable et n'exige aucune resolution DNS.
export function inspectIp(svc) {
  const r = docker([
    "inspect",
    "-f",
    "{{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}",
    `${PROJECT}-${svc}-1`,
  ]);
  const ip = (r.stdout || "").trim().split(/\s+/).filter(Boolean)[0];
  return ip || null;
}

// Une commande sur le socket d'administration HAProxy.
export function haproxyCmd(command) {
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

// Verifie que l'endpoint virtuel (lb:6432) accepte bien des connexions.
// C'est ce que voient reellement les applications.
export function lbAccepts() {
  const r = docker([
    "run",
    "--rm",
    "--network",
    NETWORK,
    "postgres:15",
    "pg_isready",
    "-h",
    "lb",
    "-p",
    "6432",
    "-t",
    "3",
  ]);
  return r.status === 0 && /accepting/i.test(r.stdout || "");
}

// ----- commandes ------------------------------------------------------------
// Exportees pour etre reutilisees par watchdog-docker.mjs (auto-failover).
export const commands = {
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
    // On re-pointe par IP (resolution garantie) puis on force l'etat "ready"
    // pour lever un eventuel "MAINT (resolution)" residuel.
    console.log(
      `[4/5] repoint HAProxy ${HAPROXY_BACKEND}/${HAPROXY_SERVER} -> ${standby}`,
    );
    try {
      const ip = inspectIp(standby);
      if (!ip) throw new Error(`IP de ${standby} introuvable`);
      const target = `${HAPROXY_BACKEND}/${HAPROXY_SERVER}`;
      const out = await haproxyCmd(`set server ${target} addr ${ip} port 5432`);
      await haproxyCmd(`set server ${target} state ready`);
      console.log(`[4/5] repoint haproxy -> ${ip} : ` + (out || "ok"));
    } catch (err) {
      throw new Error(
        "repoint HAProxy impossible (" +
          err.message +
          "). Verifiez que le conteneur lb a bien demarre AVANT l'arret du " +
          "primaire : sinon HAProxy n'a aucune adresse a deplacer.",
      );
    }

    // 5. VERIFY -------------------------------------------------------------
    if (psqlOn(standby, "SELECT 1;").out !== "1") {
      throw new Error("le nouveau primaire n'accepte pas les requetes");
    }
    // Verification END-TO-END : c'est l'endpoint virtuel que voient les applis.
    let lbOk = false;
    for (let i = 0; i < 15; i++) {
      if (lbAccepts()) {
        lbOk = true;
        break;
      }
      await sleep(1000);
    }
    if (!lbOk)
      throw new Error(
        "l'endpoint virtuel lb:6432 ne route pas encore vers le nouveau primaire",
      );
    const rto = ((Date.now() - t0) / 1000).toFixed(2);
    console.log(`[5/5] verify  nouveau primaire OK : ${standby} (via lb:6432)`);
    console.log(
      `\n=== FAILOVER COMPLETE === RTO=${rto}s, RPO=0 (si synchrone) ===`,
    );
    console.log(
      `Ancien primaire (${oldPrimary}) est DOWN. Pour le reintegrer :`,
    );
    console.log("   node infra/scripts/failover-docker.mjs rejoin");
  },

  // target/source explicites (utilises par le watchdog) : reconstruire "target"
  // comme standby a partir de "source". Sans argument -> detection automatique.
  async rejoin(target = null, source = null) {
    console.log("=== REJOIN : reconstruction d'un noeud comme standby ===");
    const primary = source || detectRoles().primary;
    if (!primary)
      throw new Error(
        "aucun primaire actif trouve (demarrez le noeud survivant)",
      );
    const exPrimary = target || SERVICES.find((s) => s !== primary);
    if (!SERVICES.includes(exPrimary))
      throw new Error(`cible de rejonction inconnue : ${exPrimary}`);
    if (exPrimary === primary)
      throw new Error("cible et source de rejonction identiques");
    console.log(
      `[rejoin] primaire courant=${primary}  a reconstruire=${exPrimary}`,
    );

    // 1. Stopper ET SUPPRIMER le conteneur, MAIS CONSERVER le volume.
    //    On ne fait PAS `docker volume rm` : le volume serait recree par le
    //    conteneur jetable `docker run`, qui ne pose AUCUN label Docker Compose
    //    -> il deviendrait "orphelin" et `docker compose down -v` le sauterait,
    //    laissant d'anciennes donnees (=> standby residuel / split-brain).
    //    A la place, on force une nouvelle base backup DANS le volume existant
    //    (FORCE_INIT=1 vide et reconstruit PGDATA sur place).
    compose(["rm", "-sf", exPrimary]);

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
        "-e",
        "FORCE_INIT=1",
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

// --- entree CLI -------------------------------------------------------------
// Execute uniquement si le fichier est lance directement (pas si importe par
// watchdog-docker.mjs).
const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!commands[cmd]) {
    console.log("Commands: status | sync | failover [--force] | rejoin");
    process.exit(1);
  }
  Promise.resolve(commands[cmd](...rest)).catch((err) => {
    console.error("[fo] " + err.message);
    process.exit(1);
  });
}
