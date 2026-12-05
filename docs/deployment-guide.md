# Production Deployment and Operations

## Production host and domain

Use a maintained Linux server with Docker Engine and the Docker Compose plugin. Point the
domain's `A` record to the server's public IPv4 address and, only if configured correctly,
point its `AAAA` record to the public IPv6 address. Allow inbound TCP ports 80 and 443; UDP
443 is optional for HTTP/3. Restrict SSH to trusted administrator addresses. The application
does not support storing TLS private keys in the repository.

The production Compose stack uses Caddy to obtain and renew HTTPS certificates automatically.
The DNS records must resolve publicly and ports 80/443 must reach this host for certificate
issuance and renewal. Keep the host firewall and cloud firewall rules aligned.

## Validate and test before deployment

Run these commands from the repository root:

```powershell
npm test
npm run test:security
npm run build
npm audit --omit=dev
```

The backend exposes `/api/health` for liveness and `/api/health/ready` for MySQL readiness.
The smoke check tests both endpoints and the frontend login route without signing in or
changing data.

## Configure production secrets

Copy the checked-in template to a private, untracked file:

```powershell
Copy-Item deployment/docker/.env.production.example .env.production
```

Set `DOMAIN`, `CORS_ORIGIN`, and `NEXT_PUBLIC_API_URL` to the public hostname and HTTPS
origin. These must agree. Keep the template placeholders out of use.

Generate three independent database/access secrets. For the two MySQL passwords, use a
64-character hexadecimal value so it is safe to place in `DATABASE_URL` without URL
encoding. PowerShell example:

```powershell
$bytes = New-Object byte[] 32
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
[BitConverter]::ToString($bytes).Replace("-", "").ToLowerInvariant()
```

Generate separate values for `MYSQL_ROOT_PASSWORD` and `MYSQL_PASSWORD`. Copy the
`MYSQL_PASSWORD` value into the password component of `DATABASE_URL`; keep the database URL
username equal to `MYSQL_USER`. Generate a separate long random value for
`ACCESS_TOKEN_SECRET` (at least 32 characters). Never reuse development credentials, commit
`.env.production`, or put secret values in command arguments or logs. Restrict the file to the
deployment operator account using the host's ACLs.

The database URL must use the Compose service hostname `mysql`, not `localhost`. If a password
contains URL-reserved characters, percent-encode it in `DATABASE_URL`.

## Deploy the application

From the repository root, validate the Compose configuration and start the services:

```powershell
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml config --quiet
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml up -d --build
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml ps
```

MySQL is isolated on a private internal network and has no published host port. The API and
frontend are reachable only by the Caddy reverse proxy on the application network. Caddy is
the only service exposing public HTTP/HTTPS ports. The migration service must complete before
the API starts; the frontend and Caddy wait for healthy upstreams. Database and application
logs rotate automatically.

Open `https://<DOMAIN>/login` after the Caddy service has obtained its certificate. Check
health without exposing the internal API port:

```powershell
$env:API_URL = "https://attendance.example.com"
$env:WEB_URL = "https://attendance.example.com"
npm run test:smoke
Remove-Item Env:API_URL, Env:WEB_URL
```

No administrator is created during image build or normal deployment. For the initial
installation only, set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` in the operator
shell and seed once:

```powershell
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml run --rm `
  -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_PASSWORD migrate npm run db:seed --workspace backend
Remove-Item Env:BOOTSTRAP_ADMIN_EMAIL, Env:BOOTSTRAP_ADMIN_PASSWORD
```

The seed command updates the password if that administrator already exists; do not rerun it
unless an intentional password reset is planned. Store the initial password in an approved
password manager and change it through the supported account process.

## Automated backups

The production `backup` service runs an immediate compressed MySQL dump, then repeats it at
`BACKUP_INTERVAL_SECONDS` (default: daily). It writes `.sql.gz` files and SHA-256 sidecars to
`database/backups/`, retaining the configured number of days (default: 30). Passwords are
provided to the backup process via its environment, not command-line arguments. Check recent
backup activity and the service state:

```powershell
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml ps
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml logs --tail 100 backup
Get-ChildItem database/backups
```

The host directory is not an off-host backup. Replicate encrypted backup files to storage in a
separate account or failure domain and monitor that replication. Protect the backup location
because it contains employee and attendance data.

The existing one-shot `npm run db:backup` command is available for an additional manual
snapshot of the active Compose MySQL service. The production scheduled backup service does
not depend on an operator remembering to run it.

## Test database recovery

Run a restore check on a recent backup before relying on it:

```powershell
$backup = Get-ChildItem database/backups/attendance-*.sql.gz |
  Sort-Object LastWriteTime -Descending |
  Select-Object -First 1
if (-not $backup) { throw "No database backup was found." }
npm run db:restore-check -- $backup.FullName
```

The command verifies the checksum, restores the compressed dump into a disposable
`mysql:8.4` container with networking disabled, runs `mysqlcheck`, verifies the restored
schema has tables, and removes only that uniquely named temporary container. It does not
connect to or modify the production database. The MySQL image must be available locally or
pullable from the configured container registry.

Run this recovery check on a regular schedule and record the backup age, checksum result,
restore duration, and table-check result in the operations log. A successful restore test is
not a substitute for off-site backup replication.

## Monitoring and security operations

Docker health checks cover MySQL readiness, API/database readiness, and the frontend login
route. Configure an external uptime monitor to check the public `/api/health/ready` and
`/login` routes and alert on failures; container health status alone does not send alerts.
Review service state, backup logs, and errors regularly:

```powershell
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml ps
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml logs --since 1h backend frontend caddy backup
```

Keep the host OS, Docker Engine, and pinned application dependencies patched. Restrict
administrator access, rotate secrets after suspected exposure, use unique least-privilege
application roles, preserve TLS certificate data volumes, and never publish MySQL or the
internal app ports. Security headers, exact-origin CORS, HTTPS-only production configuration,
request-size limits, rate-limited sign-in, and generic client-facing server errors are enabled
in the application.

## Updates and incident recovery

1. Verify the latest backup checksum and off-host copy; run a restore check before a planned
   upgrade.
2. Deploy with `up -d --build`; confirm the migration job succeeds before reopening traffic.
3. Run the public smoke check and confirm service health and recent backup activity.
4. If recovery is required, stop public traffic and the backup writer, preserve the original
   database volume, and take a separate copy before any restore. Restore only into a new,
   empty MySQL instance, verify readiness and application behavior, and switch traffic after
   operator review.
5. Keep the previous application image available for rollback. A database migration may not
   be reversible by restoring the old image alone.

Useful commands:

```powershell
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml logs --tail 100 backend frontend
docker compose --env-file .env.production -f deployment/docker/docker-compose.prod.yml down
```

`down` preserves named volumes. Never use `down -v` on production data.
