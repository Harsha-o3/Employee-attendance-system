#!/bin/sh
set -eu

marker=/backups/.last-successful-backup
if [ ! -s "$marker" ]; then
  exit 1
fi

last_success=$(cat "$marker")
case "$last_success" in
  ''|*[!0-9]*) exit 1 ;;
esac

now=$(date -u +%s)
max_age=$((BACKUP_INTERVAL_SECONDS * 2))
age=$((now - last_success))
[ "$age" -lt "$max_age" ]
