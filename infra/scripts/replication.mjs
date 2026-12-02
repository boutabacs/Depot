// =============================================================================
//  replication.mjs - Configure PostgreSQL STREAMING REPLICATION (Tier 4)
//
//  Topology (native Windows, no Docker):
//    primary  :5433  -> read/write, source of truth
//    standby  :5434  -> hot standby (read-only), streaming from the primary
//    HAProxy  :6432  -> virtual DB endpoint the apps connect to (failover-safe)
//
//  Consistency model: PHYSICAL STREAMING replication with
//    synchronous_commit = remote_apply  (see `replication.mjs sync`)
//  => RPO = 0 as long as the standby is connected; if the standby is down the
//     primary automatically falls back to async (documented trade-off).
//
//  Usage:
//    node infra/scripts/replication.mjs setup    # create role + base backup
//    node infra/scripts/replication.mjs sync      # enable synchronous commit
//    node infra/scripts/replication.mjs status    # show replication health/lag
//    node infra/scripts/replication.mjs check     # exit 0 if standby healthy
//
//  Après un failover les rôles sont permutés : on peut alors viser le nouveau
//  primaire avec --primary / --standby, ex. :
//    node infra/scripts/replication.mjs sync --primary 5434 --standby 5433
// =============================================================================

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

const PGBIN = process.env.PGBIN || "C:\\Program Files\\PostgreSQL\\18\\bin";
const bin = (name) => path.join(PGBIN, name);

const PRIMARY = {
  dir: path.join(ROOT, "runtime", "pg", "primary"),
  port: 5433,
};
const STANDBY = {
  dir: path.join(ROOT, "runtime", "pg", "standby"),
  port: 5434,
};

const REPL_USER = "replicator";
const REPL_PASS = "repl_pass";
const SLOT = "depot_standby";

// ----- helpers --------------------------------------------------------------
function psql(cfg, sql, { tuples = true } = {}) {
  const args = [
    "-h",
    "127.0.0.1",
    "-p",
    String(cfg.port),
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
    "-P",
    "pager=off",
  ];
  if (tuples) args.push("-t", "-A", "-F", "|");
  args.push("-c", sql);
  const res = spawnSync(bin("psql.exe"), args, { encoding: "utf8" });
  return {
    ok: res.status === 0,
    out: (res.stdout || "").trim(),
    err: (res.stderr || "").trim(),
  };
}

function isReady(port) {
  const res = spawnSync(
    bin("pg_isready.exe"),
    ["-h", "127.0.0.1", "-p", String(port)],
    { stdio: "ignore" },
  );
  return res.status === 0;
}

