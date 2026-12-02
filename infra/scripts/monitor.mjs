// =============================================================================
//  monitor.mjs - Supervision de la plateforme distribuée (Phase 8)
//
//  Agrège l'état des 4 niveaux en une seule vue :
//    * Tier 1 : frontends Nginx (:8081 storefront, :8082 dashboard) ;
//    * Tier 2 : les deux instances backend (santé, latence DB, uptime) ;
//    * Tier 3 : HAProxy (état des serveurs, répartition des requêtes) ;
//    * Tier 4 : PostgreSQL (primaire actif, réplica, décalage de réplication).
//
//  Usage:
//    node infra/scripts/monitor.mjs            # tableau de bord complet
//    node infra/scripts/monitor.mjs --watch    # rafraîchissement continu (5s)
//
//  Code de sortie : 0 si tous les niveaux sont sains, 1 sinon (utilisable
//  comme sonde de supervision.
// =============================================================================

import net from "node:net";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const require = createRequire(path.join(ROOT, "back-end", "package.json"));
const { Client } = require("pg");

const LB = "http://localhost:8080"; // HAProxy (point d'entrée public)
const NGINX = { storefront: 8081, dashboard: 8082 };
const BACKENDS = [
  { id: "backend-1", port: 5001 },
  { id: "backend-2", port: 5002 },
];
const DB_NODES = [
  { role: "node-A", port: 5433 },
  { role: "node-B", port: 5434 },
];
const POOL = { user: "postgres", database: "postgres" };
const HAPROXY_SOCK = { host: "127.0.0.1", port: 9999 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- helpers ----------------------------------------------------------------
function haproxy(cmd) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection(HAPROXY_SOCK);
    let data = "";
    sock.setTimeout(3000);
    sock.on("connect", () => sock.write(cmd + "\n"));
    sock.on("data", (c) => (data += c.toString()));
    sock.on("end", () => resolve(data));
    sock.on("close", () => resolve(data));
    sock.on("timeout", () => {
      sock.destroy();
      resolve(data);
    });
    sock.on("error", reject);
  });
}

// Parse HAProxy "show stat" CSV (première ligne d'en-tête préfixée par "# ").
function parseStats(csv) {
  const lines = csv.split(/\r?\n/).filter(Boolean);
  if (lines.length === 0) return [];
  const header = lines[0].replace(/^#\s*/, "").split(",");
  return lines.slice(1).map((line) => {
    const cols = line.split(",");
    const row = {};
    header.forEach((h, i) => (row[h] = cols[i]));
    return row;
  });
}

async function getJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return { ok: res.ok, status: res.status, data: await res.json() };
  } catch (err) {
    return { ok: false, error: err.name };
  }
}

async function query(node, sql) {
  const client = new Client({ ...POOL, host: "127.0.0.1", port: node.port });
  try {
    await client.connect();
    const { rows } = await client.query(sql);
    return { ok: true, rows };
  } catch (err) {
    return { ok: false, error: err.code || err.message };
  } finally {
    await client.end().catch(() => {});
  }
}

// --- sections ---------------------------------------------------------------
async function backendSection() {
  console.log("\n[Tier 2] Instances backend (via HAProxy et en direct)");
  let healthy = 0;
  for (const b of BACKENDS) {
    const h = await getJson(`http://127.0.0.1:${b.port}/health`);
    const ok = h.ok && h.data?.status === "ok";
    if (ok) healthy++;
    console.log(
      `   ${ok ? "OK  " : "DOWN"} ${b.id} :${b.port}  ` +
        (ok
          ? `db=${h.data.db.latencyMs}ms, uptime=${h.data.uptimeSeconds}s`
          : `(${h.error || h.status})`),
    );
  }
  return healthy === BACKENDS.length;
}

async function distributionSection(samples = 8) {
  console.log(`\n[Tier 3] Répartition des requêtes (${samples} appels via HAProxy :8080)`);
  const counts = {};
  for (let i = 0; i < samples; i++) {
    const h = await getJson(`${LB}/health`);
    const id = h.data?.instanceId || "(aucun)";
    counts[id] = (counts[id] || 0) + 1;
  }
  for (const [id, n] of Object.entries(counts)) console.log(`   ${id}: ${n}/${samples}`);
}

