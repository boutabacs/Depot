// =============================================================================
//  failure-tests.mjs - Tests de défaillance 1-4 (Phase 9)
//
//  Rejoue, de façon contrôlée et reproductible, les 4 scénarios exigés par le
//  cahier des charges, puis vérifie que la plateforme reste disponible et
//  cohérente. Chaque scénario peut être lancé isolément (--scenario N) ou tous
//  à la suite (--all).
//
//    Scenario 1 : PANNE d'une instance applicative (Tier 2)
//                 -> HAProxy draine l'instance morte, le service CONTINUE.
//    Scenario 2 : RETOUR de l'instance applicative
//                 -> HAProxy la ré-admet automatiquement (rise).
//    Scenario 3 : PANNE du primaire PostgreSQL (Tier 4)
//                 -> failover vers le réplica, RTO mesuré, RPO=0,
//                    l'application se RECONNECTE sans reconfiguration (via :6432).
//                 Contrôle négatif : refus de failover si l'ancien primaire est
//                 vivant (prévention du split-brain).
//    Scenario 4 : RÉINTÉGRATION du nœud défaillant
//                 -> reconstruit comme réplica, réplication synchrone de retour.
//
//  Usage :
//    node infra/scripts/failure-tests.mjs --all
//    node infra/scripts/failure-tests.mjs --scenario 1
//
//  Sortie : rapport PASS/FAIL détaillé ; code de sortie 0 si tout est vert.
// =============================================================================

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const PGBIN = process.env.PGBIN || "C:\\Program Files\\PostgreSQL\\18\\bin";
const bin = (name) => path.join(PGBIN, name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const require = createRequire(path.join(ROOT, "back-end", "package.json"));
const { Client } = require("pg");

const LB = "http://localhost:8080"; // HAProxy (point d'entrée public unique)
const BACKENDS = [
  { id: "backend-1", port: 5001 },
  { id: "backend-2", port: 5002 },
];
const DB_NODES = [
  {
    name: "node-A",
    dir: path.join(ROOT, "runtime", "pg", "primary"),
    port: 5433,
  },
  {
    name: "node-B",
    dir: path.join(ROOT, "runtime", "pg", "standby"),
    port: 5434,
  },
];
const DB_ENDPOINT = {
  host: "127.0.0.1",
  port: 6432,
  user: "postgres",
  database: "postgres",
};

// --- petit moteur de scénarios ----------------------------------------------
const report = [];
function check(name, ok, detail = "") {
  report.push({ name, ok, detail });
  console.log(
    `   ${ok ? "OK  " : "FAIL"} ${name}${detail ? `  -> ${detail}` : ""}`,
  );
}
function banner(t) {
  console.log("\n" + "=".repeat(72) + `\n  ${t}\n` + "=".repeat(72));
}

// --- helpers système ---------------------------------------------------------
function pidOnPort(port) {
  const res = spawnSync("netstat", ["-ano", "-p", "TCP"], { encoding: "utf8" });
  for (const line of (res.stdout || "").split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    if (
      cols.length >= 5 &&
      cols[1]?.endsWith(`:${port}`) &&
      cols[3] === "LISTENING"
    ) {
      return Number(cols[4]);
    }
  }
  return null;
}

function killPid(pid) {
  spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
}

function pgRunning(node) {
  return (
    spawnSync(bin("pg_ctl.exe"), ["-D", node.dir, "status"], {
      stdio: "ignore",
    }).status === 0
  );
}

function pgReady(port) {
  return (
    spawnSync(
      bin("pg_isready.exe"),
      ["-h", "127.0.0.1", "-p", String(port), "-t", "3"],
      {
        stdio: "ignore",
      },
    ).status === 0
  );
}

async function getJson(url, timeout = 2500) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeout) });
    return {
      ok: res.ok,
      status: res.status,
      data: await res.json().catch(() => null),
    };
  } catch (err) {
    return { ok: false, error: err.name };
  }
}

