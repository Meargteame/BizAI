#!/bin/sh
# Runs in the "backup" container. `sh /deploy/backup.sh once` makes one backup now.
KEEP_DAYS=14
kind=${1:-daily}

new_name() { echo "/backups/bizai-$(date -u +%Y-%m-%d-%H%M%S).dump"; }

backup() {
  # Never the name of another backup: restore.sh makes one just before it reads one.
  file=$(new_name)
  while [ -e "$file" ]; do sleep 1; file=$(new_name); done
  # A backup only gets its real name when it is complete and can be read back.
  unfinished="/backups/unfinished-$kind"
  if pg_dump --format=custom --file="$unfinished" && pg_restore --list "$unfinished" > /dev/null && mv "$unfinished" "$file"; then
    echo "Backup made: $file ($(du -h "$file" | cut -f1))"
    find /backups -name 'bizai-*.dump' -mtime +"$KEEP_DAYS" -delete
    # Optional: a service such as healthchecks.io emails you when these calls stop.
    [ -z "$BACKUP_PING_URL" ] || wget -q -T 10 -O /dev/null "$BACKUP_PING_URL" || echo "The backup monitor could not be reached"
    return 0
  fi
  echo "BACKUP FAILED" >&2
  return 1
}

if [ "$kind" = once ]; then
  backup
  exit
fi
while true; do
  if backup; then sleep 86400; else sleep 600; fi
done
