#!/usr/bin/env bash
# Rebuild the old Wesal One server on a fresh Ubuntu server from export-old.sh
# output, as root:
#   bash import-new.sh /opt/wesal-export-YYYYMMDD-HHMM
# Puts the compose dirs back at their original paths, loads the same images,
# restores every volume and the database, then starts the stacks. Nothing here
# touches DNS: until DNS points here, Caddy cannot get its certificate.
set -euo pipefail
IN=${1:?usage: import-new.sh /path/to/wesal-export-dir}
cd "$IN"
sha256sum -c SHA256SUMS

command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo ">> Loading images"
gunzip -c images.tar.gz | docker load

echo ">> Restoring compose directories to their original paths"
for f in compose-*.tgz; do [ -e "$f" ] && tar -xzf "$f" -C /; done

echo ">> Restoring volumes"
for f in vol-*.tgz; do
  [ -e "$f" ] || continue
  v=${f#vol-}; v=${v%.tgz}
  docker volume create "$v" >/dev/null
  docker run --rm -v "$v":/v -v "$IN":/in:ro alpine sh -c "tar -xzf /in/$f -C /v"
done

# Main stack = the compose dir whose project owns the Postgres container.
PGROW=$(awk -F'\t' '$2 ~ /postgres|timescale|pgvector/ {print; exit}' containers.tsv)
PGSERVICE=$(echo "$PGROW" | cut -f4)
MAINDIR=$(echo "$PGROW" | cut -f5)
echo ">> Main stack: $MAINDIR (database service: $PGSERVICE)"
cd "$MAINDIR"
docker compose up -d "$PGSERVICE"
PG=$(docker compose ps -q "$PGSERVICE")
PGUSER=$(docker exec "$PG" sh -c 'echo ${POSTGRES_USER:-postgres}')
PGDB=$(docker exec "$PG" sh -c 'echo ${POSTGRES_DB:-$POSTGRES_USER}')
until docker exec "$PG" pg_isready -U "$PGUSER" -d "$PGDB" >/dev/null 2>&1; do sleep 2; done

echo ">> Restoring database into $PGDB"
docker cp "$IN/db.dump" "$PG":/tmp/db.dump
TS=0; grep -q '^timescaledb ' "$IN/extensions.txt" && TS=1
q() { docker exec "$PG" psql -U "$PGUSER" -d "$PGDB" -v ON_ERROR_STOP=0 -Atc "$1"; }
if [ "$TS" = 1 ]; then q 'create extension if not exists timescaledb'; q 'select timescaledb_pre_restore()'; fi
docker exec "$PG" pg_restore -U "$PGUSER" -d "$PGDB" --no-owner --clean --if-exists -j 4 /tmp/db.dump || echo "!! pg_restore reported errors, read them above"
if [ "$TS" = 1 ]; then q 'select timescaledb_post_restore()'; fi
docker exec "$PG" rm -f /tmp/db.dump

echo ">> Row counts (old vs new)"
for t in User Workspace Inbox AIAgent Contact Conversation Flow; do
  echo "$t new=$(q "select count(*) from \"$t\"" 2>/dev/null || echo n/a) old=$(awk -v t="$t" '$1==t {print $2}' "$IN/counts.txt")"
done

echo ">> Starting stacks"
docker compose up -d
while read -r d; do
  [ "$d" = "$MAINDIR" ] && continue
  [ -d "$d" ] && (cd "$d" && docker compose up -d)
done < "$IN/compose-dirs.txt"
docker ps --format 'table {{.Names}}\t{{.Status}}'
echo ">> Done. Test before DNS: curl -sk --resolve wesal.one:443:127.0.0.1 https://wesal.one/ -o /dev/null -w '%{http_code}\n'"
echo "   (Caddy needs DNS pointed here before it can serve a real certificate.)"
