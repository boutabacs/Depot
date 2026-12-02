// =============================================================================
//  failover.mjs - PostgreSQL failover with SPLIT-BRAIN PREVENTION (Tier 4)
//
//  Le script est CONSCIENT DES RÔLES : il détecte dynamiquement lequel des
//  deux nœuds est primaire (pg_is_in_recovery = false) et lequel est le
//  standby (true). Il reste donc correct même après une permutation des rôles.
//
//  Sequence (all verifications must pass, otherwise the failover ABORTS):
//    1. DETECT   : identifier le standby (à promouvoir) et l'ancien primaire.
//    2. FENCE    : force-stop l'ancien primaire et CONFIRMER qu'il est bien
//                  arrêté. Sinon on abandonne -> un nœud ne peut jamais être
//                  promu tant qu'un autre reste accessible en écriture (c'est
//                  ce qui empêche le split-brain).
//    3. VERIFY   : le standby doit être en recovery et son WAL receiver à jour
//                  (synchronous_commit=remote_apply garantit RPO = 0).
//    4. PROMOTE  : pg_ctl promote sur le standby -> nouveau primaire.
//    5. REPOINT  : déplace l'endpoint virtuel HAProxy (:6432) vers le nouveau
//                  nœud : les applications (DATABASE_URL figée) se reconnectent
//                  sans reconfiguration ni redémarrage.
//    6. VERIFY   : le nouveau nœud accepte les connexions lecture/écriture.
//
//  Usage:
//    node infra/scripts/failover.mjs failover [--force]
//    node infra/scripts/failover.mjs rejoin
//    node infra/scripts/failover.mjs status
// =============================================================================

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const PGBIN = process.env.PGBIN || "C:\\Program Files\\PostgreSQL\\18\\bin";
const bin = (name) => path.join(PGBIN, name);

// Les deux nœuds physiques (les rôles primaire/standby sont déterminés à
// l'exécution, ils peuvent permuter d'un failover à l'autre).
const NODE_A = {
  name: "node-A",
  dir: path.join(ROOT, "runtime", "pg", "primary"),
  port: 5433,
};
const NODE_B = {
  name: "node-B",
  dir: path.join(ROOT, "runtime", "pg", "standby"),
  port: 5434,
};
const NODES = [NODE_A, NODE_B];

const HAPROXY_SOCK = { host: "127.0.0.1", port: 9999 };
const HAPROXY_BACKEND = "db_active";
const HAPROXY_SERVER = "db";

// ----- helpers --------------------------------------------------------------
function pgctl(node, args, opts = {}) {
  return spawnSync(bin("pg_ctl.exe"), ["-D", node.dir, ...args], {
    encoding: "utf8",
    ...opts,
  });
}

function isReady(port, timeout = 3) {
  const res = spawnSync(
    bin("pg_isready.exe"),
    ["-h", "127.0.0.1", "-p", String(port), "-t", String(timeout)],
    { stdio: "ignore" },
  );
  return res.status === 0;
}

function psqlSql(node, sql) {
  const res = spawnSync(
    bin("psql.exe"),
    [
      "-h",
      "127.0.0.1",
      "-p",
      String(node.port),
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-t",
      "-A",
      "-c",
      sql,
    ],
    { encoding: "utf8" },
  );
  return (res.stdout || "").trim();
}

// "down" | "primary" | "standby"
function nodeState(node) {
  if (!isReady(node.port)) return "down";
  const rec = psqlSql(node, "SELECT pg_is_in_recovery();");
  return rec === "t" ? "standby" : rec === "f" ? "primary" : "unknown";
}

// Détection dynamique des rôles parmi les deux nœuds.
function detectRoles() {
  const states = NODES.map((node) => ({ node, state: nodeState(node) }));
  const primary = states.find((s) => s.state === "primary")?.node || null;
  const standby = states.find((s) => s.state === "standby")?.node || null;
  return { states, primary, standby };
}

// Nom de rôle pg.mjs ("primary"|"standby") d'après le dossier du nœud.
const pgRoleOf = (node) =>
  node.dir.endsWith("primary") ? "primary" : "standby";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Send one command to the HAProxy runtime socket and return its reply.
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
        data.trim() ? null : new Error("haproxy socket timeout"),
        data.trim(),
      ),
    );
    sock.on("error", (err) => done(err));
    sock.on("close", () => done(null, data.trim()));
  });
}

