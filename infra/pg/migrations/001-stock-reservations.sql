-- =====================================================================
--  001-stock-reservations.sql
--
--  Ajoute la gestion du stock reserve (commandes en cours) sur une base
--  deja existante. Idempotent : peut etre rejoue sans erreur.
--
--  A executer avec un role proprietaire (postgres), par exemple :
--    docker compose exec -T db-primary psql -U postgres -d depot \
--      < infra/pg/migrations/001-stock-reservations.sql
--
--  Important : le script doit etre applique UNIQUEMENT quand aucune
--  reservation n'existe encore (premiere mise en place).
-- =====================================================================

BEGIN;

-- 1. Quantite reservee par les commandes en cours.
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS reserved INTEGER NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_reserved_non_negative'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_reserved_non_negative CHECK (reserved >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'products_reserved_le_stock'
  ) THEN
    ALTER TABLE products
      ADD CONSTRAINT products_reserved_le_stock CHECK (reserved <= stock);
  END IF;
END $$;

-- 2. Historique des reservations par commande.
CREATE TABLE IF NOT EXISTS stock_reservations (
  id          BIGSERIAL     PRIMARY KEY,
  order_id    TEXT          NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  TEXT          NOT NULL REFERENCES products(id),
  quantity    INTEGER       NOT NULL CHECK (quantity > 0),
  status      TEXT          NOT NULL DEFAULT 'active'
                            CHECK (status IN ('active','released','consumed')),
  expires_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_res_order      ON stock_reservations(order_id);
CREATE INDEX IF NOT EXISTS idx_stock_res_active_exp ON stock_reservations(expires_at)
  WHERE status = 'active';

-- 3. Droits pour le role applicatif (backend).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'depot') THEN
    GRANT ALL PRIVILEGES ON stock_reservations TO depot;
    GRANT USAGE, SELECT ON SEQUENCE stock_reservations_id_seq TO depot;
  END IF;
END $$;

COMMIT;
