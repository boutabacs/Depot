-- =====================================================================
--  DEPOT Store - PostgreSQL schema
--  Migrated from the original MongoDB/Mongoose models.
--  Idempotent: safe to run multiple times.
--
--  API compatibility notes:
--    * "id" is exposed as "_id" (TEXT) so existing frontends keep working.
--    * products."desc" is a reserved word -> always quoted.
--    * amounts are NUMERIC(12,2); the app parses them back to JS numbers.
-- =====================================================================

CREATE TABLE IF NOT EXISTS users (
  id           TEXT         PRIMARY KEY,
  username     TEXT         NOT NULL UNIQUE,
  email        TEXT         NOT NULL UNIQUE,
  password     TEXT         NOT NULL,
  first_name   TEXT,
  last_name    TEXT,
  website      TEXT,
  description  TEXT,
  img          TEXT,
  is_admin     BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id           TEXT          PRIMARY KEY,
  title        TEXT          NOT NULL UNIQUE,
  "desc"       TEXT          NOT NULL,
  img          TEXT          NOT NULL,
  categories   TEXT[]        NOT NULL DEFAULT '{}',
  size         TEXT[]        NOT NULL DEFAULT '{}',
  color        TEXT[]        NOT NULL DEFAULT '{}',
  price        NUMERIC(12,2) NOT NULL CHECK (price >= 0),
  in_stock     BOOLEAN       NOT NULL DEFAULT TRUE,
  stock        INTEGER       NOT NULL DEFAULT 0 CHECK (stock >= 0),
  reserved     INTEGER       NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
  -- Le stock physique ne peut jamais etre inferieur aux unites reservees.
  CONSTRAINT products_reserved_le_stock CHECK (reserved <= stock)
);

CREATE TABLE IF NOT EXISTS orders (
  id               TEXT          PRIMARY KEY,
  user_id          TEXT          NOT NULL REFERENCES users(id),
  amount           NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  address          JSONB         NOT NULL,
  status           TEXT          NOT NULL DEFAULT 'pending',
  payment_method   TEXT          NOT NULL DEFAULT 'cash'
                                 CHECK (payment_method IN ('cash','stripe')),
  payment_id       TEXT,
  paid_at          TIMESTAMPTZ,
  idempotency_key  TEXT          UNIQUE,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS order_items (
  id          BIGSERIAL     PRIMARY KEY,
  order_id    TEXT          NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  TEXT          NOT NULL REFERENCES products(id),
  quantity    INTEGER       NOT NULL CHECK (quantity > 0),
  unit_price  NUMERIC(12,2) NOT NULL DEFAULT 0,
  title       TEXT          NOT NULL DEFAULT ''
);

-- Reservations de stock liees aux commandes.
--   active   : unites retirees de "available" (stock - reserved)
--   released : reservation annulee / expiree, unites redevenues disponibles
--   consumed : unites physiquement retirees du stock (livraison effectuee)
-- expires_at est NULL pour les commandes COD et les commandes deja payees :
-- seules les commandes en ligne en attente de paiement expirent.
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

CREATE TABLE IF NOT EXISTS contacts (
  id            TEXT         PRIMARY KEY,
  name          TEXT         NOT NULL,
  email         TEXT         NOT NULL,
  subject       TEXT         NOT NULL,
  message       TEXT         NOT NULL,
  replied       BOOLEAN      NOT NULL DEFAULT FALSE,
  reply_message TEXT,
  replied_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id       ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at    ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_products_categories  ON products USING GIN(categories);
CREATE INDEX IF NOT EXISTS idx_stock_res_order      ON stock_reservations(order_id);
CREATE INDEX IF NOT EXISTS idx_stock_res_active_exp ON stock_reservations(expires_at)
  WHERE status = 'active';