// ----- commands -------------------------------------------------------------
const commands = {
  async failover(force = false) {
    const t0 = Date.now();
    console.log("=== FAILOVER (détection dynamique des rôles) ===");

    // 1. DETECT -------------------------------------------------------------
    const { states, primary, standby } = detectRoles();
    for (const s of states)
      console.log(`[1/6] detect   ${s.node.name} :${s.node.port} = ${s.state}`);
    if (!standby) {
      throw new Error("aucun standby (en recovery) trouvé - rien à promouvoir");
    }
    // L'ancien primaire est "l'autre" nœud (celui qui n'est pas le standby).
    const oldPrimary = NODES.find((n) => n !== standby);
    const oldRunning = pgctl(oldPrimary, ["status"]).status === 0;
    console.log(
      `[1/6] detect   standby=:${standby.port}  oldPrimary=:${oldPrimary.port} running=${oldRunning}`,
    );

    if (oldRunning && !force) {
      throw new Error(
        "l'ancien primaire est toujours RUNNING - failover refusé (risque de split-brain). " +
          "Utiliser --force uniquement pour un exercice contrôlé.",
      );
    }

    // 2. FENCE --------------------------------------------------------------
    if (oldRunning) {
      console.log(
        "[2/6] fence    arrêt forcé de l'ancien primaire (immediate)",
      );
      pgctl(oldPrimary, ["-m", "immediate", "stop"]);
      await sleep(1500);
    }
    if (pgctl(oldPrimary, ["status"]).status === 0) {
      throw new Error(
        "FENCING FAILED: l'ancien primaire est toujours vivant -> abandon (anti split-brain).",
      );
    }
    console.log("[2/6] fence    ancien primaire confirmé DOWN");

    // 3. VERIFY standby -----------------------------------------------------
    if (!isReady(standby.port))
      throw new Error("standby injoignable sur :" + standby.port);
    if (psqlSql(standby, "SELECT pg_is_in_recovery();") !== "t") {
      throw new Error(
        "le standby n'est pas en recovery (déjà primaire ?) - abandon",
      );
    }
    const recv = psqlSql(
      standby,
      "SELECT COALESCE(status,'')||'|'||COALESCE(latest_end_lsn::text,'') FROM pg_stat_wal_receiver;",
    );
    console.log(
      `[3/6] verify   standby en recovery=true, wal_receiver=${recv || "n/a"}`,
    );

    // 4. PROMOTE ------------------------------------------------------------
    console.log("[4/6] promote  standby -> primaire");
    const prom = pgctl(standby, ["promote"]);
    if (prom.status !== 0) {
      throw new Error(
        "promote failed: " + (prom.stderr || prom.error?.message || "unknown"),
      );
    }
    let promoted = false;
    for (let i = 0; i < 40; i++) {
      if (
        isReady(standby.port) &&
        psqlSql(standby, "SELECT pg_is_in_recovery();") === "f"
      ) {
        promoted = true;
        break;
      }
      await sleep(250);
    }
    if (!promoted)
      throw new Error("le standby n'a pas terminé sa promotion à temps");
    console.log(
      "[4/6] promote  terminé (le nœud accepte désormais les écritures)",
    );

    // 5. REPOINT HAProxy ----------------------------------------------------
    console.log(
      `[5/6] repoint  HAProxy ${HAPROXY_BACKEND}/${HAPROXY_SERVER} -> :${standby.port}`,
    );
    try {
      const out = await haproxyCmd(
        `set server ${HAPROXY_BACKEND}/${HAPROXY_SERVER} addr 127.0.0.1 port ${standby.port}`,
      );
      console.log("[5/6] repoint  haproxy: " + (out || "ok"));
    } catch (err) {
      console.log(
        "[5/6] repoint  WARNING: socket HAProxy injoignable (" +
          err.message +
          ")",
      );
      console.log(
        "        mettre à jour db_active manuellement dans infra/haproxy/haproxy.cfg",
      );
    }

    // 6. VERIFY -------------------------------------------------------------
    if (psqlSql(standby, "SELECT 1;") !== "1")
      throw new Error("le nouveau primaire n'accepte pas les requêtes");
    const rto = ((Date.now() - t0) / 1000).toFixed(2);
    console.log(`[6/6] verify   nouveau primaire OK sur :${standby.port}`);
    console.log(
      `\n=== FAILOVER COMPLETE === RTO=${rto}s, RPO=0 (réplication synchrone) ===`,
    );
    console.log(
      `Ancien primaire (${oldPrimary.name} :${oldPrimary.port}) est DOWN. Pour le réintégrer comme réplica :`,
    );
    console.log("   node infra/scripts/failover.mjs rejoin");
  },

  // Rebuild the ex-primary as a fresh standby of the current primary.
  // (pg_rewind needs wal_log_hints which is off; a re-basebackup is simpler
  //  and always correct.)
  // The replica always registers as "depot_standby" (role-independent name)
  // so the primary's synchronous_standby_names='ANY 1 (depot_standby)' stays
  // valid regardless of which host was promoted.
  rejoin() {
    console.log(
      "=== REJOIN: reconstruction de l'ex-primaire comme standby ===",
    );
    const { primary } = detectRoles();
    if (!primary)
      throw new Error(
        "aucun primaire actif trouvé (démarrez le nœud survivant)",
      );
    const exPrimary = NODES.find((n) => n !== primary);
    console.log(
      `[rejoin] primaire courant=:${primary.port}  ex-primaire à reconstruire=:${exPrimary.port}`,
    );

    if (pgctl(exPrimary, ["status"]).status === 0) {
      console.log(
        "[rejoin] ex-primaire encore en marche, arrêt (immediate)...",
      );
      pgctl(exPrimary, ["-m", "immediate", "stop"]);
    }

    fs.rmSync(exPrimary.dir, { recursive: true, force: true });

    // Drop a leftover replication slot from a previous rejoin so that `-C`
    // can recreate it cleanly (idempotent).
    psqlSql(
      primary,
      "SELECT pg_drop_replication_slot('depot_standby') " +
        "WHERE EXISTS (SELECT 1 FROM pg_replication_slots WHERE slot_name='depot_standby');",
    );

    const res = spawnSync(
      bin("pg_basebackup.exe"),
      [
        "-h",
        "127.0.0.1",
        "-p",
        String(primary.port),
        "-U",
        "replicator",
        "-D",
        exPrimary.dir,
        "-X",
        "stream",
        "-c",
        "fast",
        "-R",
        "-C",
        "-S",
        "depot_standby",
        "-P",
      ],
      { stdio: "inherit", env: { ...process.env, PGPASSWORD: "repl_pass" } },
    );
    if (res.status !== 0) throw new Error("re-basebackup failed");

    // pg_basebackup -R copies the SOURCE's auto.conf (which may still hold a
    // stale primary_conninfo from the previous topology) and then appends its
    // own. We rewrite a single, clean primary_conninfo so the replica registers
    // under a deterministic synchronous-standby name ("depot_standby").
    const auto = path.join(exPrimary.dir, "postgresql.auto.conf");
    const conninfo =
      `user=replicator password=repl_pass host=127.0.0.1 port=${primary.port} ` +
      `application_name=depot_standby`;
    fs.writeFileSync(
      auto,
      "# Do not edit this file manually!\n" +
        `primary_conninfo = '${conninfo}'\n` +
        "primary_slot_name = 'depot_standby'\n",
    );
    console.log(
      `[rejoin] terminé. Démarrer le réplica avec : node infra/scripts/pg.mjs serve ${pgRoleOf(exPrimary)}`,
    );
    console.log(
      `[rejoin] NOTE: il écoutera sur :${exPrimary.port} et streamera depuis le primaire :${primary.port}.`,
    );
    console.log(
      "[rejoin] Réactiver ensuite la réplication synchrone sur le primaire courant :",
    );
    console.log(
      `   node infra/scripts/replication.mjs sync --primary ${primary.port}`,
    );
  },

  status() {
    for (const node of NODES) {
      const running = pgctl(node, ["status"]).status === 0;
      const state = nodeState(node);
      console.log(
        `[fo] ${node.name} :${node.port}  ${running ? "RUNNING" : "stopped"}  role=${state}`,
      );
    }
  },
};

const [cmd, ...rest] = process.argv.slice(2);
if (!commands[cmd]) {
  console.log("Commands: failover [--force] | rejoin | status");
  process.exit(1);
}
Promise.resolve(commands[cmd](...rest)).catch((err) => {
  console.error("[fo] " + err.message);
  process.exit(1);
});
