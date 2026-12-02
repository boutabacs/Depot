// =============================================================================
//  pg.mjs - Native Windows PostgreSQL control (no Docker / no WSL)
//
//  Controls the two local clusters used for the Tier-4 replication design:
//    * primary  -> runtime/pg/primary  on :5433   (read/write)
//    * standby  -> runtime/pg/standby  on :5434   (streaming replica, read-only)
//
//  Usage:
//    node infra/scripts/pg.mjs init <primary|standby>
//    node infra/scripts/pg.mjs start <primary|standby>
//    node infra/scripts/pg.mjs stop  <primary|standby> [fast|immediate]
//    node infra/scripts/pg.mjs status <primary|standby>
//    node infra/scripts/pg.mjs ready  <primary|standby>
//    node infra/scripts/pg.mjs promote <standby>
//    node infra/scripts/pg.mjs psql   <primary|standby> "<SQL>"
//
//  Processes are spawned DETACHED so the control terminal can exit without
//  killing the database (pg_ctl in this shell keeps the console handle open).
// =============================================================================

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");

const PGBIN = process.env.PGBIN || "C:\\Program Files\\PostgreSQL\\18\\bin";
const bin = (name) => path.join(PGBIN, name);

const RUNTIME = path.join(ROOT, "runtime");
const LOGDIR = path.join(RUNTIME, "logs");

const NODES = {
  primary: {
    dir: path.join(RUNTIME, "pg", "primary"),
    port: 5433,
    log: path.join(LOGDIR, "pg-primary.log"),
  },
  standby: {
    dir: path.join(RUNTIME, "pg", "standby"),
    port: 5434,
    log: path.join(LOGDIR, "pg-standby.log"),
  },
};

// Server options shared by both roles. wal_level=replica is required for
// streaming replication; the primary also needs WAL senders.
const COMMON_OPTS = [
  "listen_addresses=127.0.0.1",
  "wal_level=replica",
  "max_wal_senders=10",
  "wal_keep_size=256MB",
  "hot_standby=on",
];

function ensureDirs() {
  fs.mkdirSync(LOGDIR, { recursive: true });
}

function node(role) {
  const n = NODES[role];
  if (!n) {
    console.error(`Unknown role "${role}" (expected: primary | standby)`);
    process.exit(1);
  }
  return n;
}

function run(binName, args, opts = {}) {
  return spawnSync(bin(binName), args, { stdio: "inherit", ...opts });
}

function isRunning(n) {
  const res = spawnSync(bin("pg_ctl.exe"), ["-D", n.dir, "status"], {
    stdio: "ignore",
  });
  return res.status === 0;
}

function isReady(n) {
  const res = spawnSync(
    bin("pg_isready.exe"),
    ["-h", "127.0.0.1", "-p", String(n.port)],
    { stdio: "ignore" },
  );
  return res.status === 0;
}

async function waitReady(n, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (isReady(n)) return true;
    await new Promise((r) => setTimeout(r, 300));
  }
  return false;
}

const commands = {
  init(role) {
    const n = node(role);
    ensureDirs();
    if (fs.existsSync(path.join(n.dir, "PG_VERSION"))) {
      console.log(`[pg] ${role} already initialized at ${n.dir}`);
      return;
    }
    console.log(`[pg] initdb ${role} -> ${n.dir}`);
    const res = run("initdb.exe", [
      "-D",
      n.dir,
      "-U",
      "postgres",
      "-E",
      "UTF8",
      "--auth-local=trust",
      "--auth-host=trust",
    ]);
    if (res.status !== 0) process.exit(res.status || 1);
    console.log(`[pg] ${role} initialized.`);
  },

  start(role) {
    const n = node(role);
    ensureDirs();
    if (isRunning(n)) {
      console.log(`[pg] ${role} already running on :${n.port}`);
      return;
    }
    const opts = [`-p`, String(n.port)];
    for (const o of COMMON_OPTS) opts.push("-c", o);
    const args = ["-D", n.dir, ...opts];
    const out = fs.openSync(n.log, "a");
    const child = spawn(bin("postgres.exe"), args, {
      detached: true,
      stdio: ["ignore", out, out],
      cwd: ROOT,
    });
    child.unref();
    console.log(`[pg] ${role} starting on :${n.port} (log: ${n.log})`);
  },

  // Runs the server in the FOREGROUND, attached to the current terminal.
  // Use this as a long-lived background terminal in sandboxed environments
  // that kill detached children when the launching shell exits.
  serve(role) {
    const n = node(role);
    ensureDirs();
    const opts = [`-p`, String(n.port)];
    for (const o of COMMON_OPTS) opts.push("-c", o);
    console.log(`[pg] ${role} serving (foreground) on :${n.port}`);
    const res = run("postgres.exe", ["-D", n.dir, ...opts]);
    process.exit(res.status || 0);
  },

  async stop(role, mode = "fast") {
    const n = node(role);
    if (!isRunning(n)) {
      console.log(`[pg] ${role} not running`);
      return;
    }
    console.log(`[pg] stopping ${role} (mode=${mode})`);
    const res = run("pg_ctl.exe", ["-D", n.dir, "-m", mode, "stop"]);
    if (res.status !== 0) process.exit(res.status || 1);
  },

  status(role) {
    const n = node(role);
    const running = isRunning(n);
    console.log(
      `[pg] ${role}: ${running ? "RUNNING" : "stopped"} (port ${n.port})`,
    );
    process.exit(running ? 0 : 3);
  },

  async ready(role) {
    const n = node(role);
    const ok = await waitReady(n);
    console.log(`[pg] ${role}: ${ok ? "ready" : "NOT ready"} (port ${n.port})`);
    process.exit(ok ? 0 : 3);
  },

  promote(role) {
    const n = node(role);
    console.log(`[pg] promoting ${role} to primary`);
    const res = run("pg_ctl.exe", ["-D", n.dir, "promote"]);
    if (res.status !== 0) process.exit(res.status || 1);
  },

  psql(role, sql) {
    const n = node(role);
    const res = run("psql.exe", [
      "-h",
      "127.0.0.1",
      "-p",
      String(n.port),
      "-U",
      "postgres",
      "-d",
      "postgres",
      "-v",
      "ON_ERROR_STOP=1",
      "-c",
      sql,
    ]);
    process.exit(res.status || 0);
  },
};

// Dispatch -------------------------------------------------------------------
const [cmd, role, ...rest] = process.argv.slice(2);
if (!commands[cmd]) {
  console.log(
    "Commands: init | start | stop | status | ready | promote | psql  <primary|standby> [arg]",
  );
  process.exit(1);
}

Promise.resolve(commands[cmd](role, ...rest)).catch((err) => {
  console.error(err);
  process.exit(1);
});
