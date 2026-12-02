-- =====================================================================
--  01-roles.sql  (execute en PREMIER par l'entrypoint postgres)
--
--  Cree les roles applicatifs et le slot de replication physique.
--  Idempotent : peut etre rejoue sans erreur.
--    * depot      : role de connexion utilise par le backend (DATABASE_URL).
--    * replicator : role de connexion dedie a la replication streaming.
--    * depot_standby : slot physique consomme par le conteneur db-standby.
-- =====================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'depot') THEN
    CREATE ROLE depot LOGIN PASSWORD 'depot';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'replicator') THEN
    CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'repl_pass';
  END IF;
END $$;

GRANT ALL PRIVILEGES ON DATABASE depot TO depot;

-- Slot de replication physique consomme par db-standby (pg_basebackup -S).
SELECT pg_create_physical_replication_slot('depot_standby')
WHERE NOT EXISTS (
  SELECT 1 FROM pg_replication_slots WHERE slot_name = 'depot_standby'
);
