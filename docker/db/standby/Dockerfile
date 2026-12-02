# =============================================================================
#  db-standby - image PostgreSQL "hot standby" (Tier 4, version DOCKER)
#
#  Repose sur l'image officielle postgres:15 (memes binaires) mais remplace
#  l'entrypoint par un script qui, au premier demarrage, realise un
#  pg_basebackup depuis le primaire puis demarre en replication streaming.
# =============================================================================
FROM postgres:15

COPY entrypoint.sh /usr/local/bin/standby-entrypoint.sh
RUN chmod +x /usr/local/bin/standby-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/standby-entrypoint.sh"]
