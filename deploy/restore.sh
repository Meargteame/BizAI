#!/bin/sh
# Replaces ALL data with a backup. On the server:
#   docker compose stop app
#   docker compose exec backup sh /deploy/restore.sh bizai-2027-01-31-030000.dump
#   docker compose start app
set -e
file="/backups/$1"
if [ ! -f "$file" ]; then
  echo "Usage: restore.sh <one of these files>"
  ls -1 /backups
  exit 1
fi
sh /deploy/backup.sh once # so that a wrong choice can be undone
pg_restore --clean --if-exists --no-owner --single-transaction --dbname="$PGDATABASE" "$file"
echo "Restored $1"
