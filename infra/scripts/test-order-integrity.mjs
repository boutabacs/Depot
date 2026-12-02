// =============================================================================
//  test-order-integrity.mjs - Vérification de l'intégrité transactionnelle (Phase 7)
//
//  Vérifie, à travers l'équilibreur de charge (Tier 3 -> Tier 2 -> Tier 4) :
//    1. le montant est recalculé côté serveur (le montant client est ignoré) ;
//    2. le stock est décrémenté atomiquement ;
//    3. une clé d'idempotence rejouée ne crée pas de doublon ;
//    4. le stock insuffisant est refusé (409) sans jamais devenir négatif ;
//    5. les quantités invalides sont refusées (400).
//
//  Usage:
//    node infra/scripts/test-order-integrity.mjs [baseUrl]
//    (baseUrl par défaut : http://localhost:8080/api/v1, soit HAProxy)
// =============================================================================

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const BACKEND = path.join(ROOT, "back-end");

// Résolution des dépendances depuis back-end/node_modules (pg, jsonwebtoken).
const require = createRequire(path.join(BACKEND, "package.json"));
const { Client } = require("pg");
const jwt = require("jsonwebtoken");

// --- Chargement minimal de back-end/.env --------------------------------------
function loadEnv() {
  const envPath = path.join(BACKEND, ".env");
  const env = {};
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && !line.trimStart().startsWith("#")) env[m[1]] = m[2];
  }
  return env;
}
const env = loadEnv();
const BASE_URL = process.argv[2] || "http://localhost:8080/api/v1";

let passed = 0;
let failed = 0;
const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (ok) passed++;
  else failed++;
  console.log(
    `${ok ? "  OK  " : " FAIL "} ${name}${detail ? `  -> ${detail}` : ""}`,
  );
}

async function postJson(pathname, body, token) {
  const res = await fetch(`${BASE_URL}${pathname}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { token: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* corps non JSON */
  }
  return { status: res.status, data };
}

async function main() {
  const db = new Client({ connectionString: env.DATABASE_URL });
  await db.connect();

  // Un utilisateur (FK) et un produit de référence.
  let user = (await db.query("SELECT id FROM users LIMIT 1")).rows[0];
  let tempUser = false;
  if (!user) {
    const id = "testuser" + Date.now().toString(16);
    await db.query(
      `INSERT INTO users (id, username, email, password) VALUES ($1,$2,$3,$4)`,
      [id, id, `${id}@test.local`, "x"],
    );
    user = { id };
    tempUser = true;
  }

  const product = (
    await db.query(
      "SELECT id, title, price, stock FROM products ORDER BY id LIMIT 1",
    )
  ).rows[0];
  if (!product)
    throw new Error("Aucun produit en base : lancez d'abord le seed.");

  const token = jwt.sign({ id: user.id, isAdmin: false }, env.JWT_SEC);
  const originalStock = product.stock;

  console.log(`\n=== Intégrité commandes (via ${BASE_URL}) ===`);
  console.log(
    `Produit: ${product.title} (${product.id}) prix=${product.price} stock=${originalStock}\n`,
  );

  const qty = 2;
  const expectedAmount = Math.round(product.price * qty * 100) / 100;
  const key = "test-" + Date.now().toString(16);
  const orderBody = {
    userId: user.id,
    products: [{ productId: product.id, quantity: qty }],
    amount: 1, // montant falsifié : doit être ignoré par le serveur
    address: {
      firstName: "Test",
      lastName: "Integrite",
      city: "Alger",
      email: "test@test.local",
    },
    paymentMethod: "cash",
    idempotencyKey: key,
  };

  const createdIds = [];
  const restoreStock = async () => {
    await db.query("UPDATE products SET stock = $2 WHERE id = $1", [
      product.id,
      originalStock,
    ]);
  };

  try {
    // --- Test 1 : recalcul serveur + décrément du stock -----------------------
    const t1 = await postJson("/order", orderBody, token);
    createdIds.push(t1.data?._id);
    check(
      "1. Commande créée (statut 2xx)",
      t1.status >= 200 && t1.status < 300,
      `status=${t1.status}`,
    );
    check(
      "1. Montant recalculé côté serveur (1 falsifié -> " +
        expectedAmount +
        ")",
      t1.data?.amount === expectedAmount,
      `amount=${t1.data?.amount}`,
    );
    const afterT1 = (
      await db.query("SELECT stock FROM products WHERE id = $1", [product.id])
    ).rows[0].stock;
    check(
      `1. Stock décrémenté de ${qty} (${originalStock} -> ${originalStock - qty})`,
      afterT1 === originalStock - qty,
      `stock=${afterT1}`,
    );

    // --- Test 2 : idempotence -------------------------------------------------
    const t2 = await postJson("/order", orderBody, token);
    const afterT2 = (
      await db.query("SELECT stock FROM products WHERE id = $1", [product.id])
    ).rows[0].stock;
    check(
      "2. Rejeu : même commande renvoyée",
      t2.data?._id === t1.data?._id,
      `id=${t2.data?._id}`,
    );
    check("2. Rejeu : stock inchangé", afterT2 === afterT1, `stock=${afterT2}`);

    // --- Test 3 : stock insuffisant ------------------------------------------
    const t3 = await postJson(
      "/order",
      {
        ...orderBody,
        idempotencyKey: key + "-over",
        products: [{ productId: product.id, quantity: originalStock + 1000 }],
      },
      token,
    );
    const afterT3 = (
      await db.query("SELECT stock FROM products WHERE id = $1", [product.id])
    ).rows[0].stock;
    check(
      "3. Stock insuffisant refusé (409)",
      t3.status === 409,
      `status=${t3.status}`,
    );
    check(
      "3. Stock inchangé après refus",
      afterT3 === afterT2,
      `stock=${afterT3}`,
    );

    // --- Test 4 : quantité invalide ------------------------------------------
    const t4 = await postJson(
      "/order",
      {
        ...orderBody,
        idempotencyKey: key + "-zero",
        products: [{ productId: product.id, quantity: 0 }],
      },
      token,
    );
    check(
      "4. Quantité nulle refusée (400)",
      t4.status === 400,
      `status=${t4.status}`,
    );

    // --- Test 5 : produit inexistant -----------------------------------------
    const t5 = await postJson(
      "/order",
      {
        ...orderBody,
        idempotencyKey: key + "-missing",
        products: [{ productId: "nope", quantity: 1 }],
      },
      token,
    );
    check(
      "5. Produit inexistant refusé (400)",
      t5.status === 400,
      `status=${t5.status}`,
    );

    // --- Test 6 : non authentifié --------------------------------------------
    const t6 = await postJson("/order", orderBody);
    check(
      "6. Sans jeton : refusé (401)",
      t6.status === 401,
      `status=${t6.status}`,
    );
  } finally {
    // Nettoyage : suppression des commandes de test + restauration du stock.
    if (createdIds.filter(Boolean).length) {
      await db.query("DELETE FROM orders WHERE id = ANY($1::text[])", [
        createdIds.filter(Boolean),
      ]);
    }
    await restoreStock();
    if (tempUser) await db.query("DELETE FROM users WHERE id = $1", [user.id]);
    await db.end();
  }

  console.log(`\n=== ${passed} OK / ${failed} échec(s) ===\n`);
  // On fixe le code de sortie et on laisse la boucle d'événements se terminer
  // proprement (évite une assertion libuv connue de Node sur Windows).
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((err) => {
  console.error("Erreur du test :", err.message);
  process.exitCode = 1;
});
