# Codex server deployment handoff: FIELDLINE

Copy the prompt below into Codex on the production server. Replace the bracketed values you already know; if they are unknown, leave them for server Codex to discover or ask about.

```text
Deploy and manage the FIELDLINE Virtual Consultation Platform on this server using PM2 for the NestJS API and background worker, and Nginx for the built React application, API reverse proxy, and device WebSocket gateway.

Expected inputs:
- Repository or release path: [REPOSITORY_PATH]
- Public domain: [DOMAIN]
- Deployment Linux user: [DEPLOY_USER]
- Git branch or release commit: [BRANCH_OR_COMMIT]

Work autonomously, but stop before any destructive database operation, DNS change, firewall lockout risk, or replacement of an unrelated Nginx site. Never print, commit, or embed secrets in PM2 or Nginx files.

1. Inspect before changing anything
- Identify the OS, init system, Node/npm versions, Nginx installation, PM2 installation, repository path, current Git state, active PM2 processes, listening ports, and existing files/symlinks under /etc/nginx/sites-available and /etc/nginx/sites-enabled.
- Read README.md, package.json, .env.example, apps/api/package.json, apps/web/package.json, apps/api/src/config/environment.ts, apps/api/src/database/data-source.ts, and the TypeORM entity registry.
- Confirm whether PostgreSQL, Redis, LiveKit/Coturn, and Cloudinary are local or external and reachable. Do not replace or reconfigure those services unless explicitly authorized.
- Confirm the public domain resolves to this server before attempting TLS issuance.
- Preserve unrelated services and local changes. Report any dirty worktree or port/site-name collision before proceeding.

2. Validate production configuration
- Ensure the repository-root .env exists, is owned by the deployment user, and has mode 600. Back it up with a timestamp before editing it.
- Compare environment variable names against .env.example without displaying values. Add missing values securely and ask me only for values that cannot be discovered safely.
- Require NODE_ENV=production, a loopback API PORT such as 3000, WEB_ORIGIN=https://[DOMAIN], production database/Redis/provider settings, and distinct JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, and DEVICE_JWT_SECRET values of at least 32 characters.
- Use same-origin frontend settings: VITE_API_URL=/api/v1 and the correct VITE_MEDIA_PROVIDER. These are build-time values; explicitly export them when building apps/web rather than assuming the root .env is loaded by Vite.
- Never expose PostgreSQL, Redis, the PM2 API port, secrets, or .env through Nginx.

3. Install, verify, synchronize the schema, and build
- Use the repository's lockfile with npm ci. The build requires development dependencies, so do not use a production-only install before building.
- Run formatting check, lint, typecheck, unit/component tests, and the production build. Do not run tests that drop a database unless TEST_DATABASE_URL is confirmed to point to an isolated test database.
- Run npm run db:schema:log and review the proposed SQL. This project intentionally has no migration files and none may be generated or added.
- Create a timestamped pg_dump backup of the production database before schema synchronization, with permissions restricted to the deployment user.
- If the preview is non-destructive, run npm run db:schema:sync exactly once before starting or restarting PM2, and stop on any error. If the preview drops or narrows data, stop and request explicit approval. Never enable runtime `synchronize` in production, or use schema drop/reset as a recovery shortcut.
- Build the frontend with VITE_API_URL=/api/v1 and the correct production VITE_MEDIA_PROVIDER. Confirm apps/api/dist/main.js, apps/api/dist/worker.js, and apps/web/dist/index.html exist.

4. Configure PM2
- Create a version-controlled or deployment-local ecosystem.config.cjs that contains no secrets and defines exactly two fork-mode processes:
  - fieldline-api: cwd [REPOSITORY_PATH], script apps/api/dist/main.js, one instance, NODE_ENV=production, autorestart enabled, a sensible restart delay and memory ceiling.
  - fieldline-worker: cwd [REPOSITORY_PATH], script apps/api/dist/worker.js, one instance, NODE_ENV=production, autorestart enabled, a sensible restart delay and memory ceiling.
- Keep the API at one PM2 instance unless the device-gateway revocation/session behavior has first been redesigned and verified for multiple processes. Redis fanout alone does not make in-memory WebSocket session ownership interchangeable.
- Start or restart from the ecosystem file, then inspect pm2 status and recent logs. Run pm2 save only after both processes are healthy.
- Run pm2 startup as the deployment user, execute only the exact system command PM2 prints if appropriate, and verify the saved process list can return after reboot. Do not run application processes as root.

5. Configure Nginx
- Create /etc/nginx/sites-available/[SITE_NAME] and enable it with a symlink at /etc/nginx/sites-enabled/[SITE_NAME]. Do not modify the default site until the new virtual host has passed nginx -t.
- Serve the SPA directly from [REPOSITORY_PATH]/apps/web/dist with index.html and a try_files fallback to /index.html.
- Reverse proxy /api/ to http://127.0.0.1:3000 while preserving Host, X-Real-IP, X-Forwarded-For, and X-Forwarded-Proto.
- Reverse proxy /device-gateway to http://127.0.0.1:3000 and explicitly pass WebSocket Upgrade and Connection headers. Use an appropriate read timeout longer than the 30-second device heartbeat cadence.
- Set a suitable client_max_body_size based on the application's screenshot limit. Do not proxy media through the API; LiveKit and Cloudinary remain their own data planes.
- Add safe static-asset caching for hashed files, but do not long-cache index.html.
- Run nginx -t before every reload. Enable the site only after validation, then reload Nginx without interrupting unrelated virtual hosts.
- If TLS is not already configured, obtain a publicly trusted certificate only after DNS and the HTTP virtual host are verified. Redirect HTTP to HTTPS afterward. Do not use a self-signed certificate for field headsets.

The Nginx shape should be equivalent to this after substituting real paths and names:

map $http_upgrade $connection_upgrade {
    default upgrade;
    '' close;
}

server {
    listen 80;
    listen [::]:80;
    server_name [DOMAIN];

    root [REPOSITORY_PATH]/apps/web/dist;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:3000;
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
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}

6. Verify the live deployment
- Verify PM2 reports fieldline-api and fieldline-worker online with no restart loop or secret-bearing logs.
- Check the loopback API readiness endpoint and https://[DOMAIN]/api/v1/health/ready.
- Load the SPA at https://[DOMAIN], refresh a nested route to prove the SPA fallback, sign in, and check CORS/cookies.
- Test an authenticated device WebSocket upgrade through wss://[DOMAIN]/device-gateway and confirm heartbeats keep the connection open.
- Exercise a safe smoke path: list devices, verify presence labels, and inspect the worker logs. Do not create production calls or provisioning credentials without authorization.
- Reboot validation is required only if authorized; otherwise verify the generated systemd/PM2 startup configuration without rebooting.

7. Leave an operational record
- Report the deployed commit, domain, Nginx site filenames and symlink, PM2 ecosystem path/process names, schema preview/sync result, build/test results, health-check results, backup path, and any remaining risks.
- Provide exact update commands for the next release: fetch/checkout the authorized commit, npm ci, checks, schema preview, database backup, explicit schema sync, build with explicit Vite variables, PM2 restart/reload, nginx -t, and health verification.
- Provide rollback instructions that restore the previous application release and PM2 processes. Because there are no migrations or automatic schema rollback, flag any database rollback for explicit review and restore planning from the backup.
```

Implementation notes: PM2 supports multi-application ecosystem files and saving a process list for startup restoration. Nginx requires explicit handling of the hop-by-hop WebSocket upgrade headers, and its `try_files` directive provides the SPA fallback used above.
