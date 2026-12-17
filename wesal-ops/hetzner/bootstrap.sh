#!/usr/bin/env bash
# Run as root on a fresh Ubuntu 24.04 server (8 GB RAM or more):
#   curl -fsSL https://raw.githubusercontent.com/smsyle52-rgb/wesalone/claude/project-thread-u1yurq/wesal-ops/hetzner/bootstrap.sh -o bootstrap.sh
#   bash bootstrap.sh            # first run writes /opt/wesal/.env and stops
#   nano /opt/wesal/.env         # fill PLATFORM_ADMIN_EMAIL and SMTP_SERVER
#   bash bootstrap.sh            # second run loads images and starts everything
# Optional, before the second run: put a database dump at /opt/wesal/restore.dump
# (pg_dump -Fc) and it is restored before the app starts.
set -euo pipefail
REPO=smsyle52-rgb/wesalone
BRANCH=${BRANCH:-claude/project-thread-u1yurq}
DIR=/opt/wesal
mkdir -p "$DIR"
cd "$DIR"

command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
command -v git >/dev/null || apt-get install -y git

if ! swapon --show | grep -q /swapfile; then
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

[ -d src ] || git clone --depth 1 -b "$BRANCH" "https://github.com/$REPO.git" src
cp src/wesal-ops/hetzner/docker-compose.yml src/wesal-ops/hetzner/Caddyfile .

if [ ! -f .env ]; then
  cp src/wesal-ops/hetzner/env.template .env
  while grep -q CHANGE_ME_HEX .env; do
    sed -i "0,/CHANGE_ME_HEX/s//$(openssl rand -hex 32)/" .env
  done
  sed -i "s|CHANGE_ME_B64|$(openssl rand -base64 32 | tr -d '\n')|" .env
  PW=$(grep '^POSTGRES_PASSWORD=' .env | cut -d= -f2)
  sed -i "s|PGPASSWORD_PLACEHOLDER|$PW|" .env
  chmod 600 .env
  echo ">> $DIR/.env written. Fill PLATFORM_ADMIN_EMAIL and SMTP_SERVER, then run this script again."
  exit 0
fi
if grep -q CHANGE_ME .env; then
  echo ">> .env still has values to fill:"; grep CHANGE_ME .env; exit 1
fi

TAG=$(grep '^WESAL_TAG=' .env | cut -d= -f2)
load_image() { # $1 release tag, $2 file name prefix
  local base="https://github.com/$REPO/releases/download/$1"
  local sums file
  sums=$(curl -fsSL "$base/$2.tar.gz.sha256")
  file=$(awk '{print $2}' <<<"$sums")
  : > "$file"
  if curl -fsIL "$base/$file" >/dev/null 2>&1; then
    curl -fL "$base/$file" -o "$file"
  else
    for p in 00 01 02 03 04; do
      curl -fsIL "$base/$file.part-$p" >/dev/null 2>&1 || break
      curl -fL "$base/$file.part-$p" >> "$file"
    done
  fi
  echo "$sums" | sha256sum -c -
  gunzip -c "$file" | docker load
  rm -f -- "./$file"
}
docker image inspect "wesal/builder:$TAG" >/dev/null 2>&1 || load_image "img-$TAG" "builder-$TAG"
docker image inspect "wesal/worker:$TAG" >/dev/null 2>&1 || load_image "imgw-$TAG" "worker-$TAG"

docker compose build realtime javascript-executor
docker compose up -d postgres redis storage storage-init

if [ -f restore.dump ] && [ ! -f restore.done ]; then
  echo ">> Restoring restore.dump into the database"
  until docker compose exec -T postgres pg_isready -U wesal -d wesal >/dev/null 2>&1; do sleep 2; done
  docker compose exec -T postgres pg_restore -U wesal -d wesal --no-owner --no-privileges < restore.dump || true
  touch restore.done
fi

docker compose up -d
docker compose ps
echo ">> Done. Point the domain's DNS A record at this server's public IP; Caddy fetches the HTTPS certificate by itself."
