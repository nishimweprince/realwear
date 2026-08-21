# Codex server deployment handoff: FIELDLINE

Copy the prompt below into Codex on the production server. Replace the bracketed values you already know; if they are unknown, leave them for server Codex to discover or ask about.

```text
Deploy and manage the FIELDLINE Virtual Consultation Platform with Docker Engine and Docker Compose. Run the application API, worker, and web frontend in containers. Use the host's Nginx installation for public TLS, the web reverse proxy, the API, the device WebSocket gateway, and LiveKit signaling. Manage the Nginx virtual host through sites-available and sites-enabled.

Expected inputs:
- Repository or release path: [REPOSITORY_PATH]
- Public domain: [DOMAIN]
- Deployment Linux user: [DEPLOY_USER]
- Git branch or release commit: [BRANCH_OR_COMMIT]
- Nginx site name: [SITE_NAME]
- Docker Compose project name: [COMPOSE_PROJECT_NAME, suggested: fieldline]

Work autonomously, but stop before any destructive database operation, DNS change, firewall lockout risk, replacement of an unrelated Nginx site, or removal of an unrelated container, image, network, or volume. Never print, commit, bake into an image, or embed secrets in Compose or Nginx files.

1. Inspect before changing anything
- Identify the OS, Docker Engine and Compose plugin versions, Nginx installation, repository path, current Git state, listening ports, existing containers/Compose projects, Docker networks and named volumes, and files/symlinks under /etc/nginx/sites-available and /etc/nginx/sites-enabled.
- Read README.md, compose.yaml, both application Dockerfiles, apps/web/nginx.conf, .env.example, apps/api/src/config/environment.ts, apps/api/src/database/data-source.ts, and the TypeORM entity registry.
- Treat the checked-in compose.yaml as a development/reference topology until it has been reviewed. It currently includes Caddy and development-oriented defaults. Do not start its caddy service when host Nginx owns ports 80 and 443, and do not carry development credentials into production.
- Confirm whether PostgreSQL, Redis, LiveKit, Coturn, and LiveKit Egress will run in this Compose project or are external managed/existing services. Do not replace or reconfigure existing services unless explicitly authorized.
- Confirm the public domain resolves to this server before attempting TLS issuance.
- Preserve unrelated services and local changes. Report any dirty worktree, port collision, Compose project-name collision, or volume-name collision before proceeding.

2. Create a production-safe Compose definition
- Create a deployment-specific compose.production.yaml, or make an equivalent reviewed production override, without putting secret values in it. Keep it under deployment control and record its exact path.
- Define api, worker, and web services from the repository Dockerfiles. Include postgres, redis, livekit, coturn, and livekit-egress only when this deployment owns them. Omit the caddy service because host Nginx is the public reverse proxy.
- Set the API command to `node dist/main` and the worker command to `node dist/worker`. Do not run schema synchronization automatically whenever the API container restarts; schema review and synchronization are one-off release steps in Section 4.
- Keep exactly one API container unless device-gateway session ownership has first been redesigned and verified for multiple replicas. Redis fanout alone does not make in-memory WebSocket sessions interchangeable.
- Add restart policies and health checks. Preserve the shared, size-limited recording staging mount required by LiveKit Egress and the worker.
- Publish the API only on `127.0.0.1:3000:3000` and the web container only on `127.0.0.1:8080:80`. If LiveKit signaling is local, bind its HTTP/WebSocket port only on `127.0.0.1:7880:7880` for Nginx. Expose only the documented LiveKit RTC and Coturn TCP/UDP media ports publicly.
- Do not publish PostgreSQL or Redis publicly. Prefer no host port; use an explicit loopback binding only when host administration genuinely requires it.
- Use named volumes for durable PostgreSQL and Redis data. Never run `docker compose down -v`, `docker volume prune`, or an equivalent command during deployment or rollback.
- Ensure every service uses production values from the protected environment file or an approved secret provider. No checked-in development database password, JWT secret, LiveKit key, or Cloudinary credential may survive in the rendered production configuration.
- Render and validate the final configuration with `docker compose ... config --quiet`. Inspect the effective service names, commands, port bindings, mounts, dependencies, and restart policies without printing expanded secrets into logs or the response.

3. Validate production configuration
- Ensure the repository-root .env exists, is owned by the deployment user, and has mode 600. Back it up with a timestamp before editing it.
- Compare variable names against .env.example without displaying values. Add missing values securely and ask me only for values that cannot be discovered safely.
- Require NODE_ENV=production, PORT=3000, WEB_ORIGIN=https://[DOMAIN], production database/Redis/provider settings, and distinct JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, and DEVICE_JWT_SECRET values of at least 32 characters.
- Build the web image with VITE_API_URL=/api/v1 and the correct VITE_MEDIA_PROVIDER. These are build arguments, not runtime web-container variables.
- Set LIVEKIT_WS_URL to `wss://[DOMAIN]/livekit` when host Nginx proxies local LiveKit signaling at that path.
- Never expose PostgreSQL, Redis, container-management endpoints, secrets, Docker socket access, or .env through Nginx or a container volume.

