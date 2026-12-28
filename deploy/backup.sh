#!/bin/sh
# Runs in the "backup" container. `sh /deploy/backup.sh once` makes one backup now.
KEEP_DAYS=14

backup() {
  # A backup only gets its real name when it is complete and can be read back.
  unfinished=/backups/unfinished
  file="/backups/bizai-$(date -u +%Y-%m-%d-%H%M%S).dump"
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

if [ "$1" = once ]; then
  backup
  exit
fi
while true; do
  if backup; then sleep 86400; else sleep 600; fi
done
