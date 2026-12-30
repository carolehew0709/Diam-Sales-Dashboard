# Deployment configuration

The application supports Vercel and self-hosted Node.js deployments. Provisioning a database and deploying application code are separate steps; a local build does not update either live deployment.

## Browser startup and transport

The production Nginx 1.24 site uses `listen 443 ssl http2;` on its HTTPS virtual host. Keep HTTP/1.1 available for older clients and leave the upstream Node protocol, import limits, timeout and compression settings intact. This host setting is separate from the Git deployment. Back up the active site before changes, run `sudo nginx -t`, then `sudo systemctl reload nginx`. Verify both protocols with an HTTP/2-capable client against the home page, a static asset and the signed-out session endpoint (200, 200, 401). To revert this listener change on 1.24, remove just the `http2` parameter, test the configuration and reload.

The root head guard runs before the app mounts. A failed local Next.js chunk or a 25-second startup stall triggers one document reload per recovery attempt. The tab stores only a retry flag. A repeated failure, offline browser or blocked session storage shows an English or Chinese reload control independent of the app bundle. The guard stops automatic navigation at mount, before session reads. It never replays a login, upload or business mutation. A browser that cannot receive the initial HTML or run the inline guard needs a manual retry.

For incident review, filter the dashboard service journal for `diam.client`. The same-origin, bodyless `POST /api/client-events` records the event class, phase and optional static chunk basename. The client omits credentials, referrer, exception text, stack traces and page URLs. Reports are best effort, deduplicated by event class per document and capped at 120 log entries per process per minute. A `recovered` signal indicates the app mounted after retry. Confirm sign-in separately. Compare with proxy logs around the reported time. A 200 status alone cannot prove the browser received the complete script.

For regression testing, interrupt one hashed script in an isolated browser during first navigation. Confirm one reload, then one session check. Interrupt it twice and check that the manual control survives the framework error view. Test an already mounted form separately to confirm no automatic navigation or change to its input. Keep the original invite fragment until the freight form consumes it.

## Required authentication environment

- DIAM_ADMIN_EMAIL: initial administrator address.
- DIAM_ADMIN_PASSWORD: strong initial administrator password; stored as a salted hash when the store is initialized. Changing this variable does not replace an existing persisted user's password.
- DIAM_SESSION_SECRET: at least 32 characters of cryptographically random secret data; rotate to revoke all signed sessions.

Local-only `npm run setup:local` generates unique values. Never commit `.env.local`, `.local/`, or copy local credentials into documentation. Set production secrets separately in the hosting provider.

## Database interface

Set DATABASE_URL to a PostgreSQL connection string with the provider's required TLS settings. The adapter creates `diam_dashboard_state(id integer primary key, payload jsonb not null)` and uses a transaction/advisory lock for atomic updates. The database user needs access to this table (and CREATE on first initialization). Credentials must remain server-side. Use the provider's CA/certificate configuration; do not disable certificate verification.

AWS RDS PostgreSQL and Alibaba Cloud PostgreSQL can use this adapter without frontend changes. Add provider-specific networking and certificate configuration when the database is selected. Backups, retention, least-privilege credentials and normalized tables should be configured as part of that deployment.

### Split an initialized PostgreSQL dashboard into modules

Deploy the compatible application first. For a default single-owner public schema, run `psql -X -v ON_ERROR_STOP=1 -f scripts/dashboard-modules.sql` once using the existing secure connection settings. The migration and the application both acquire advisory transaction lock 7312601. It compares the complete reassembled JSONB with the original inside the transaction before swapping names. A timeout or mismatch aborts the cutover. Keep an independent database backup according to the deployment retention policy.

