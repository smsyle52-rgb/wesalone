#!/usr/bin/env bash
# One-shot setup for a fresh Hetzner Ubuntu 24.04 server, meant to run from the
# server-creation "Cloud config" (cloud-init) as root. It runs bootstrap.sh with
# a TEST address <ip-with-dashes>.sslip.io, so the wesal.one DNS is untouched.
# Every secret is generated on the server by bootstrap.sh; none comes in here.
#   ADMIN_EMAIL  optional, becomes PLATFORM_ADMIN_EMAIL (root admin at startup)
# Mail stays off: sign-up and password emails need SMTP_SERVER, which the owner
# adds later in /opt/wesal/.env from the Hetzner web console, then re-runs
#   cd /opt/wesal && docker compose up -d
# Log: /var/log/wesal-setup.log
set -euo pipefail
exec > >(tee -a /var/log/wesal-setup.log) 2>&1
export HOME=${HOME:-/root}

REPO=smsyle52-rgb/wesalone
export BRANCH=${KIT_BRANCH:-claude/project-thread-jjmjhy}
ADMIN_EMAIL=${ADMIN_EMAIL:-}
DIR=/opt/wesal
ENV_FILE=$DIR/.env

IP=$(curl -fsS --max-time 5 http://169.254.169.254/hetzner/v1/metadata/public-ipv4 \
  || curl -fsS --max-time 10 https://api.ipify.org)
DOMAIN="${IP//./-}.sslip.io"
echo ">> Public IP $IP, test address https://$DOMAIN"

command -v git >/dev/null || { apt-get update && apt-get install -y git; }
mkdir -p "$DIR"
curl -fsSL "https://raw.githubusercontent.com/$REPO/$BRANCH/wesal-ops/hetzner/bootstrap.sh" -o "$DIR/bootstrap.sh"

# First run: installs Docker, adds swap, clones the kit, writes .env with fresh secrets.
[ -f "$ENV_FILE" ] || bash "$DIR/bootstrap.sh"

sed -i "s|^WESAL_DOMAIN=.*|WESAL_DOMAIN=$DOMAIN|; s|https://wesal.one|https://$DOMAIN|g" "$ENV_FILE"
if [ -n "$ADMIN_EMAIL" ] && [[ "$ADMIN_EMAIL" == *@*.* ]]; then
  sed -i "s|^PLATFORM_ADMIN_EMAIL=.*|PLATFORM_ADMIN_EMAIL=$ADMIN_EMAIL|" "$ENV_FILE"
else
  sed -i '/^PLATFORM_ADMIN_EMAIL=CHANGE_ME/d' "$ENV_FILE"
fi
sed -i '/^SMTP_SERVER=CHANGE_ME/d' "$ENV_FILE"

# The realtime image installs uWebSockets.js from GitHub; the lockfile points at
# git+ssh, which a server with no GitHub key can't use. Fetch it over https.
RT="$DIR/src/apps/realtime/docker/Dockerfile"
if ! grep -q insteadOf "$RT"; then
  sed -i 's|apt-get install -y ca-certificates|apt-get install -y ca-certificates git|' "$RT"
  sed -i 's|^RUN pnpm install --frozen-lockfile|RUN git config --global url."https://github.com/".insteadOf git@github.com: \&\& git config --global --add url."https://github.com/".insteadOf ssh://git@github.com/ \&\& pnpm install --frozen-lockfile|' "$RT"
fi

# Load the prebuilt images here with GET checks: GitHub's release-asset storage
# can refuse the HEAD requests bootstrap.sh uses to find the file parts.
TAG=$(grep '^WESAL_TAG=' "$ENV_FILE" | cut -d= -f2)
fetch_image() { # $1 release tag, $2 file name prefix, $3 image name
  docker image inspect "$3" >/dev/null 2>&1 && return 0
  local base="https://github.com/$REPO/releases/download/$1" sums file p
  sums=$(curl -fsSL "$base/$2.tar.gz.sha256"); file=$(awk '{print $2}' <<<"$sums")
  cd "$DIR"; : > "$file"
  if curl -fsL -r 0-0 -o /dev/null "$base/$file"; then
    curl -fL --retry 3 "$base/$file" -o "$file"
  else
    for p in 00 01 02 03 04 05; do
      curl -fsL -r 0-0 -o /dev/null "$base/$file.part-$p" || break
      curl -fL --retry 3 "$base/$file.part-$p" >> "$file"
    done
  fi
  echo "$sums" | sha256sum -c -
  gunzip -c "$file" | docker load
  rm -f -- "$DIR/$file"
}
fetch_image "img-$TAG" "builder-$TAG" "wesal/builder:$TAG"
fetch_image "imgw-$TAG" "worker-$TAG" "wesal/worker:$TAG"

# Second run: loads the prebuilt builder + worker images, builds realtime and
# the JavaScript executor, migrates the database and starts everything.
cd "$DIR" && bash "$DIR/bootstrap.sh"
echo ">> READY: https://$DOMAIN"
