# Wesal One: move from AWS to Hetzner (lift and shift)

Written Dec 17 2026 while AWS account 232131161672 was suspended. The goal is
an exact copy of the old server (same compose files, `.env`, images, volumes
and database), not a rebuild. `wesal-ops/hetzner/` is only the fallback for a
server with no data. Scripts here are untested on a live server: read their
output at every step.

Owner-only steps are marked **[owner]**. Nothing on AWS is deleted until the
owner confirms the new server works.

## 0. Before AWS comes back
1. **[owner]** Hetzner: update the expired card, create an Ubuntu 24.04 server
   in Germany with at least the old server's RAM (check the old EC2 type in
   step 2; 8 GB CPX32 is the minimum, 16 GB CPX42 if the old one had 16).
2. **[owner]** Give the operating Claude Code session root SSH access to it.
3. **[owner]** Lower the TTL of the `wesal.one` DNS records to 5 minutes.

## 1. The moment AWS is restored: safety copy first
1. On the old server (SSM or SSH), as root:
   `curl -fsSLO https://raw.githubusercontent.com/smsyle52-rgb/wesalone/claude/project-thread-u1yurq/wesal-ops/migrate/export-old.sh && bash export-old.sh`
2. Copy the export dir to the new server right away (`scp -r … root@NEW:/opt/`).
   From here on a copy of the data exists outside AWS.
3. Read `s3.txt`. If `S3_ENDPOINT` is empty or an amazonaws.com host, uploaded
   files live in an AWS S3 bucket: also run `aws s3 sync s3://<bucket> /opt/wesal-s3/`
   on the old server and copy that folder too (then point the new stack at
   local object storage, see step 3.4).
4. Note the EC2 instance type (`curl -s http://169.254.169.254/latest/meta-data/instance-type`).

## 2. Rehearsal on the new server (old one keeps serving)
1. `bash import-new.sh /opt/wesal-export-…`
2. Compare the old/new row counts it prints. They must match.
3. Test without DNS: `curl -sk --resolve wesal.one:443:127.0.0.1 https://wesal.one/`
   and `docker compose logs --tail 50 builder worker` in the main stack dir.

## 3. Cut-over (a few minutes of downtime)
1. On the old server: `FREEZE=1 bash export-old.sh` (stops the app, keeps Postgres).
2. Copy the new export to the new server.
3. On the new server: `docker compose down` in each stack dir, then
   `bash import-new.sh <new export>` (it restores with `--clean`, replacing
   the rehearsal data).
4. If files were on AWS S3: load `/opt/wesal-s3/` into local object storage
   and set `S3_ENDPOINT` / keys in `.env` accordingly before starting.
5. **[owner]** Point the `wesal.one` A record (and any other app host in the
   old Caddyfile) to the new server IP.
6. Watch Caddy get its certificate, sign in, send a WhatsApp, Messenger and
   Instagram test message, check the AI agent replies and the wa-bridge numbers.
   Meta webhooks keep working because the domain does not change.

## 4. After it works
1. Start daily `pg_dump` backups to storage that is NOT on the same server.
2. **[owner]** After a few days of normal running, stop and then terminate the
   AWS EC2 instance, its volumes, snapshots, S3 buckets and Elastic IP, then
   close the AWS account if wanted. Pay any open AWS bill first.
