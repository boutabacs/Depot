-- =====================================================================
--  03-grants.sql  (execute APRES 02-schema.sql)
--
--  Le schema est cree par le superviseur "postgres" ; le backend se
--  connecte en revanche sous le role "depot". On accorde donc les
--  privileges necessaires sur le schema public et ses objets.
-- =====================================================================

GRANT ALL PRIVILEGES ON SCHEMA public TO depot;
GRANT ALL PRIVILEGES ON ALL TABLES    IN SCHEMA public TO depot;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO depot;

-- Pour les objets crees ulterieurement par "postgres".
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES    TO depot;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO depot;
