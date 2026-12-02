// =============================================================================
//  backends.mjs - Manage the N stateless backend instances (Tier 2)
//
//  Each instance runs the exact same code (back-end/server.js) against the
//  same database; only PORT + INSTANCE_ID differ. This is what makes the
//  Tier-3 load balancer able to spread traffic across identical replicas.
//
//  Usage:
//    node infra/scripts/backends.mjs start  <all|backend-1|backend-2>
//    node infra/scripts/backends.mjs serve  <backend-1|backend-2>   (foreground)
//    node infra/scripts/backends.mjs stop   <all|backend-1|backend-2>
//    node infra/scripts/backends.mjs status
//
//  `start` spawns DETACHED and records a PID file. `serve` stays attached to
//  the current terminal (used in sandboxes that kill detached children).
// =============================================================================

import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const BACKEND_DIR = path.join(ROOT, "back-end");
const PIDDIR = path.join(ROOT, "runtime", "pids");
const LOGDIR = path.join(ROOT, "runtime", "logs");

// Single source of truth for the pool of backend instances.
export const INSTANCES = [
  { id: "backend-1", port: 5001 },
  { id: "backend-2", port: 5002 },
];

const byId = (id) => INSTANCES.find((i) => i.id === id);
const pidFile = (id) => path.join(PIDDIR, `${id}.pid`);
const logFile = (id) => path.join(LOGDIR, `${id}.log`);

function ensureDirs() {
  fs.mkdirSync(PIDDIR, { recursive: true });
  fs.mkdirSync(LOGDIR, { recursive: true });
}

function readPid(id) {
  try {
    return Number(fs.readFileSync(pidFile(id), "utf8").trim());
  } catch {
    return null;
  }
}

function isAlive(pid) {
  if (!pid) return false;
  const res = spawnSync("tasklist", ["/FI", `PID eq ${pid}`], {
    stdio: ["ignore", "pipe", "ignore"],
  });
  return res.stdout ? res.stdout.toString().includes(String(pid)) : false;
}

function childEnv(inst) {
  return { ...process.env, PORT: String(inst.port), INSTANCE_ID: inst.id };
}

const commands = {
  start(arg) {
    ensureDirs();
    const targets =
      arg === "all" ? INSTANCES : [byId(arg)].filter(Boolean);
    if (targets.length === 0) throw new Error(`unknown instance "${arg}"`);

    for (const inst of targets) {
      const pid = readPid(inst.id);
      if (isAlive(pid)) {
        console.log(`[b] ${inst.id} already running (pid ${pid})`);
        continue;
      }
      const out = fs.openSync(logFile(inst.id), "a");
      const child = spawn(process.execPath, ["server.js"], {
        cwd: BACKEND_DIR,
        env: childEnv(inst),
        detached: true,
        stdio: ["ignore", out, out],
      });
      child.unref();
      fs.writeFileSync(pidFile(inst.id), String(child.pid));
      console.log(`[b] ${inst.id} started on :${inst.port} (pid ${child.pid})`);
    }
  },

  serve(arg) {
    ensureDirs();
    const inst = byId(arg);
    if (!inst) throw new Error(`unknown instance "${arg}"`);
    console.log(`[b] ${inst.id} serving (foreground) on :${inst.port}`);
    const res = spawnSync(process.execPath, ["server.js"], {
      cwd: BACKEND_DIR,
      env: childEnv(inst),
      stdio: "inherit",
    });
    process.exit(res.status || 0);
  },

  stop(arg) {
    const targets = arg === "all" ? INSTANCES : [byId(arg)].filter(Boolean);
    if (targets.length === 0) throw new Error(`unknown instance "${arg}"`);
    for (const inst of targets) {
      const pid = readPid(inst.id);
      if (!isAlive(pid)) {
        console.log(`[b] ${inst.id} not running`);
        continue;
      }
      spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
      try {
        fs.unlinkSync(pidFile(inst.id));
      } catch {}
      console.log(`[b] ${inst.id} stopped (pid ${pid})`);
    }
  },

  status() {
    for (const inst of INSTANCES) {
      const pid = readPid(inst.id);
      const alive = isAlive(pid);
      console.log(
        `[b] ${inst.id}: ${alive ? "RUNNING" : "stopped"} (port ${inst.port}${alive ? `, pid ${pid}` : ""})`,
      );
    }
  },
};

const [cmd, arg = "all"] = process.argv.slice(2);
if (!commands[cmd]) {
  console.log("Commands: start | serve | stop | status   <id|all>");
  process.exit(1);
}
try {
  commands[cmd](arg);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