- `diam_dashboard_modules` stores one independently readable JSONB row per top-level field, grouped by module. Unknown fields stay intact. Import batches remain authoritative. Their generated aging history contains only published aging batches, in source order.
- `diam_dashboard_heads` holds the lock and cache version row. All updates go through `diam_dashboard_apply`, including the audit and write receipts, so unchanged field values keep their physical rows. Direct module edits would bypass cache invalidation. Existing team, entity, workflow and permission checks still apply.
- `diam_dashboard_state` becomes a compatibility view for full reads and legacy UPDATE statements. Full reads still assemble all fields. Use the adapter for writes. The view has no unique index for INSERT ON CONFLICT. Existing supplier and quotation tables are independent.
- Verify each role's reports, then compare `pg_database_size(current_database())`, `pg_total_relation_size('diam_dashboard_modules')` and `pg_total_relation_size('diam_dashboard_backup_v1')`. The retained original table consumes disk space. Use the RDS FreeStorageSpace metric for actual volume headroom.
- To revert, drain traffic and run `psql -X -v ON_ERROR_STOP=1 -f scripts/dashboard-modules-rollback.sql`. This reconstructs and verifies the latest state including intervening updates, retains the original backup and archives the module tables. Inspect and preserve the archives before any later re-migration. The application detects the schema without a feature flag.

Without DATABASE_URL, local Node persists to DIAM_DATA_PATH (default `.local/dashboard-store.json`). Vercel intentionally rejects persistent mutations and serves only the authenticated configured baseline. No successful publication is reported without durable storage.

## AWS EC2 and private RDS

Run the complete Next.js application on EC2 in the same VPC as RDS. Keep RDS Public access disabled and allow PostgreSQL TCP 5432 from the application security group. EC2 requires its own inbound HTTPS and restricted administration rules. This architecture does not require Vercel static egress IPs.

Download the AWS RDS CA bundle over HTTPS to a persistent path outside the release archive, such as `/home/ubuntu/diam-dashboard/certs/global-bundle.pem`. Verify the endpoint, database and administrator credentials with `psql` using `sslmode=verify-full` and `sslrootcert` before configuring the application.

Create a separate `diam_app` login with CONNECT on `diam_dashboard` and USAGE/CREATE on its public schema. Set its password interactively with psql `\password diam_app`; do not put plaintext passwords in shell commands or SQL history. The application creates and owns its state table on first initialization.

The existing node-postgres connection-string parser supports certificate verification without changing the storage adapter. Configure server-only DATABASE_URL with URL-encoded username/password and query parameters `sslmode=verify-full&sslrootcert=/home/ubuntu/diam-dashboard/certs/global-bundle.pem`. Do not use `sslmode=no-verify`, disable verification, or mix URL SSL parameters with a separate Pool SSL object. The certificate file must exist before starting the application. Keep `.env.local` readable only by the service owner and configure administrator/India bootstrap credentials before the first persistent write.

Use an HTTPS reverse proxy in front of the Next.js server, bind Node to loopback, and run the service under a non-root account with automatic restart. Login uses secure cookies in production and must be tested over HTTPS. Verify database persistence and India-only API/export/import permissions before switching users to the AWS deployment. Initial network/psql success is not application or RBAC verification.

For the 2026-10-15 deployment preparation, upgrade Next.js to at least 15.5.27, sharp to at least 0.35.5 and source-map-js to at least 1.2.2, retain the lockfile, and run audit/tests/build before transferring the release archive. Existing server credentials and downloaded certificates must be preserved when extracting a new archive.

### Engineering workbook uploads

Allow a 40 MiB workbook on `/api/import/analyze` for Engineering. The upload screen sends raw bytes. For Nginx, set `client_max_body_size 40968k` on this exact route to also accommodate the 8 KiB multipart allowance. The application enforces the workbook limit separately from the 64 MiB expanded ZIP limit. Keep other upload limits unchanged. Configure a 300-second proxy timeout for both `/api/import/analyze` and `/api/import/publish` so parsing, photo preparation and PostgreSQL persistence can complete.

The proxy is configured separately from the application release. Verify the effective limits on the deployed route and the active application revision independently. Engineering uploads require durable storage and an authorized Team selection. Analysis creates a review batch and publication requires an explicit publish action.

## Release verification

### Browser sign-in smoke test