4. Verify, back up, synchronize the schema, and build
- Run the repository's formatting check, lint, typecheck, and unit/component tests using a compatible Node version, either safely on the host or in a disposable container. Do not run tests that drop a database unless TEST_DATABASE_URL is confirmed to point to an isolated test database.
- Build fresh images from the authorized commit using the lockfile: `docker compose ... build --pull api worker web`. Pin or record the resulting immutable image IDs. Do not rely only on mutable tags for rollback.
- Start only the database and other dependencies required for the one-off schema command, then wait for their health checks.
- Run the compiled TypeORM `schema:log` command in a one-off API container and review the proposed SQL. This project intentionally has no migration files and none may be generated or added.
- Create a timestamped `pg_dump` backup before schema synchronization, using a PostgreSQL client version compatible with the server. Restrict the backup to the deployment user and verify that it is non-empty.
- If the schema preview is non-destructive, run the compiled TypeORM `schema:sync` command exactly once in a one-off API container. Stop on any error. If the preview drops columns/tables, narrows types, or otherwise risks data loss, stop and request explicit approval.
- Never enable runtime `synchronize` in production or use schema drop/reset as a recovery shortcut. Do not start the worker until schema synchronization succeeds.

5. Start or update the Docker services
- Start the reviewed production services with the explicit Compose file(s) and project name. Do not accidentally start the checked-in caddy service.
- Inspect `docker compose ps`, container health, restart counts, and recent bounded logs for api, worker, web, and owned dependencies. Confirm logs do not contain secrets.
- If this replaces an existing non-container deployment, record its FIELDLINE process state and startup configuration first. Stop or remove only FIELDLINE processes when required to release the loopback API port, preserve unrelated processes, and disable the old startup restoration only after the Docker deployment is healthy.
- If a FIELDLINE Caddy container currently owns ports 80/443, record its configuration and stop only that container during the Nginx cutover. Do not remove its volumes until the Nginx/TLS deployment has been verified and a rollback window has passed.
- Rely on Docker restart policies for host reboot recovery. Reboot validation is required only if explicitly authorized.

6. Configure host Nginx
- Create `/etc/nginx/sites-available/[SITE_NAME]` and enable it with a symlink at `/etc/nginx/sites-enabled/[SITE_NAME]`. Do not replace an existing unrelated file or symlink and do not disable the default site until the new virtual host has passed `nginx -t`.
- Proxy `/` to the loopback-bound web container at `http://127.0.0.1:8080`; the web image's internal Nginx owns the SPA files and fallback.
- Proxy `/api/` to `http://127.0.0.1:3000`, preserving Host, X-Real-IP, X-Forwarded-For, and X-Forwarded-Proto.
- Proxy `/device-gateway` to `http://127.0.0.1:3000` with WebSocket upgrade headers and a read timeout longer than the device heartbeat cadence.
- If LiveKit is local, proxy `/livekit/` to `http://127.0.0.1:7880/` with WebSocket upgrade headers. Preserve the trailing slash on `proxy_pass` so Nginx strips the public `/livekit/` prefix before forwarding.
- Set `client_max_body_size` from the application's screenshot limit. Media packets continue over the documented LiveKit/Coturn ports rather than through the API proxy.
- Run `nginx -t` before every reload. Enable the site only after validation, then reload Nginx without interrupting unrelated virtual hosts.
- If TLS is not already configured, obtain a publicly trusted certificate only after DNS and the HTTP virtual host are verified. Redirect HTTP to HTTPS afterward. Do not use a self-signed certificate for field headsets.

The Nginx application routing should be equivalent to this after substituting the real domain. Integrate it with the server's existing TLS/certificate conventions rather than duplicating conflicting server blocks:

map $http_upgrade $connection_upgrade {
    default upgrade;
    '' close;
}

server {
    listen 80;
    listen [::]:80;
    server_name [DOMAIN];

    client_max_body_size [SCREENSHOT_LIMIT];

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /device-gateway {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
        proxy_send_timeout 120s;
    }

    location /livekit/ {
        proxy_pass http://127.0.0.1:7880/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 3600s;
    }

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

7. Verify the live deployment
- Verify all expected containers are healthy with no restart loop and that only intended ports are published. Confirm PostgreSQL and Redis are not internet-accessible.
- Check the API readiness endpoint from inside the API container, through `http://127.0.0.1:3000`, and through `https://[DOMAIN]/api/v1/health/ready`.
- Load `https://[DOMAIN]`, refresh a nested route to prove the SPA fallback, sign in, and verify secure cookies and same-origin API requests.
- Test an authenticated device WebSocket through `wss://[DOMAIN]/device-gateway` and confirm heartbeats keep it open.
- If LiveKit is local, verify signaling through `wss://[DOMAIN]/livekit` and separately verify the required RTC/TURN TCP and UDP reachability.
- Exercise a safe smoke path: list devices, verify presence labels, and inspect bounded worker logs. Do not create production calls or provisioning credentials without authorization.

8. Leave an operational record
- Report the deployed commit, Compose file paths and project name, image IDs, container names/health, named volumes, published ports, Nginx site filename and symlink, schema preview/sync result, build/test results, health checks, backup path, and remaining risks. Do not report secret values.
- Provide exact update commands for the next release: fetch/checkout the authorized commit, validate Compose, run checks, build images, preview schema, back up PostgreSQL, run the one-off schema sync, update containers, test Nginx, reload it if needed, and verify health.
- Provide rollback commands using the recorded prior image IDs and Compose configuration. Restore the previous application containers without deleting volumes. Because there are no migrations or automatic schema rollback, flag any database rollback for explicit review and restore planning from the backup.
- Provide bounded log, status, restart, and backup commands for routine Docker operations. Do not recommend global prune commands.
```

Implementation notes: Docker Compose supplies service health checks, restart policies, isolated networking, and named-volume lifecycle. Host Nginx remains the sole public HTTP/TLS edge, so the Compose deployment must omit Caddy and bind HTTP application ports only to loopback. Nginx requires explicit WebSocket upgrade handling for both the device gateway and LiveKit signaling.