async function haproxySection() {
  console.log("\n[Tier 3] HAProxy (socket admin :9999)");
  let rows;
  try {
    rows = parseStats(await haproxy("show stat"));
  } catch (err) {
    console.log("   ERREUR: socket admin injoignable (" + err.message + ")");
    return false;
  }
  const interesting = ["app_servers", "db_active"];
  for (const px of interesting) {
    for (const r of rows.filter((x) => x.pxname === px && x.svname !== "FRONTEND" && x.svname !== "BACKEND")) {
      const up = r.status === "UP";
      console.log(
        `   ${up ? "UP  " : "DOWN"} ${px}/${r.svname}  status=${r.status}` +
          ` check=${r.check_status}` +
          ` reqTot=${r.req_tot} hrsp5xx=${r.hrsp_5xx}` +
          ` lastchg=${r.lastchg}s`,
      );
    }
  }
  const fe = rows.find((x) => x.pxname === "http_in" && x.svname === "FRONTEND");
  if (fe) console.log(`   frontend http_in: reqTot=${fe.req_tot} sessions=${fe.scur}/${fe.smax}`);
  const dbFe = rows.find((x) => x.pxname === "db_in" && x.svname === "FRONTEND");
  if (dbFe) console.log(`   frontend db_in  : connTot=${dbFe.stot} concurrent=${dbFe.scur}`);
  return true;
}

async function dbSection() {
  console.log("\n[Tier 4] PostgreSQL (réplication)");
  let primary = null;
  let standby = null;
  for (const node of DB_NODES) {
    const r = await query(node, "SELECT pg_is_in_recovery() AS rec;");
    if (!r.ok) {
      console.log(`   ${node.role} :${node.port}  INJOIGNABLE (${r.error})`);
      continue;
    }
    const inRecovery = r.rows[0].rec === true;
    console.log(`   ${node.role} :${node.port}  ${inRecovery ? "standby (recovery)" : "PRIMAIRE (lecture/écriture)"}`);
    if (inRecovery) standby = node;
    else primary = node;
  }
  if (!primary) {
    console.log("   !! aucun primaire détecté");
    return false;
  }

  const rep = await query(
    primary,
    "SELECT application_name, state, sync_state, " +
      "COALESCE(replay_lag::text,'') AS replay_lag FROM pg_stat_replication;",
  );
  if (rep.ok && rep.rows.length) {
    for (const r of rep.rows) {
      console.log(
        `   réplica "${r.application_name}" state=${r.state} sync_state=${r.sync_state} lag=${r.replay_lag || "0"}`,
      );
    }
  } else {
    console.log("   !! aucun réplica connecté (réplication dégradée)");
  }

  const sync = await query(
    primary,
    "SELECT setting FROM pg_settings WHERE name='synchronous_commit';",
  );
  if (sync.ok) console.log(`   synchronous_commit=${sync.rows[0].setting}`);

  const ok = rep.ok && rep.rows.length > 0;
  return ok;
}

async function nginxSection() {
  console.log("\n[Tier 1] Frontends Nginx");
  for (const [name, port] of Object.entries(NGINX)) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`, {
        signal: AbortSignal.timeout(2500),
      });
      console.log(`   ${res.ok ? "OK  " : "DOWN"} ${name} :${port} (HTTP ${res.status})`);
    } catch (err) {
      console.log(`   DOWN ${name} :${port} (${err.name})`);
    }
  }
}

async function snapshot() {
  const stamp = new Date().toLocaleString();
  console.log("=".repeat(70));
  console.log(`  DEPOT Store - état de la plateforme  ${stamp}`);
  console.log("=".repeat(70));
  const b = await backendSection();
  await distributionSection();
  const h = await haproxySection();
  const d = await dbSection();
  await nginxSection();
  const allOk = b && h && d;
  console.log("\n" + "-".repeat(70));
  console.log(allOk ? "  ÉTAT GLOBAL: SAIN" : "  ÉTAT GLOBAL: DÉGRADÉ");
  console.log("-".repeat(70));
  return allOk;
}

const watch = process.argv.includes("--watch");
if (watch) {
  console.log("Mode --watch (Ctrl+C pour quitter).");
  // Rafraîchissement continu ; le code de sortie reste 0.
  // eslint-disable-next-line no-constant-condition
  while (true) {
    await snapshot();
    await sleep(5000);
    console.clear?.();
  }
} else {
  const ok = await snapshot();
  process.exitCode = ok ? 0 : 1;
}