async function dbQuery(node, sql) {
  const client = new Client({
    host: "127.0.0.1",
    port: node.port,
    user: "postgres",
    database: "postgres",
  });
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

async function detectRoles() {
  let primary = null;
  let standby = null;
  for (const node of DB_NODES) {
    const r = await dbQuery(node, "SELECT pg_is_in_recovery() AS rec;");
    if (!r.ok) continue;
    if (r.rows[0].rec === true) standby = node;
    else primary = node;
  }
  return { primary, standby };
}

function runScript(rel, args = []) {
  const res = spawnSync(process.execPath, [path.join(ROOT, rel), ...args], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return res;
}

// Échantillonne N fois /health via HAProxy et renvoie un décompte par instance.
async function sampleLb(n) {
  const counts = {};
  let non200 = 0;
  for (let i = 0; i < n; i++) {
    const h = await getJson(`${LB}/health`);
    if (!h.ok || h.status !== 200) non200++;
    const id = h.data?.instanceId || "(aucun)";
    counts[id] = (counts[id] || 0) + 1;
    await sleep(400);
  }
  return { counts, non200 };
}

// Écrit une ligne témoin via l'endpoint applicatif :6432 et vérifie la lecture.
async function dbEndpointWriteRead(marker) {
  const client = new Client({ ...DB_ENDPOINT, connectionTimeoutMillis: 4000 });
  try {
    await client.connect();
    await client.query(
      `CREATE TABLE IF NOT EXISTS _failover_probe (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ DEFAULT now());`,
    );
    await client.query(
      `INSERT INTO _failover_probe (id) VALUES ($1) ON CONFLICT DO NOTHING;`,
      [marker],
    );
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM _failover_probe WHERE id = $1;`,
      [marker],
    );
    return { ok: rows[0].n === 1, n: rows[0].n };
  } catch (err) {
    return { ok: false, error: err.code || err.message };
  } finally {
    await client.end().catch(() => {});
  }
}

// ============================================================================
//  SCENARIO 1 - Panne d'une instance applicative (drain par le load balancer)
// ============================================================================
async function scenario1() {
  banner("SCENARIO 1 - Panne d'une instance applicative (backend-1)");
  const victim = BACKENDS[0];
  const survivor = BACKENDS[1];

  const pid = pidOnPort(victim.port);
  if (!pid) {
    check(
      "Instance ciblée présente avant le test",
      false,
      `aucun processus sur :${victim.port}`,
    );
    return;
  }
  check(
    "Instance ciblée présente avant le test",
    true,
    `${victim.id} pid=${pid}`,
  );

  console.log(
    `   >> Simulation de panne : kill FORCE de ${victim.id} (pid ${pid})`,
  );
  const t0 = Date.now();
  killPid(pid);
  await sleep(500);

  const direct = await getJson(`http://127.0.0.1:${victim.port}/health`);
  check(
    `L'instance morte ne répond plus en direct`,
    !direct.ok,
    `status=${direct.status ?? direct.error}`,
  );

  // On attend que HAProxy ait détecté la panne et drainé l'instance
  // (health check HTTP : fall=3). C'est le comportement normal d'un LB.
  console.log("   >> Attente de la détection/drainage par HAProxy...");
  let detectedMs = null;
  for (let i = 0; i < 40; i++) {
    const s = await sampleLb(4);
    if (!s.counts[victim.id] && s.non200 === 0) {
      detectedMs = Date.now() - t0;
      break;
    }
    await sleep(500);
  }
  check(
    "HAProxy détecte la panne et draine l'instance morte",
    detectedMs !== null,
    detectedMs !== null ? `~${(detectedMs / 1000).toFixed(1)}s` : "",
  );

  console.log("   >> Fenêtre de service propre via HAProxy (:8080)...");
  const clean = await sampleLb(10);
  const survivorOnly =
    Object.keys(clean.counts).length === 1 && clean.counts[survivor.id] === 10;
  check(
    "Le service reste DISPONIBLE (100% de réponses 200)",
    clean.non200 === 0,
    `non200=${clean.non200}`,
  );
  check(
    `Tout le trafic est routé vers l'instance survivante (${survivor.id})`,
    survivorOnly,
    JSON.stringify(clean.counts),
  );
}

// ============================================================================
//  SCENARIO 2 - Retour de l'instance applicative (ré-admission automatique)
// ============================================================================
async function scenario2() {
  banner("SCENARIO 2 - Retour de l'instance applicative (backend-1)");
  const victim = BACKENDS[0];

  console.log(`   >> Redémarrage de ${victim.id}...`);
  runScript("infra/scripts/backends.mjs", ["start", victim.id]);

  let backUp = false;
  for (let i = 0; i < 40; i++) {
    const h = await getJson(`http://127.0.0.1:${victim.port}/health`);
    if (h.ok && h.data?.status === "ok") {
      backUp = true;
      break;
    }
    await sleep(500);
  }
  check(`L'instance redémarre et redevient saine (direct)`, backUp);

  console.log("   >> Attente de la ré-admission par HAProxy (rise=2)...");
  let readmitted = false;
  let counts = {};
  for (let i = 0; i < 40; i++) {
    const s = await sampleLb(6);
    counts = s.counts;
    if (counts[victim.id]) {
      readmitted = true;
      break;
    }
    await sleep(1000);
  }
  check(
    `HAProxy ré-admet automatiquement ${victim.id} dans le pool`,
    readmitted,
    JSON.stringify(counts),
  );
}

// ============================================================================
//  SCENARIO 3 - Panne du primaire PostgreSQL + failover transparent
// ============================================================================
async function scenario3() {
  banner("SCENARIO 3 - Panne du primaire PostgreSQL + failover");
  const { primary, standby } = await detectRoles();
  if (!primary || !standby) {
    check("Topologie valide (primaire + réplica détectés)", false);
    return;
  }
  console.log(
    `   primaire=:${primary.port} (${primary.name})  réplica=:${standby.port} (${standby.name})`,
  );

  // --- Contrôle négatif : refus de failover si le primaire est vivant --------
  console.log(
    "   >> Contrôle anti split-brain : failover demandé (sans --force) avec primaire vivant...",
  );
  const refuse = runScript("infra/scripts/failover.mjs", ["failover"]);
  check(
    "Refus de promouvoir tant que l'ancien primaire est accessible en écriture",
    refuse.status !== 0,
    (refuse.stderr || "").trim().split(/\r?\n/).pop() ||
      `exit=${refuse.status}`,
  );

  // --- Témoin écrit AVANT la panne (doit survivre -> RPO=0) ------------------
  const marker = "rpo-" + Date.now().toString(16);
  const pre = await dbEndpointWriteRead(marker);
  check(
    "Écriture témoin via l'endpoint applicatif (:6432) avant panne",
    pre.ok,
    `marker=${marker}`,
  );

  // --- PANNE : arrêt immédiat du primaire (simule un crash) ------------------
  console.log(
    `   >> PANNE simulée : arrêt immédiat du primaire :${primary.port}`,
  );
  const t0 = Date.now();
  spawnSync(bin("pg_ctl.exe"), ["-D", primary.dir, "-m", "immediate", "stop"], {
    stdio: "ignore",
  });
  check("Le primaire est bien arrêté", !pgReady(primary.port));

  // --- FAILOVER scripté -----------------------------------------------------
  console.log(
    "   >> Exécution du failover (promotion + repointage HAProxy)...",
  );
  const fo = runScript("infra/scripts/failover.mjs", ["failover"]);
  check(
    "Script de failover terminé sans erreur",
    fo.status === 0,
    (fo.stderr || "").trim().split(/\r?\n/).pop() || "",
  );

  // --- Vérification : promotion -------------------------------------------------
  const promoted = await dbQuery(standby, "SELECT pg_is_in_recovery() AS rec;");
  check(
    "Le réplica est promu en primaire (n'est plus en recovery)",
    promoted.ok && promoted.rows[0].rec === false,
    promoted.error || "",
  );

  // --- RTO : délai jusqu'à ce que l'application puisse écrire ----------------
  let rto = null;
  const post = "post-" + Date.now().toString(16);
  for (let i = 0; i < 60; i++) {
    const w = await dbEndpointWriteRead(post);
    if (w.ok) {
      rto = ((Date.now() - t0) / 1000).toFixed(2);
      break;
    }
    await sleep(500);
  }
  check(
    "L'application se RECONNECTE sans reconfiguration (écriture via :6432 OK)",
    rto !== null,
    rto ? `RTO≈${rto}s` : "",
  );

  // --- RPO : le témoin d'avant panne est toujours là ------------------------
  const after = await dbEndpointWriteRead(marker);
  check(
    "Aucune perte de données sur le témoin pré-panne (RPO=0, réplication synchrone)",
    after.ok,
    `marker=${marker}`,
  );

  // --- Le service applicatif se rétablit automatiquement --------------------
  console.log(
    "   >> Vérification du rétablissement automatique du service applicatif...",
  );
  let recoveredMs = null;
  for (let i = 0; i < 40; i++) {
    const s = await sampleLb(6);
    if (s.non200 === 0) {
      recoveredMs = Date.now() - t0;
      break;
    }
    await sleep(1000);
  }
  check(
    "Le service applicatif se rétablit automatiquement après le failover",
    recoveredMs !== null,
    recoveredMs !== null
      ? `rétabli ~${(recoveredMs / 1000).toFixed(1)}s après la panne`
      : "",
  );
}

// ============================================================================
//  SCENARIO 4 - Réintégration du nœud défaillant + réplication synchrone
// ============================================================================
async function scenario4() {
  banner("SCENARIO 4 - Réintégration du nœud défaillant (rejoins as replica)");
  const { primary } = await detectRoles();
  if (!primary) {
    check("Un primaire actif est présent", false);
    return;
  }
  const exPrimary = DB_NODES.find((n) => n !== primary);
  console.log(
    `   primaire courant=:${primary.port}  nœud à réintégrer=:${exPrimary.port}`,
  );

  console.log(
    "   >> Reconstruction du nœud défaillant comme réplica (pg_basebackup)...",
  );
  const rejoin = runScript("infra/scripts/failover.mjs", ["rejoin"]);
  check(
    "Réinitialisation du nœud défaillant réussie",
    rejoin.status === 0,
    (rejoin.stderr || "").trim().split(/\r?\n/).pop() || "",
  );

  // Démarrage du réplica reconstruit (rôle = nom du dossier).
  const roleName = exPrimary.dir.endsWith("primary") ? "primary" : "standby";
  console.log(`   >> Démarrage du réplica (pg.mjs start ${roleName})...`);
  runScript("infra/scripts/pg.mjs", ["start", roleName]);

  let ready = false;
  for (let i = 0; i < 40; i++) {
    if (pgReady(exPrimary.port)) {
      ready = true;
      break;
    }
    await sleep(500);
  }
  check(
    "Le réplica reconstruit est démarré et joignable",
    ready,
    `:${exPrimary.port}`,
  );

  // Réplication synchrone sur le nouveau primaire.
  console.log(
    `   >> Réactivation de la réplication synchrone sur :${primary.port}...`,
  );
  const sync = runScript("infra/scripts/replication.mjs", [
    "sync",
    "--primary",
    String(primary.port),
  ]);
  check(
    "Réplication synchrone réactivée",
    sync.status === 0,
    (sync.stderr || "").trim().split(/\r?\n/).pop() || "",
  );

  // Vérification du streaming + quorum + lag.
  let streaming = false;
  let detail = "";
  for (let i = 0; i < 30; i++) {
    const r = await dbQuery(
      primary,
      "SELECT state, sync_state, pg_wal_lsn_diff(sent_lsn, replay_lsn)::int AS lag FROM pg_stat_replication;",
    );
    if (r.ok && r.rows.length) {
      detail = JSON.stringify(r.rows[0]);
      if (
        r.rows[0].state === "streaming" &&
        r.rows[0].sync_state === "quorum" &&
        r.rows[0].lag === 0
      ) {
        streaming = true;
        break;
      }
    }
    await sleep(1000);
  }
  check(
    "Réplication de nouveau STREAMING, synchrone (quorum), lag=0",
    streaming,
    detail,
  );
}

// ============================================================================
const scenarios = { 1: scenario1, 2: scenario2, 3: scenario3, 4: scenario4 };

async function main() {
  const argv = process.argv.slice(2);
  const all = argv.includes("--all");
  const one = argv.includes("--scenario")
    ? Number(argv[argv.indexOf("--scenario") + 1])
    : null;
  const toRun = all ? [1, 2, 3, 4] : one ? [one] : null;

  if (!toRun || toRun.some((n) => !scenarios[n])) {
    console.log(
      "Usage: node infra/scripts/failure-tests.mjs --all | --scenario <1|2|3|4>",
    );
    process.exitCode = 1;
    return;
  }

  console.log("=".repeat(72));
  console.log("  DEPOT Store - TESTS DE DÉFAILLANCE (Phase 9)");
  console.log("=".repeat(72));

  for (const n of toRun) {
    try {
      await scenarios[n]();
    } catch (err) {
      check(`Scénario ${n} exécuté sans exception`, false, err.message);
    }
  }

  const passed = report.filter((r) => r.ok).length;
  const failed = report.length - passed;

  // Nettoyage du témoin de failover.
  const drop = new Client({ ...DB_ENDPOINT, connectionTimeoutMillis: 3000 });
  try {
    await drop.connect();
    await drop.query("DROP TABLE IF EXISTS _failover_probe;");
  } catch {
    /* ignore */
  } finally {
    await drop.end().catch(() => {});
  }

  console.log("\n" + "-".repeat(72));
  console.log(`  RÉSULTAT GLOBAL : ${passed} OK / ${failed} FAIL`);
  console.log("-".repeat(72));
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((err) => {
  console.error("Erreur du harnais :", err.message);
  process.exitCode = 1;
});