// ----- commands -------------------------------------------------------------
const commands = {
  setup() {
    if (!isReady(PRIMARY.port)) {
      throw new Error(
        `primary is not running on :${PRIMARY.port} - start it first ` +
          `(node infra/scripts/pg.mjs start primary)`,
      );
    }

    // 1. Dedicated replication role (idempotent).
    const role = psql(
      PRIMARY,
      `DO $$ BEGIN
         IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${REPL_USER}') THEN
           CREATE ROLE ${REPL_USER} WITH REPLICATION LOGIN PASSWORD '${REPL_PASS}';
         END IF;
       END $$;`,
      { tuples: false },
    );
    if (!role.ok) throw new Error(`could not create role: ${role.err}`);
    console.log(`[repl] role "${REPL_USER}" ready.`);

    // 2. Base backup (only if the standby data dir is not initialised yet).
    const already = fs.existsSync(path.join(STANDBY.dir, "PG_VERSION"));
    if (already) {
      console.log(
        `[repl] standby already initialised at ${STANDBY.dir} (skip).`,
      );
    } else {
      fs.mkdirSync(path.dirname(STANDBY.dir), { recursive: true });
      console.log(`[repl] pg_basebackup -> ${STANDBY.dir} (streaming WAL)`);
      const res = spawnSync(
        bin("pg_basebackup.exe"),
        [
          "-h",
          "127.0.0.1",
          "-p",
          String(PRIMARY.port),
          "-U",
          REPL_USER,
          "-D",
          STANDBY.dir,
          "-X",
          "stream",
          "-c",
          "fast",
          "-R", // write primary_conninfo + create standby.signal
          "-C", // create the replication slot
          "-S",
          SLOT,
          "-P",
        ],
        { stdio: "inherit", env: { ...process.env, PGPASSWORD: REPL_PASS } },
      );
      if (res.status !== 0) throw new Error("pg_basebackup failed");
      console.log("[repl] base backup complete.");
    }

    console.log("\n[repl] Next: start the standby and verify streaming:");
    console.log(
      "   node infra/scripts/pg.mjs start standby   (or: serve standby)",
    );
    console.log("   node infra/scripts/replication.mjs status");
  },

  // Enable synchronous replication so a committed order is guaranteed to be
  // present on the standby before the primary acknowledges it (RPO = 0).
  // NOTE: ALTER SYSTEM cannot run inside a multi-statement transaction, so
  // each setting is sent as its own psql call.
  sync() {
    const steps = [
      "ALTER SYSTEM SET synchronous_standby_names = 'ANY 1 (depot_standby)'",
      "ALTER SYSTEM SET synchronous_commit = 'remote_apply'",
      "SELECT pg_reload_conf()",
    ];
    for (const sql of steps) {
      const res = psql(PRIMARY, sql, { tuples: false });
      if (!res.ok) throw new Error(res.err);
    }
    console.log(
      "[repl] synchronous_commit=remote_apply, standby=depot_standby (reloaded).",
    );
  },

  status() {
    console.log("=== primary pg_stat_replication ===");
    const rep = psql(
      PRIMARY,
      "SELECT client_addr, state, sync_state, sent_lsn, replay_lsn, " +
        "COALESCE(write_lag::text,''), COALESCE(replay_lag::text,'') " +
        "FROM pg_stat_replication;",
    );
    console.log(rep.out || "(no replicas connected)");

    console.log("=== primary sync settings ===");
    const sync = psql(
      PRIMARY,
      "SELECT name || '=' || setting FROM pg_settings " +
        "WHERE name IN ('synchronous_commit','synchronous_standby_names');",
    );
    console.log(sync.out);

    console.log("=== standby pg_stat_wal_receiver ===");
    if (!isReady(STANDBY.port)) {
      console.log("(standby not running)");
    } else {
      const wr = psql(
        STANDBY,
        "SELECT status, written_lsn, latest_end_lsn, " +
          "COALESCE(last_msg_receipt_time::text,'') FROM pg_stat_wal_receiver;",
      );
      console.log(wr.ok ? wr.out || "(no WAL receiver)" : "ERROR: " + wr.err);
      const ro = psql(STANDBY, "SELECT pg_is_in_recovery();");
      console.log("standby in recovery: " + ro.out);
    }
  },

  check() {
    const rep = psql(
      PRIMARY,
      "SELECT count(*) FROM pg_stat_replication WHERE state='streaming';",
    );
    const streaming = Number(rep.out) > 0;
    console.log(
      `[repl] streaming replicas: ${rep.out} -> ${streaming ? "OK" : "DEGRADED"}`,
    );
    process.exit(streaming ? 0 : 3);
  },
};

const argv = process.argv.slice(2);
const [cmd] = argv;
// Surcouches optionnelles de port (utile quand les rôles sont permutés
// après un failover) : --primary <port> --standby <port>.
for (let i = 1; i < argv.length; i++) {
  if (argv[i] === "--primary" && argv[i + 1]) PRIMARY.port = Number(argv[++i]);
  else if (argv[i] === "--standby" && argv[i + 1])
    STANDBY.port = Number(argv[++i]);
}
if (!commands[cmd]) {
  console.log(
    "Commands: setup | sync | status | check   [--primary <port>] [--standby <port>]",
  );
  process.exit(1);
}
try {
  commands[cmd]();
} catch (err) {
  console.error("[repl] " + err.message);
  process.exit(1);
}
