#!/usr/bin/env bash
# Export EVERYTHING Wesal One needs from the old (AWS) server, as root:
#   bash export-old.sh              # live copy, platform keeps running
#   FREEZE=1 bash export-old.sh     # final copy: stops app containers first
# Output: /root/wesal-export-<time>/ with
#   containers.tsv  compose-*.tgz (compose dirs incl. .env)  images.tar.gz
#   db.dump (pg_dump -Fc)  globals.sql  pg-image.txt  pg-version.txt
#   extensions.txt  counts.txt  vol-<name>.tgz (every volume but Postgres data)
#   s3.txt (object storage endpoint/bucket, no keys)  SHA256SUMS
# Read-only on the old server except FREEZE=1, which only stops containers.
set -euo pipefail
OUT=${OUT:-/root/wesal-export-$(date -u +%Y%m%d-%H%M)}
mkdir -p "$OUT"
cd "$OUT"

docker ps -a --format '{{.Names}}	{{.Image}}	{{.Label "com.docker.compose.project"}}	{{.Label "com.docker.compose.service"}}	{{.Label "com.docker.compose.project.working_dir"}}	{{.Status}}' > containers.tsv
cat containers.tsv

PG=$(docker ps --format '{{.Names}} {{.Image}}' | awk '/postgres|timescale|pgvector/ {print $1; exit}')
[ -n "$PG" ] || { echo "No running Postgres container found"; exit 1; }
PGUSER=$(docker exec "$PG" sh -c 'echo ${POSTGRES_USER:-postgres}')
PGDB=$(docker exec "$PG" sh -c 'echo ${POSTGRES_DB:-$POSTGRES_USER}')
docker inspect "$PG" --format '{{.Config.Image}}' > pg-image.txt
echo "Postgres: $PG user=$PGUSER db=$PGDB image=$(cat pg-image.txt)"

if [ "${FREEZE:-0}" = "1" ]; then
  echo ">> FREEZE: stopping every running container except Postgres"
  docker ps --format '{{.Names}}' | grep -vx "$PG" | xargs -r docker stop
fi

q() { docker exec "$PG" psql -U "$PGUSER" -d "$PGDB" -Atc "$1"; }
q 'select version()' > pg-version.txt
q "select extname||' '||extversion from pg_extension order by 1" > extensions.txt
{
  for t in User Workspace Inbox AIAgent Contact Conversation Flow; do
    echo "$t $(q "select count(*) from \"$t\"" 2>/dev/null || echo n/a)"
  done
} > counts.txt
cat counts.txt

echo ">> Dumping database"
docker exec "$PG" pg_dump -U "$PGUSER" -d "$PGDB" -Fc -Z 6 > db.dump
docker exec "$PG" pg_dumpall -U "$PGUSER" --globals-only > globals.sql
ls -lh db.dump

echo ">> Compose directories (with their .env files)"
cut -f5 containers.tsv | sort -u | grep -v '^$' > compose-dirs.txt || true
while read -r d; do
  [ -d "$d" ] || continue
  tar -czf "compose-$(echo "$d" | tr '/' '_').tgz" -C / "${d#/}"
done < compose-dirs.txt

echo ">> Object storage settings (no keys)"
grep -h -E '^(S3_ENDPOINT|S3_BUCKET|S3_REGION|NEXT_PUBLIC_STORAGE_URL)=' $(sed 's|$|/.env|' compose-dirs.txt) 2>/dev/null | sort -u > s3.txt || true
cat s3.txt

echo ">> Volumes (except Postgres data)"
PGVOLS=$(docker inspect "$PG" --format '{{range .Mounts}}{{.Name}} {{end}}')
for v in $(docker volume ls -q); do
  case " $PGVOLS " in *" $v "*) continue ;; esac
  docker run --rm -v "$v":/v:ro -v "$OUT":/out alpine tar -czf "/out/vol-$v.tgz" -C /v .
done

echo ">> Images in use"
docker save $(cut -f2 containers.tsv | sort -u) | gzip -1 > images.tar.gz

find . -maxdepth 1 -type f ! -name SHA256SUMS -printf '%f\n' | sort | xargs sha256sum > /tmp/wesal-sums && mv /tmp/wesal-sums SHA256SUMS
du -sh "$OUT"
echo ">> Export ready: $OUT"
echo "   Copy it to the new server, e.g.: scp -r $OUT root@NEW_SERVER_IP:/opt/"
