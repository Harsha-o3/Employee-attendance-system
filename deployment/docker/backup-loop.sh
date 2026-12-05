#!/bin/sh
set -eu
umask 077

: "${MYSQL_HOST:?MYSQL_HOST is required}"
: "${MYSQL_DATABASE:?MYSQL_DATABASE is required}"
: "${MYSQL_USER:?MYSQL_USER is required}"
: "${MYSQL_PWD:?MYSQL_PWD is required}"
: "${BACKUP_INTERVAL_SECONDS:=86400}"
: "${BACKUP_RETENTION_DAYS:=30}"

case "$BACKUP_INTERVAL_SECONDS" in
  ''|*[!0-9]*) echo "BACKUP_INTERVAL_SECONDS must be an integer." >&2; exit 1 ;;
esac
case "$BACKUP_RETENTION_DAYS" in
  ''|*[!0-9]*) echo "BACKUP_RETENTION_DAYS must be an integer." >&2; exit 1 ;;
esac
if [ "$BACKUP_INTERVAL_SECONDS" -lt 60 ] || [ "$BACKUP_RETENTION_DAYS" -lt 1 ]; then
  echo "Backup interval must be at least 60 seconds and retention at least 1 day." >&2
  exit 1
fi

while :; do
  timestamp=$(date -u +%Y%m%dT%H%M%SZ)
  file_name="attendance-${timestamp}.sql.gz"
  sql_path="/backups/.${file_name}.sql.tmp"
  gzip_path="/backups/.${file_name}.gz.tmp"
  checksum_path="/backups/.${file_name}.sha256.tmp"
  final_path="/backups/${file_name}"

  if mysqldump \
    --host="$MYSQL_HOST" \
    --user="$MYSQL_USER" \
    --single-transaction \
    --routines \
    --triggers \
    --events \
    --no-tablespaces \
    "$MYSQL_DATABASE" > "$sql_path" &&
    gzip -c "$sql_path" > "$gzip_path" &&
    gzip -t "$gzip_path"; then
    rm -f "$sql_path"
    digest=$(sha256sum "$gzip_path" | cut -d ' ' -f 1)
    printf '%s  %s\n' "$digest" "$file_name" > "$checksum_path"
    mv "$gzip_path" "$final_path"
    mv "$checksum_path" "${final_path}.sha256"
    date -u +%s > /backups/.last-successful-backup
    find /backups -maxdepth 1 -type f -name 'attendance-*.sql.gz' -mtime "+${BACKUP_RETENTION_DAYS}" -delete
    find /backups -maxdepth 1 -type f -name 'attendance-*.sql.gz.sha256' -mtime "+${BACKUP_RETENTION_DAYS}" -delete
    echo "Backup completed: ${file_name}"
  else
    rm -f "$sql_path" "$gzip_path" "$checksum_path"
    echo "Backup failed; will retry after the configured interval." >&2
  fi

  sleep "$BACKUP_INTERVAL_SECONDS"
done