Check both a new session and a signed-in reload. Include an isolated browser profile without AbortSignal.any and another without either static AbortSignal helper. The home page must still request GET /api/auth/session. A 401 should lead directly to the sign-in form. A dropped connection, incomplete response or gateway error allows one further session read within the original timeout budget. Persistent failures must show the retry screen without exposing dashboard data. Verify a single login POST and a successful report read after navigation. Test simulated failures only in an isolated environment.

If a browser loads the layout but sends no session request, check client compatibility and request blocking before diagnosing account access. The same public IP can represent multiple devices.

### Automatic AWS releases

`.github/workflows/ci.yml` validates main pushes and pull requests with Node 22, a lockfile install, npm audit, tests and a production build. Only successful **main push** runs for that exact workflow/commit authorize deployment. A newer failed or incomplete rerun blocks that commit. The workflow uses read-only repository permissions, no production secrets, and pinned first-party actions.

EC2 runs `scripts/aws-auto-deploy.mjs` via a two-minute systemd timer installed by `bash scripts/install-aws-auto-deploy.sh` as ubuntu. The current repository is public; the controller reads GitHub over outbound HTTPS without a token or inbound webhook/SSH rules. Making the repository private requires a new authenticated read mechanism; deployment fails closed until that is configured. GitHub Actions usage is subject to the repository/account allowance; no Vercel networking add-on is required.

The controller builds the exact main commit under `/home/ubuntu/diam-deploy/releases/<sha>` while the old website remains live. `.env.local` and certificates are symlinked from `/home/ubuntu/diam-dashboard`, never taken from Git. The candidate runs on loopback port 3001 and must pass read-only PostgreSQL, login and India visibility checks. The branch head and CI are checked again before the current symlink switches and `diam-dashboard` restarts. A failed check after switching restores the previous symlink and restarts the previous release. The switch has a short restart window and is not a zero-downtime/load-balanced rollout. Database schema/data migrations are not performed or reversed by this mechanism.

The controller keeps current/previous compiled releases and the original manual deployment. Its own installed copy stays outside releases; deployment-controller or unit changes require rerunning the reviewed installer. Application credentials used by smoke checks must remain valid: if a persisted user password changes through administration, update its server environment health credentials too. Otherwise new releases are intentionally blocked. Smoke checks never create imports, publish, or modify business data.

Inspect: `sudo systemctl list-timers diam-auto-deploy.timer` and `sudo journalctl -u diam-auto-deploy -n 80 --no-pager`. Last deployed commit: `cat /home/ubuntu/diam-deploy/deployed-sha`. Stop deployments: `sudo systemctl stop diam-auto-deploy.timer`. A failed candidate is not rebuilt repeatedly: inspect the error, fix it, then remove `/home/ubuntu/diam-deploy/failed-sha` and run `sudo systemctl start diam-auto-deploy`. A new main commit is checked normally. Rollback does not roll back database content. Do not print `.env.local` or candidate logs publicly.

1. `npm ci`
2. `npm run extract:source` when workbook baseline changes.
3. `npm test` and `npm run typecheck`.
4. `npm run build`.
5. Configure separate production secrets/database, deploy, and check login plus unauthorized API rejection.
6. In the deployment test environment, verify analyze → review → publish, reload/new session persistence, role restrictions and export reconciliation before using live submissions.

The local API smoke script (`node scripts/api-smoke.mjs`) only targets localhost and uses local environment credentials without printing them.

## India account bootstrap

Optional Production variables `DIAM_INDIA_EMAIL` and `DIAM_INDIA_PASSWORD` (at least 12 characters, same configuration style as admin) create an India-only editor in an uninitialized store or read-only seed deployment. `DIAM_INDIA_PASSWORD_HASH` remains supported as an alternative when DIAM_INDIA_PASSWORD is absent. The hash must be salted scrypt in the existing 32-hex-salt:128-hex-hash format. Role, APAC boundary, no cross-region view, and DDI-only view/edit permissions are fixed in code. Never commit account credentials or hashes. Production values must be configured in the correct Vercel team and redeployed; Git push alone cannot set secrets. Existing database/file users are authoritative and must be managed through user administration. With no DATABASE_URL the account can log in, view and export, but uploads cannot be saved; do not bypass the durable-storage guard. Editors never publish or manage users.
