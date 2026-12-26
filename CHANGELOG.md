# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.36.2] - 2026-12-26

### Security

- An address that keeps hitting a rate limit, such as one guessing passwords, is banned again. The nestjs-shield 2.0.0 upgrade in 0.36.1 had stopped counting those refusals.

## [0.36.1] - 2026-12-26

### Changed

- Updated the API to nestjs-shield 2.0.0. Rate-limit responses no longer trigger automatic bans by default. IPv6 limits and bans cover a /64.

## [0.36.0] - 2026-12-25

### Added
- Services can set `BERTH_HEALTH_PATH` for startup checks, active Caddy probes and automatic restarts.
- Operators can roll an image tag across three servers with rollback and check panel availability from another host.

### Fixed
- Run the release command once per deployment, check every candidate before promotion and restore previous containers if a replica fails.
- Require five seconds of continuous uptime without an HTTP check and raise the swap limit with memory.

### Security
- Prevent privilege escalation and drop NET_RAW, MKNOD and AUDIT_WRITE on new service and release containers by default.
- Isolate the panel network, require a database password and install Compose through the package manager.
- Add optional mandatory MFA for panel sessions and explicit trusted proxy ranges for the edge.

## [0.35.1] - 2026-12-25

### Changed
- A server now builds two services at a time instead of one per CPU core, so a large push no longer runs it out of memory. Set `BERTH_MAX_PARALLEL_BUILDS` to change it.

### Fixed
- The container that streams PostgreSQL's write-ahead log no longer shows as unhealthy while it works.

## [0.35.0] - 2026-12-24

### Added
- Backups page: every database, service volume and Berth itself, on a schedule or on demand, with retention, a restore test after each backup and an alert when one fails.
- Backups are encrypted with a password you set. Download them, open them in the browser, with `berth backup open` or with `age`, and import them again.
- Restore from the panel, including to a point in time for PostgreSQL with continuous backup.
- Copies to another server by SFTP, or to an S3 compatible bucket.
- Rebuild a lost server from a Berth backup with `berth-backup restore FILE.berth.tar --with-config`.
- Read-only Data tab on database services: tables and rows, Redis keys, MongoDB collections.
- Startup scripts and server settings for databases.

### Changed
- Backups stay on the server instead of going straight to S3. Existing S3 targets become copy destinations.

### Removed
- The backup history from earlier versions. The files it listed stay in their buckets, as plain dumps. Update the agent together with the panel.

## [0.34.0] - 2026-12-24

### Added
- Status pages speak twelve languages (English, French, Spanish, Arabic, Chinese, Hindi, Portuguese, Russian, Bengali, German, Japanese, Indonesian). Pick them and the default in the page’s settings; Arabic reads right to left.

### Fixed
- Deploys on a busy server no longer fail with "pthread_create failed: Resource temporarily unavailable": the agent may now use 4096 threads instead of 256.

## [0.33.0] - 2026-12-24

### Added
- Status page: every check (one a minute) adds a rectangle, coloured green, yellow or red; point at or tap one to see what it saw.

### Fixed
- The status page on a custom domain shows the favicon set in Branding.
- The status page asks search engines not to index it.

## [0.32.0] - 2026-12-24

### Added
- Incidents page in the sidebar: report an incident, post updates and resolve it; it shows on your status page.
- Status pages can have their own domain (for example `status.example.com`) with automatic HTTPS. That domain serves only the status page.
- Status pages: choose which services appear, give them public names, edit, take offline or delete the page.
- 90 days of uptime history per service.

### Changed
- The public status page is redesigned, and follows the visitor's light or dark setting on a custom domain.
- Agent 0.22.0.

### Fixed
- The status page address now follows the title as you type, and errors are shown when saving fails.
- The public status page no longer reveals each service's last deployment time.

## [0.31.0] - 2026-12-24

### Added
- Branding settings: change the product name, the browser tab title, the logo and the favicon (owners and admins).

### Changed
- Settings are split into sections listed under Settings in the sidebar, each with its own address.
- Postgres and Redis now sit on a network only the panel's server can reach, so deployed apps cannot connect to them.
- After a password reset with two-factor on, you sign in with the new password and your code.
- Changing the AI advisor's base URL asks for the API key again.
- Proxy host request header values can no longer contain `{` or `}`.

### Fixed
- Creating the GitHub App uses the panel domain set under Networking, not the address used at install.

### Security
- A service's root directory and Dockerfile path can no longer point outside the repository (agent 0.21.2). Without this, a deployer could read files of the server during a build. If people you do not fully trust had the deployer role, rotate the panel's secrets after updating.
- Builds get a read-only GitHub token for their one repository, and the token is removed from the clone before the build.
- Environment values are left out of Docker error messages.
- Changing a member's role signs them out, so the old role stops working at once.
- Signed-in users are rate limited on sign-in, password, two-factor, OAuth and device connect requests.
- A password reset revokes API tokens and connected apps.
- One server's agent can no longer report on another server's services, and re-enrolling or deleting a server cuts its connection.
- A certificate renewal is only signed when the panel asked for it.
- Viewers see only the host of notification webhook URLs, and only owners and admins can start a GitHub installation.
- Invite and reset links are masked in the request log.
- The panel's pages now send headers against framing, content sniffing and referrer leaks, plus HSTS.

## [0.30.2] - 2026-12-24

### Fixed
- Service cards no longer run into each other while a deploy is running. The status badges have their own row, the progress bar sits on the card divider without adding height, and all cards in a group are the same size.

## [0.30.1] - 2026-12-24

### Removed
- The water lines behind page headers inside the panel and on the public status page. They stay on the sign-in screens.

## [0.30.0] - 2026-12-24

### Added
- A ripple effect on the water behind the sign-in screens. Click the water to send rings across it. It stays still with reduced motion, and the form is not affected.

### Changed
- Updated the panel, UI, CLI and agent dependencies, including NestJS 12.7, helmet 9, ioredis 6.2 and rustls 0.23.49.

### Fixed
- The Variables tab no longer spills off the side on phones and small windows, and each variable's key and value now get their own full-width row on phones.
- Domain descriptions on a service are no longer squeezed beside their buttons on narrow screens.

## [0.29.0] - 2026-12-24

### Added

- Single sign-on with OpenID Connect. An owner connects an identity provider under Settings → Single sign-on; staff can then sign in from Berth or from a link in your own app. Includes PKCE, role mapping from a token claim, allowed email domains, account creation on first sign-in and back-channel logout. SSO sessions last 12 hours. A database migration adds the provider tables. Guide: `docs/guides/sso.md`.

### Changed

- New "Night harbour" look across every screen, in dark and light: new typefaces (self-hosted), amber accent, slow water lines behind page headers and sign-in screens, and motion on navigation, tabs, cards and numbers. Reduced-motion settings are respected.
- Pages load on demand, so the first visit downloads about a fifth of what it did before.

### Fixed

- On first-run setup, pressing Continue after entering the setup key could do nothing on a short window.

## [0.28.0] - 2026-12-24

### Added

- The dashboard updates live over a WebSocket (`/api/live`): deployment and service status, servers, backups, activity and team changes are announced as they are written, and log lines and CPU/memory readings stream to the page watching a service. Polling remains only as a fallback while the socket is down. A database migration adds the change notifications.
- The agent empties Docker's build cache every night at the server's local midnight, after any running build has finished. The first build of each service afterwards takes longer.
- `BERTH_MAX_PARALLEL_BUILDS` on the agent limits how many images build at once (default: one per CPU core).

### Changed

- Different services now build and deploy at the same time, and each reports as soon as it finishes. Only a second deployment of the same service waits, and only its newest commit runs next.
- A push builds once and keeps the build cache. It no longer also forces a no-cache rebuild of every pushed service.
- A deployment stays "Queued" until the agent starts it, then shows "Building".

### Fixed

- Finished builds no longer show "Queued" until every other build on the server is done.
- The Deployments page refreshes by itself.
- `berth shell` accepts the API token from `berth login`.

### Security

- A viewer could open a terminal inside a container. The terminal now needs the deployer role or higher.
- The terminal did not check which site opened it, so a page on a sibling subdomain or another port of the panel's host could use a signed-in visitor's cookie. Sockets now accept only the panel's own origin.
- A malformed terminal address or cookie could crash the panel without signing in.
- Sockets on unknown paths were never closed.
- Open terminals and live connections close when the session is revoked or the member is removed.

## [0.27.0] - 2026-12-22

### Added

- Request headers on proxy hosts. A domain can add headers (for example an origin secret) to every request it forwards, replacing any value the client sent. The panel shows only the header names. Set with `requestHeaders` on `create_proxy_host` / `update_proxy_host` or the API.
- Per-service `autoDeploy` and `watchPaths`. A push only redeploys a service when auto-deploy is on and, if watch paths are set, a changed file matches one (a path prefix, an exact file or a trailing `**`). In a monorepo this stops a push from rebuilding and restarting databases. A force push, a new branch or a push with more than 19 commits still deploys, because the changed files cannot be known. Set both with `update_service` over MCP or the API.

### Changed

- The agent reports a service's real container state as it changes, not only at the end of a reconcile. A service no longer shows "Starting" for the length of a long build queue, or forever when the connection dropped before the final report. After a reconnect or agent restart it reports every service once. When an image defines a Docker `HEALTHCHECK`, `health: starting` shows as Starting and `unhealthy` as Unhealthy.
- The agent applies proxy routes at the start of a reconcile as well as the end, so a new domain or header rule no longer waits behind a long build queue.
- The proxy removes the `Server`, `X-Powered-By` and `Via` response headers, so a visitor cannot tell which proxy or framework serves a domain.
- Author and website link in the README.

### Fixed

- Deployments no longer stay queued or building forever. When a newer deployment of a service finishes, older unfinished ones are marked canceled, because a reconcile only ever builds the newest commit. A sweeper also cancels any deployment still unfinished after three hours, at boot and every ten minutes.

### Removed

- GitHub Actions workflows. Checks, deploys and publishing are now run by hand.

## [0.26.0] - 2026-12-09

### Added

- An assistant connected over MCP can now set up and run the whole platform, not only read it. New tools: `create_service` (from a template, a Docker image or a GitHub repository), `update_service`, `scale_service`, `delete_service`, `set_env`, `create_proxy_host`, `update_proxy_host`, `delete_proxy_host`, `create_environment`, `assign_environment`, `enroll_server`, plus `list_templates` and `list_environments`. They need a Deploy or Full token; `enroll_server` needs Full, and a token never does more than its owner's role. Deletes refuse to run without `confirm: true`.
- `set_env` adds, changes or removes variables one at a time, so existing secrets are never overwritten or echoed back.
- Database templates accept a version (`templateTag`, for example `18-alpine`), and image services can have their image and tag changed from settings or the API. A tag must be a plain tag name.

### Changed

- New Postgres databases default to Postgres 18. Version 18 keeps its data under `/var/lib/postgresql`, so Berth now mounts the volume there; mounting the old `/data` path would have lost the database on the next redeploy. Existing databases are not touched.

## [0.25.0] - 2026-12-09

### Added

- Connect with a link. `berth login --url <panel>` now opens your browser to a page in the panel where you review what the CLI is asking for, pick an access level and expiry, and approve. No more copying a token by hand (`--token` still works for CI).
- Remote MCP. Claude, Cursor, VS Code and other assistants can connect to `https://<your-panel>/api/mcp` and sign in through the panel. A connected app can be revoked under **Settings → Security → Connected apps**. It needs a verified HTTPS domain for the panel.
- Access levels for API tokens: read-only, deploy, or full access. A token never exceeds its owner's role. Tokens can no longer create tokens or manage sessions, two-factor settings or the team.
- New MCP tools: `get_service`, `get_metrics`, `list_servers`, `list_proxy_hosts`. Read-only connections are not shown the tools that change things.
- A guide: [API, tokens and MCP](https://yassinos-coder.github.io/berth/guides/api-mcp).

### Changed

- The CLI and MCP code moved into a shared package so the panel and the CLI run the same tools.
- The OpenAPI description at `/api/openapi.json` lists the new endpoints and reports the real Berth version.

### Fixed

- A service named "Postgres" or "Redis" no longer breaks the panel. Services used their bare name as a network alias, and Docker DNS ignores case, so a user database called "Postgres" shared the panel database's `postgres` name and took about half of its connections, which failed to log in. The agent now never gives a service the panel's own names (`postgres`, `redis`, `server`, `ui` and their `berth-` forms). Apps keep reaching their database through the stable `*.berth.local` name.
- Databases and services with a sized volume (for example a 5 GB Postgres) no longer sit at "Crashed" without ever starting. The agent's systemd sandbox blocked the loop mount that sized volumes use, and made `/etc` read-only so the volume could not be added to `/etc/fstab`. The agent now has systemd run `mount` and `umount` on the host (a mount made inside its own sandbox would never reach Docker), and `/etc` is writable for fstab. The agent's sandbox does not gain `CAP_SYS_ADMIN`. The installer applies the new unit on the next `berth-update`.
- Rewriting `/etc/fstab` no longer turns it into a `0600` file; it keeps its mode (new files get `0644`).
- The CLI guide said tokens start with `berth_`; they start with `brth_`.

## [0.24.0] - 2026-12-08

### Added

- The nestjs-shield admin dashboard can be turned on at `/api/shield/admin` with `SHIELD_DASH=true`, `SHIELD_ADMIN_USER` and `SHIELD_ADMIN_PASSWORD` in the panel's `.env`. It shows traffic, blocked requests and active bans, and lets you unban an address, change limits or switch on under-attack mode without a redeploy. It stays reachable while your IP is banned.

### Changed

- Rate limits, slow-down counters and bans are kept in the panel's Redis instead of server memory, so they survive a server restart. If Redis is unreachable the shield keeps counting in memory instead of failing requests.
- Signed-in users are no longer rate-limited and can't be auto-banned. The dashboard polls the API many times a minute per open tab, which could add up to a ban on the owner's own IP. A valid session is now counted per user, and an IP ban (for example from a script looping on the same network) doesn't lock out a signed-in browser. Anonymous traffic keeps the 120 requests a minute per IP limit and auto-ban.
- Slow-down now applies only to the credential routes (login, MFA, accept invite, forgot and reset password), instead of every request.
- The panel's Redis is upgraded from 7 to 8.12, and new Redis database services default to `8.12-alpine`. Existing Redis services keep their tag.

## [0.23.1] - 2026-12-08

### Changed

- The panel server image is about 40% smaller (1.69 GB → 973 MB), so `berth-update` downloads and stores less. It now holds only the built server and its production dependencies instead of the whole repository with every app's development tools.
- The panel server runs on Node 26 (was Node 22).
- Bun is no longer shipped in the server image. It still installs and builds the server, and database migrations at startup now run through the Prisma CLI directly.

## [0.23.0] - 2026-12-07

### Added

- Config as code with `berth.json`. Put the file in a repository and it sets the service's build, deploy, resources, networking, storage, variables, previews and alerts. Picking the repository on New service shows "berth.json detected" and fills in the form from it. Each push and redeploy reads the file at that exact commit. If the file is invalid, the deploy fails with the setting and the reason, nothing is built, and the running version keeps serving.
- One `berth.json` can declare several services (`services` map). Each key becomes a service name, so `${{ db.HOST }}`-style references between them work. Before deploying, you can skip services and enter their secrets. Services added to the file later are created on the next push.
- Secrets are listed by name in the file and their values are entered in Berth, so they never go into the repository.
- Settings changed in the panel become overrides that win over the file. Berth warns that it does not edit the file and shows a "Copy updated berth.json" button. The new **Config as code** card on the service settings page lists each override next to the file value, with Revert, Revert all, Sync now, Link, Unlink and Export.
- **Paste berth.json** on the Services page deploys a pasted file for image and template services.
- The JSON Schema is published at `https://yassinos-coder.github.io/berth/schema/v1.json`, so editors validate and autocomplete the file.
- CLI: `berth init [service]`, `berth validate [file]` and `berth config status|sync|revert <service>`. The MCP server gains `validate_berth_json` and `get_berth_json`.
- New guide: Config as code (berth.json).

### Fixed

- A deploy is settled for the commit the agent actually built. Before, a reconcile that was already running could mark a newer queued push as live. The agent now reports the git revision of each reconcile. Older agents and image services keep the previous behaviour.

## [0.22.5] - 2026-12-07

### Fixed

- The footer and Settings show the real Berth release. The version was read from the server app's own package.json, which stopped being bumped at 0.21.1, instead of the workspace root that each release updates.

## [0.22.4] - 2026-12-07

### Fixed

- A GitHub push no longer overwrites the container's state with "Building", so the overview and the service page stop disagreeing on every push. The deploy shows as its own badge next to the container state, as it already did for redeploys and rollbacks.

## [0.22.3] - 2026-12-07

### Added

- Git services receive `BERTH_GIT_COMMIT_SHA`, the commit they are running (like Railway's `RAILWAY_GIT_COMMIT_SHA`), so apps can tag errors and logs with their release. A variable you set under the same name wins.

### Fixed

- Older deployments that went live are shown greyed out as "Replaced" instead of every row reading "Live". Only the current release shows the service's state, worked out per service on the all-deployments page too. Rollback is offered on replaced releases and not on the one already running.
- The overview, the services list, the server page and the service page show the same status. Redeploys and rollbacks no longer overwrite the container's state with "Building" while the old version keeps serving. A deploy in progress appears as a second badge, next to the container's state, in every view.
- Redeploy builds the commit the branch points at now, rather than the last commit Berth saw, and records it on its own row with the commit message, SHA and branch. If GitHub cannot be reached it still redeploys the last build. Rows with no commit are named after what started them ("First deploy", "Redeploy of the last build") instead of "Manual deploy".

## [0.22.2] - 2026-12-06

### Fixed

- The live log shows only the current container: output from the previous container is dropped when a new release goes live. The build log still starts fresh with each build.
- The deployments table shows the service's own state for the current live release, so a crashed or unhealthy service is no longer labelled "Live" beside a "Crashed" header. Older and in-flight deployments keep their recorded status.

## [0.22.1] - 2026-12-04

### Fixed

- Plain HTTP requests to the panel domain explicitly redirect to HTTPS, including the original path and query. Disabling direct HTTP access no longer makes those domain requests fail at the reverse proxy.

## [0.22.0] - 2026-12-04

### Added

- Settings → Networking has an HTTP discoverability switch. Owners and admins can require the configured HTTPS domain for the panel, including its login page, static assets and API.

### Security

- HTTP can be disabled only after a valid TLS connection proves the domain serves this panel. Forwarded HTTPS headers are trusted only through the UI and edge proxy containers. Domain changes require HTTP access to be restored first to prevent lockout.
- Existing installations keep HTTP enabled. Disabling it moves an HTTP visitor to the secure panel while domain redirects and certificate renewal remain available.

### Fixed

- Settings tabs scroll within narrow screens instead of expanding the page horizontally.

## [0.21.2] - 2026-12-04

### Fixed

- The environment editor works when the panel is opened over HTTP at a server IP address. Adding, importing, and editing variables no longer require the secure-context-only random UUID browser API.

## [0.21.1] - 2026-12-03

### Security

- Rate limits and auto-ban now apply to each visitor's own address. The API saw every browser request as coming from the panel's web container, so one abusive client could get everyone throttled or temporarily banned. This also covers a panel served on its own domain.
- Forwarded address headers are believed only from the panel's web container and its reverse proxy, so a deployed app calling the API directly cannot pretend to be someone else.

### Fixed

- Sessions and the audit log record the visitor's address instead of an internal container address.

## [0.21.0] - 2026-12-03

### Security

- **Setup key.** Creating the first (owner) account now requires a key that only someone with access to the server can read. Before this, anyone who reached a freshly installed panel on port 3000 could claim it. Registration attempts are also limited to 10 a minute.

### Added

- The installer prints the setup key next to the panel address when it finishes, and the setup screen has a field for it. To see it again, run `sudo grep SETUP_KEY /opt/berth/.env` on the server.

### Changed

- In production, a panel with no setup key refuses to create the first account. `berth-update` adds a key to existing installs; if you have not created your account yet and updated from a release older than 0.20.0, run `berth-update` twice. Panels that already have an account are not affected.

## [0.20.0] - 2026-12-03

### Added

- **Railpack builds.** Repositories without a Dockerfile are now built with [Railpack](https://railpack.com), which supports current Node versions. A Railpack builder can also be chosen explicitly. `RAILPACK_*` variables configure it, and `VITE_*` and `RAILPACK_*` values reach the build as secrets.
- `apps/berth-agent/install-builders.sh` installs Docker buildx and a pinned, checksum-verified Railpack. The installer and `berth-update` both run it.
- **Graceful shutdown.** A per-service "Let the old version finish its work" setting (0 to 2 hours). After a zero-downtime deploy the old version is no longer killed at once: it keeps running until it exits or the time is up, so long tasks such as live calls finish. Stopping and restarting a service wait the same way. Changing it does not redeploy. The panel and agent share it as `stopGracePeriodSeconds`; it is an additive protocol field, so older agents keep working and simply ignore it.

### Changed

- Services set to Auto without a Dockerfile switch from Nixpacks to Railpack on their next build. If it fails, the previous version keeps running. Railpack does not read `nixpacks.toml`.
- New installs no longer include Nixpacks. Services already set to Nixpacks keep using it where it is installed.
- On Docker with the classic `overlay2` store, Railpack builds run in a dedicated BuildKit container, `berth-railpack`.
- The agent protocol is now version 2. Update the panel first, then each remote agent by running the agent installer again.
- `berth-update` restarts itself after fetching, so new update steps apply immediately from the following releases on.
- Package installs skip any version published less than seven days ago (`bunfig.toml`), so a freshly hijacked release of a dependency cannot reach the build. Versions already in the lockfile are unaffected.
- The CI workflows pin their GitHub Actions to exact commits, and the main CI workflow only has read access to the repository.
- `bun run check` runs type-check, tests and build of every workspace in one command.
- Nested rounded corners now share one centre: menu and select items, tab triggers and segmented controls use the parent radius minus its border and padding, so the gap around them is even.

### Fixed

- The agent's systemd sandbox killed `nice`, which every Git build runs under, so builds failed on servers using the shipped unit file.

## [0.19.1] - 2026-11-17

### Fixed
- CI: the AI advisor smoke test now starts from a clean database instead of the one the panel smoke test already set up.
- CI: the storage hard-wall job builds the test as the runner user and runs only the test binary as root, because root has no Rust toolchain on the runner.

## [0.19.0] - 2026-11-17

### Added
- **AI advisor.** An optional onboarding step (and a Settings card) turns on an advisor that reviews your services and servers and suggests safe improvements, for example giving a service more memory after it peaked near its limit. Pick a provider (Anthropic, OpenAI, Google, Mistral, DeepSeek, Groq, xAI, OpenRouter, local Ollama, or any OpenAI-compatible URL), a model, an API key and a monthly spending cap. A header icon shows the number of suggestions and opens the advisor page, where each one has Apply, Decline and Undo. The advisor never reads environment variables, secrets, repository URLs or logs; keys are stored encrypted and never returned; only three actions can be applied (CPU/memory, disk size, automatic rollback).
- **Hard storage limits.** Each service with files gets a size you choose at creation and can change later without deleting it. The limit is a hard wall enforced by a sized disk image, so a service cannot write past it. A Berth-wide storage budget is chosen at first setup (for example 25 of 100 GB). Usage is shown on the service with a warning from 80% and an alert at 90%.
- **Deploy strategies.** Choose zero-downtime (default) or run-once for services that must never overlap.
- **Automatic rollback** when a new version crashes shortly after going live, with crash detection and container log rotation.
- **Release command.** A per-service command (for example database migrations) runs once after the build and before the new version starts; if it fails, the deploy stops and the old version keeps running.
- **Load balancing.** Caddy now spreads requests across all replicas, retries during container swaps, skips a replica that refuses connections, and times out stuck backends.
- **Build safety.** Builds stop after 30 minutes, are refused when the disk has under 3 GB free, run at low CPU priority, and always clean up their work directory.
- **Traffic stats and error alerts.** Services with a domain show requests, 4xx/5xx and p95 latency, and an alert is sent when over 5% of requests fail with a server error. Caddy strips visitor addresses, URLs and headers from its logs.
- **Panel backups.** `berth-backup` backs up the panel database, `.env` and CA certificates nightly (14 kept), with list and restore commands.
- **Move a service to another server**, with capacity checks and an explicit confirmation when it has files. Offline and recovery alerts are sent when a server drops for more than 2 minutes.
- **Browser notifications** for finished builds, failed deploys and crashes. Berth asks first, then the browser asks, then the page reloads. Works in Chrome, Edge, Firefox and Safari while a tab is open.
- A raw ".env / JSON" editor on the Variables tab, and a clearer new-service flow with capacity and storage guidance.
- Agent install verifies the panel CA with a checksum, so one command can enroll several servers safely.

### Changed
- First-run setup now has three steps: account, storage, AI advisor (optional).
- The terminal renders typed text and the connection state correctly.
- Project and CI use Bun, with new CI jobs for the database, supply chain, agent volumes and end-to-end tests.

### Fixed
- A later server enrolled by the panel could not trust the CA; the add-server command now includes its checksum.
- Growing a volume returned success but did nothing.
- Declined advisor suggestions no longer come back for 30 days.
- Caddy's error logs no longer record visitor addresses or request URLs.

## [0.18.0] - 2026-11-17

### Added
- **Proxy hosts are now editable.** Each host has an edit button on the Proxy Hosts page and on a service's Domains tab. You can change the domain, path, container port, HTTPS and force-HTTPS, and you can move a domain to a different service. Only the fields you changed are sent, and the proxy applies the change on the next reconcile.
- The add and edit forms validate as you type (domain, path, port), and show a live preview of the address visitors will open, for example `https://shop.example.com/api`.
- Domains are clickable. The services list shows each service's domains as links that open in a new tab, and the service page shows them under its title with a "Manage domains" link. A web service with no domain offers an "Add a domain" shortcut.
- The services search box also matches domains.
- Each proxy host has a copy-link button and a link to its target service.

### Changed
- The proxy host forms use React Hook Form with a zod schema, and share one form between adding and editing.
- Turning HTTPS off for a proxy host now also turns off the HTTP-to-HTTPS redirect on the server, so the two can no longer disagree.
- Proxy host rows on the Domains tab wrap long domains and stack their actions on narrow screens instead of truncating the domain.

### Fixed
- Deleting a domain from a service's Domains tab removed it immediately; it now asks for confirmation.
- The service page only showed the legacy single `domain` field. It now shows the service's actual proxy hosts.

## [0.17.4] - 2026-11-17

### Fixed
- `bun.lock` recorded stale workspace versions after each release bump, so a fresh `bun install` always left the working tree modified. The lockfile is now refreshed with every version bump.

## [0.17.3] - 2026-11-17

### Changed
- **Berth is now licensed under the PolyForm Noncommercial License 1.0.0.** Anyone can read, run, modify and share it for non-commercial purposes (personal projects, research, education, and non-profit or government use). Commercial use needs a separate license from the author. This replaces the earlier home-made "Berth Personal Use License", which allowed personal use only.
- The project is described as source-available and free for non-commercial use, not "open source", in the README, landing page and docs, because the OSI definition of open source requires allowing commercial use.

### Added
- A License section in the documentation explaining who may use Berth and who needs a commercial license.

## [0.17.2] - 2026-11-17

### Fixed
- The `E2E install` workflow checked a service's memory limit immediately after a live resource change, before the agent had applied it. It now waits for the limit to take effect, so a genuine failure shows up as a timeout instead of a race.

## [0.17.1] - 2026-11-17

### Fixed
- **Creating, scaling and starting services failed with a 500 error after the Prisma 7 upgrade.** The per-server capacity lock used a query whose `void` result the new database driver cannot read. It now runs as a statement with no result. Version 0.17.0 has this bug, so skip it and use 0.17.1.

### Added
- The panel smoke test now creates a service, raises and over-raises its limits, scales it, and deletes it against a real database, so this class of bug fails CI instead of reaching users.

## [0.17.0] - 2026-11-17

### Changed
- **All dependencies upgraded to their latest releases.** Backend: NestJS 12, Prisma 7 (with the `pg` driver adapter), class-validator 0.15, argon2 0.45, otplib 13, nodemailer 10. Frontend: Vite 8, Vitest 5, zod 4, react-router 8, lucide-react 1, sonner 2, React 19.3. Tooling: TypeScript 7 for the UI, CLI and protocol (the server stays on TypeScript 6 until the Nest CLI supports 7.1), commander 15, Turborepo 2.11.
- **Rust agent dependencies upgraded**, including rsa 0.10, rand 0.10, tokio-tungstenite 0.30, rcgen 0.14 and reqwest 0.13. The unmaintained `rustls-pemfile` is replaced by the built-in PEM support in rustls.
- Prisma configuration now lives in `prisma.config.ts` (database URL, shadow database URL, `.env` loading). Generating the client no longer needs a database URL, and running migrations without one fails with a clear message.
- GitHub brand icon is now a local component, since lucide-react 1 removed brand icons.

### Fixed
- Production CI: the end-to-end job used an invalid Playwright install command, and the panel smoke test was not executable when run from CI.
- The `database` CI drift check now uses the Prisma 7 command syntax.

### Security
- Resolved all Rust advisories in the agent (`rsa` timing side channel, `rustls-webpki`, `webpki-roots`, `tokio`, `rustix`). `cargo audit` now reports nothing.
- JavaScript audit findings reduced from 110 to 23, with nothing above moderate in production dependencies.

## [0.16.0] - 2026-11-16

### Added
- Clarified product scope and v1 release gates in the root README.
- Added a dedicated production-readiness roadmap for the self-hosted deployment core.
- Added runbooks for operational incident handling and recovery.
- Added a security policy and vulnerability disclosure baseline.
- Added persisted, validated replica policies to service settings and the agent protocol.
- Added a cooldown-aware autoscaler that evaluates fresh, persisted CPU and memory metrics, enforces per-server resource budgets, and reconciles changed replica counts.
- Added per-server CPU and memory reservation checks for service creation, manual replica increases, and stopped-service activation, serialized with autoscaler changes.
- Added live vertical scaling controls for CPU and memory limits, with resource changes surfaced as agent reconciliation failures.
- Agent certificate revocation: the gateway now refuses agents whose server was deleted, whose token was regenerated (re-enrollment pending), or whose certificate was superseded by a newer enrollment.
- Protocol versioning: `PROTOCOL_VERSION` is declared in the protocol package and the agent, sent as `/agent?protocol=<n>`, and enforced by the panel. A Rust test keeps both values in sync.
- Request correlation: every response carries `x-request-id`, request and error logs include it, and 500 responses return it.
- CI jobs for migrations on an empty database with a schema drift check, a database and Redis backed panel smoke test (`scripts/smoke-panel.sh`), dependency audits (JavaScript report-only, Rust), Dockerfile linting and the protocol version check.
- Documentation: security lifecycle (certificates, secrets, reconcile review checklist), protocol versioning, reliability and observability guarantees, and environments.
- Panel modules are grouped by domain (fleet, delivery, edge, operations, access).
- **Automatic agent certificate renewal.** Client certificates now last one year. The panel asks an agent to renew when its certificate is within 120 days of expiry or is a legacy long-lived one; the agent sends a CSR over the live channel. The old and new certificates are both accepted until the new one connects, so a failed install cannot lock an agent out.
- **Master key rotation.** Encrypted values carry a key id (`v2:<id>:...`) and the panel accepts `BERTH_MASTER_KEY_PREVIOUS`, so keys can be rotated without downtime. `bun --filter @berth/server secrets:rotate` re-encrypts every stored secret (`--dry-run` to preview).
- The request id is passed to the agent on reconciles and appears in the agent journal.
- `E2E install` workflow (manual and weekly) that runs the real installer, deploys an image service, redeploys it, and rescales it live.

### Changed
- **Rollback now restores the exact commit.** Previously a rollback only recorded a deployment and redeployed the branch head. It now pins the service to the chosen deployment's commit, the agent checks that commit out and fails the deploy (leaving the running version up) if it cannot, and the next push or redeploy clears the pin. Rolling back to a deployment that never went live, or has no commit, is refused.
- Dependency updates: 110 audit findings reduced to 61, with no critical findings in production dependencies. CI blocks on production criticals.
- **Bun replaces pnpm** as the package manager and script runner for the whole monorepo. `bun.lock` replaces `pnpm-lock.yaml`, Dockerfiles and CI install with Bun, and docs use Bun commands.

### Fixed
- **Fresh installs could not apply migrations.** Unpadded folder names sorted `10_` before `5_`, so a new database failed at `10_proxy_host_paths`. Folders are now zero-padded, and `bun run migrate` (used by the container entrypoint) renames recorded history on existing databases first, so upgrades are unaffected.
- Added migration `30_updated_at_defaults` to remove two `updatedAt` defaults that the Prisma schema did not declare.

## [0.15.0] - 2026-10-14

### Added
- **Volumes for repo and image services.** A service built from GitHub or a plain image can now have a persistent volume. Set the mount path on the New Service form or in the service Settings tab (Persistent volume); files survive redeploys, and clearing the path unmounts the volume but keeps its data. Template services keep their template-managed volume.
- **Service references in variables.** A variable can use `${{service-name.VARIABLE}}` to read another service's variable on the same server, plus `${{service-name.HOST}}` and `${{service-name.PORT}}`. Unknown references are left as written so a typo stays visible. Changing the referenced value redeploys dependents on the next reconcile.
- **Save & Redeploy** on the Variables tab, so a changed variable does not leave the running container on stale values.
- **Resource pressure warnings.** The service overview shows CPU and memory as a percentage of their limits and warns when either is close to the limit.

### Changed
- **Deploy failures are reported.** A failed image pull or registry login now marks the deployment failed with the error text in the build log, and the service keeps its previous container. Before, the error aborted the whole reconcile, the panel never heard about it, and the service sat on Starting. One service failing no longer blocks reconciling the others, and a reconcile that fails as a whole still reports each requested service as failed.
- **Builds use the Docker layer cache.** Git builds still pull fresh base images, and only an explicit Redeploy drops the cache for a clean build. Before, every deploy ran with `--no-cache`.
- **Old build images and cache are cleaned up.** After a successful deploy the agent keeps the two newest build images for the service and prunes build cache older than 72 hours.
- The memory badge on the service card now reads "Memory raised to X" instead of "Auto-scaled".

### Fixed
- **Agent connection dropping during long builds.** The agent did not read the websocket while a reconcile ran, so the panel's pings went unanswered and it closed the connection after a missed pong. The agent now keeps reading, answers pings, forwards telemetry, and queues panel messages that arrive during a reconcile. This removes the recurring `Broken pipe` errors and lost reconcile results.
- **Bucket template could not start.** MinIO's official images are no longer published on Docker Hub or Quay. The bucket template and the agent's bucket creation now use the Bitnami legacy MinIO and MinIO client images, which still pull. These images are frozen and receive no security updates, so plan a move to a maintained S3 server.

## [0.14.0] - 2026-10-05

### Added
- **DNS pre-check for proxy hosts.** The Add proxy host dialog checks the domain's A record against the server's public IP and reports whether it matches, points somewhere else, or does not resolve yet, before Let's Encrypt is attempted. It never blocks adding the host, because a proxy such as Cloudflare can legitimately show a different address.
- **Deploy progress stepper.** The Deployments tab shows Clone, Build, Start and Health check (Pull image, Start and Health check for image services) with the running stage, the failed stage on failure, and a link to the build logs. The agent now writes stage markers for starting the container, waiting for the health check and the result, so the stepper reflects real progress. Update the agent to get it.
- **Configurable resource alerts.** Settings → Resources has org-level thresholds for CPU, memory and disk, the sustained duration, and an on/off switch (owners and admins). Each service can be muted from its settings. Defaults match the previous fixed behaviour (90% for 5 minutes).
- **Environment grouping.** Services can be assigned to an environment from their settings or the New Service form, grouped by environment on the Services page (production first, unassigned last), and filtered by environment. Pull request previews are placed in the environment marked as preview.
- Environments settings now use shared hooks and an assign/clear endpoint (`PATCH /environments/assign/:serviceId`).

### Changed
- A new build or deploy now resets the previous deploy log, for image deploys as well as git builds.
- Deployment lists refresh every few seconds while a deployment is in flight.

## [0.13.0] - 2026-10-05

### Added
- **Live build logs.** The agent streams clone and build output line by line while a deploy runs, instead of sending it after the build finishes. The Logs tab has a Runtime / Build toggle, and build output now has its own buffer so a long build no longer evicts runtime logs.
- **PR preview environments.** Turn on "Deploy every pull request" for a git service and each same-repo pull request into its branch gets a temporary copy built from the PR branch, rebuilt on every push and deleted when the PR closes. Previews copy the parent's variables and, when the parent has a proxy host, get `pr-N.<domain>`. Fork pull requests are ignored. The GitHub App manifest now subscribes to pull request events; apps registered earlier need that event enabled in GitHub.
- **App templates.** 15 one-click apps (n8n, Uptime Kuma, Grafana, Ghost, Gitea, Vaultwarden, Memos, Metabase, NocoDB, Mailpit, Adminer, Linkding, changedetection.io, Excalidraw, Nginx) with generated secrets and a data volume. The Templates page has search and category filters.
- **Metrics history and alerts.** Per-minute CPU, memory and network samples are stored for 7 days with 1h / 24h / 7d views on the Metrics tab. Notifications fire when a service stays above 90% of its CPU or memory limit for 5 minutes, and when a server disk passes 90%.
- **`berth` CLI and MCP server.** `berth login`, `ls`, `deploy`, `restart`, `logs -f`, `env`, `rollback`, `shell`, and `berth mcp` for AI assistants (secrets masked, no variable writes).
- **Command palette** (Ctrl/Cmd+K) to jump to pages, services and servers, and a **Getting started** checklist on the dashboard.
- Test suites and CI: vitest for the server, UI and CLI, `cargo test` for the agent, Playwright end-to-end tests, and a GitHub Actions workflow.

### Fixed
- **The web terminal showed nothing, and backup/restore results were lost.** The server's agent-message validator only accepted 7 of the 12 message types, silently dropping terminal output, terminal exit, backup results and restore results. All message types are accepted now, and a new protocol message that is not added to the list fails to compile.
- GitHub push deployments force the affected service to rebuild even when its saved configuration is unchanged, and git redeploys bypass Docker/Nixpacks build caches (Dockerfile builds refresh base images), so stale output cannot hide newly pushed code. Persistent volumes and databases are untouched.
- Git clone errors no longer print the installation token embedded in the repository URL.
- Opening a service with a removed or unknown `?tab=` no longer renders a blank page.

### Removed
- **Scheduled jobs (cron).** The Jobs tab, the `/services/:id/jobs` API and the agent's `RunCommand` are gone. Migration `25_remove_scheduled_jobs` drops the `ScheduledJob` and `JobRun` tables, so existing schedules and run history are deleted.

## [0.12.0] - 2026-09-27

### Added
- **Path-based proxy hosts.** A proxy host can now be scoped to a path (e.g. `/api`), so multiple services can share the same domain instead of each needing its own domain or subdomain. Leaving the path as `/` keeps the previous whole-domain behavior. Existing proxy hosts are unaffected.

## [0.11.9] - 2026-08-30

### Fixed
- **2FA setup could permanently desync from the authenticator app, locking users out with no working recovery path.** `setupTotp()` generated and saved a brand-new TOTP secret on every call, with no check for a pending, unconfirmed secret already on the account. If the setup screen ever loaded a second time before the code was confirmed (a refresh, a retried request, navigating back to the page), the previously scanned QR code became stale and every future code from that authenticator entry would be rejected — including at login, well after setup appeared to succeed. `setupTotp()` now reuses the existing pending secret and QR code if one is already stored and unconfirmed, only generating a new one when none exists yet.

## [0.11.8] - 2026-08-21

### Fixed
- **A deploy that actually went live could be recorded as failed.** Deployment status was settled from the `deployed` flag on a single `ServiceStatus` event, where `deployed: false` was read as "this deployment failed". But the agent sends `deployed: false` for two unrelated outcomes: a build or cutover that genuinely failed, *and* "nothing to do, this container already matches the spec". Those two diverge the moment the websocket drops. `reconcile()` runs to completion before any status is sent, so a multi-minute git build that finishes just as the connection breaks loses the whole batch of `deployed: true` events at once; the agent then reconnects, reconciles again, correctly finds the freshly built image already serving and reports it as needing no work — which was written down as a failure. Seen on a two-service push where both containers were verifiably running the new image and serving the new version while the panel showed "Failed" for both, and for the three pushes before it. Status now comes from `ReconcileResult`, the only message that actually knows the outcome: it carries `applied` and `failed` per service, so a service the agent could not apply settles as failed and one it brought to the desired state settles as live. `deployed: true` still settles a deployment the moment it arrives, so the common path is unchanged.
- **A failed deploy now says why.** The agent has always sent a `FailedApply { serviceId, reason }` for every service it could not apply, but the panel folded them into a single log line and showed only the generic "did not deploy; the previous version is still serving". The reason now reaches the notification.

## [0.11.7] - 2026-08-18

### Fixed
- **CPU/memory usage always showed 0%, everywhere** — the services list, individual service pages, and the dashboard's "Avg CPU"/"Avg Memory" tiles. The agent has always reported real per-container metrics into an in-memory `TelemetryBuffer` (the per-service Metrics tab reads from it correctly), but `ServiceMapper.toDto()` and `DashboardService.stats()` never actually read from it — both hardcoded `{ cpuPct: 0, memMb: 0 }` and `avgCpuPct/avgMemPct: 0` unconditionally. Now both pull the latest sampled point per service; the dashboard average is computed across currently-running services, with memory expressed as a percentage of each service's own allocated limit.

## [0.11.6] - 2026-08-18

### Fixed
- **Any service with 2+ `VITE_`-prefixed variables rebuilt from scratch on every single reconcile, forever.** `spec_hash()` — the check that decides whether a container actually needs replacing — hashes the whole `ServiceSpec`, including build args. Build args were a `HashMap<String, String>`, and Rust's standard `HashMap` randomizes iteration order per instance; re-deserializing the identical JSON on every reconcile could serialize the same args back out in a different key order, producing a different hash each time even though nothing about the service changed. Every reconcile then saw a spurious mismatch and rebuilt (git builds are `--no-cache`, so this wasn't cheap) — confirmed live on a real deployment, with two services continuously rebuilding every 30-90 seconds nonstop. Switched to `BTreeMap`, which iterates in deterministic sorted-key order.

## [0.11.5] - 2026-08-18

### Fixed
- **A git build could ship files a non-root container user can't read.** The `berth-agent` systemd unit hardens file creation with `UMask=0077`, so a fresh `git clone` came out owner-only (`600`/`700`, root). Invisible for any Dockerfile that stays root the whole way through, but any image that drops to a non-root `USER` before running (a real security best practice) would crash at boot with a spurious `Cannot find module` / file-not-found, since the process could no longer read what the build context happily read as root. The agent now normalizes the clone's permissions (`chmod -R a+rX`) right after cloning, before the build runs.

### Added
- **Internal domains can now be an exact name, not just an auto-generated one.** An internal domain becomes the service's Docker network alias directly, but the only way to add one was a random `<slug>-<hex>.berth.local` — no way to give a service the *exact* hostname some other piece of code already expects (e.g. an nginx reverse-proxy `upstream` baked into an image at build time, pointing at a hostname like `api` that was only ever real inside that project's own `docker-compose.yml`). Adding an internal domain now accepts an optional custom value, validated as a DNS-style name and checked for collisions with other services on the same server.

## [0.11.4] - 2026-08-18

### Added
- **Monorepo detection on New Service.** Selecting a repo/branch now reads the repo's file tree via a new GitHub tree endpoint; when it finds two or more Dockerfiles, a dialog offers to deploy each as its own service (pre-filled name + Dockerfile path) instead of one combined service.
- **Root directory and Dockerfile path are now real pickers**, both on New Service and in a service's Build & deploy settings — populated from the repo's actual folder/file list via GitHub, instead of free-text fields you had to get right blind. Falls back to plain text input if the tree can't be fetched (e.g. GitHub App not connected).

### Fixed
- **Garbled UI copy.** Roughly two dozen files had em dashes, curly quotes, bullets, and ellipses double-encoded (UTF-8 mis-decoded as Windows-1252 and re-saved), rendering as `â€”` / `Â·`-style mojibake in the browser. Repaired repo-wide.

## [0.11.3] - 2026-08-18

### Fixed
- **A failed or skipped git/image deploy could report itself as "Live"** — every reconcile outcome (a real cutover, a no-op because nothing changed, a failed build, a failed cutover) sent the panel the same signal: the container's current running state. Since a failed build correctly leaves the previous container running rather than taking the service down, the panel had no way to distinguish "I deployed your push" from "I didn't touch anything, the old version is still up," and resolved the queued deployment as `live` in both cases — with a multi-minute build's duration erroneously showing as a few seconds. `ServiceStatus` now carries an explicit `deployed` flag, true only when a reconcile actually cut traffic to a new image; the panel uses it instead of raw running-state to resolve pending deployments, so a build that silently no-ops or fails now correctly shows `failed` with the previous version still serving underneath it.

## [0.11.2] - 2026-08-15

### Added
- Git-sourced and image-sourced deploys are now zero-downtime: the agent builds/pulls the new version and starts it under a temporary name alongside the still-running old container, health-checks it (via `healthCheck.path` if configured, otherwise a running-state grace period), and only then removes the old container and swaps the new one into its canonical name — matching the old container-stays-up-until-cutover behavior of Railway-style platforms. Falls back to the previous stop-then-start behavior for services that publish a host port directly (not behind Caddy), since Docker can't bind two containers to the same host port at once. A failed build or failed health check now leaves the previously running container untouched instead of taking the service down.

### Fixed
- The All Services page and service detail page now poll for status instead of only fetching once, so a service's state (running/building/crashed/etc.) updates live without a manual page reload.
- The service detail page's tab bar (Overview/Deployments/Logs/Variables/Settings/etc.) no longer squeezes into a fixed-width container when many tabs are visible; it now scrolls horizontally and each tab sizes to its label instead of being compressed.

## [0.11.1] - 2026-08-10

### Added
- The service **Terminal** tab is now a real terminal: the agent allocates its own pseudo-terminal (via `pty-process`) and attaches `docker exec -it` to it instead of piping plain stdio, and the UI renders it with `xterm.js`. This brings proper ANSI colors, cursor movement, full-screen programs (`vim`, `htop`, `less`), native clipboard paste, and correct Ctrl+C/Ctrl+D signal delivery — none of which worked over the old plain-pipe exec. Resizing the browser window now resizes the container's PTY end-to-end via a new `ExecResize` panel↔agent message.
- The **Logs** tab gained a search filter, a level filter, a wrap/no-wrap toggle, a follow-mode that pauses auto-scroll while you're scrolled up (with a "Jump to latest" button), and a download-as-`.log` button.

### Fixed
- **Redeploy** now always force-recreates the container with freshly read state (env vars, image tag, git HEAD) instead of silently no-op'ing when the agent's idempotent reconcile hash happened to already match what was running — previously, clicking Redeploy after saving new environment variables could appear to do nothing if nothing else in the service spec had changed.

## [0.11.0] - 2026-08-09

### Added
- Account security: TOTP two-factor authentication with recovery codes, scoped personal API tokens, active-session listing and revocation, private registry credentials, and verified invite/password-reset token flows.
- Managed database and bucket backup/restore to S3-compatible storage, including encrypted backup targets, agent-side execution, history, and restore controls.
- Slack, Discord, email, and signed generic webhook notification channels for deployments, crashes, backups, and restores.
- Authenticated browser container terminals, plus persisted five-field cron schedules and one-off command runs with captured output and exit status.
- The `berth` CLI with deploy, logs, interactive shell, and environment-variable commands.
- Docker Compose import for image services, environment variables, commands, and exposed ports.
- First-class production, staging, and preview environments with service assignment support.
- Public OpenAPI documentation at `/api/openapi.json` and `/api/docs`, plus typed, HMAC-signed outbound deployment webhooks.
- Per-service `linux/amd64` and `linux/arm64` target selection for Docker builds and container runs.
- Encrypted GitLab and Bitbucket source credentials matched by repository host.
- MariaDB, TimescaleDB, CouchDB, Valkey, and KeyDB marketplace templates.
- Organization-scoped security audit events for authenticated mutations.
- Public status pages with service health, overall status, and incident history.

### Changed
- The UI reverse proxy now forwards WebSocket upgrade headers for terminal sessions.
- Generic webhooks include an `X-Berth-Event` header and typed deployment/service event names.

### Security
- Session JWTs are backed by revocable persisted sessions, and MFA challenge tokens cannot access authenticated APIs.
- Registry, backup-target, SMTP, and source-provider credentials are encrypted at rest and omitted from API responses.

## [0.10.3] - 2026-08-09

### Added
- **Bucket SFTP access.** The agent now runs a second managed container, `berth-sftpgo`, and provisions one SFTP user per bucket (port 2022, same login as the bucket's S3 credentials), backed by that bucket's own MinIO instance. The agent also auto-creates the bucket inside MinIO on reconcile, since a fresh `minio/minio` server ships with none. Shown as a new SFTP row in the service Connect tab. Legacy FTP was deliberately left out — passive-mode FTP needs a large published port range that doesn't fit the per-container model here.
- Custom username/password override when creating a managed Database, Template, or Bucket — leave blank to keep auto-generating credentials as before.
- A collapsible **Advanced settings** section in New Service exposing a Disk allocation field (planning only — Docker can't enforce per-container disk quotas on most filesystems) alongside CPU/Memory, plus a live free/total disk hint for the selected server.
- Real disk usage reporting from the agent (`df`-based, every 60s), replacing a stub that always reported 0. Also fixes a latent bug where the disk figure captured at enrollment was actually free space mislabeled as total capacity.
- A "Recent activity" clear button (owner/admin only, confirmation required).
- An "Auto-scaled" badge on service cards when smart resources has raised that service's memory limit, with a tooltip showing when.

### Changed
- The metrics "Peak … over last hour" stat is now a real rolling 24-hour peak tracked server-side, replacing a label that was already inaccurate (the underlying buffer only held about 8 minutes of samples).
- Managed database/template services default to a username derived from the service name instead of the fixed `berth`, so SFTPGo users (which must be unique per server) don't collide by default across buckets.

## [0.10.2] - 2026-08-09

### Fixed
- The **Bucket** and **Template** options in New Service had no way to pick what to deploy — selecting either always failed on submit ("Search for or enter an image") because no config UI was wired up for them. Bucket now provisions a managed MinIO container immediately on selection; Template now shows a picker (Postgres, Redis, MySQL, MinIO, Mongo, RabbitMQ) backed by the existing templates catalog. The Templates gallery page's cards now deep-link into the wizard with the chosen template preselected. Empty Service had the same underlying gap (no image field) and is fixed alongside it.

## [0.10.1] - 2026-08-08

### Fixed
- Git services now pass saved `VITE_*` variables into Docker builds, so Vite frontends use their configured production API and authentication endpoints instead of Dockerfile placeholder defaults. Only the explicitly public `VITE_*` namespace is forwarded; backend secrets remain runtime-only.

## [0.10.0] - 2026-08-08

### Added
- Live container log streaming and four-second CPU, memory, and network I/O telemetry from the agent.
- A Domains tab on service details for managing public proxy hosts and private `*.berth.local` Docker network aliases.
- New services receive a generated internal domain automatically; additional aliases can be generated or removed from the UI.

### Changed
- Service logs and metrics refresh more frequently for a near-real-time view.

## [0.9.2] - 2026-08-08

### Added
- Service cards now show their proxy-host domain(s), so you can see which domains route to a service at a glance.

### Changed
- Deployment history labels the trigger clearly — a GitHub push shows a "GitHub push" badge (with the commit id/message) instead of a bare "manual".

## [0.9.1] - 2026-08-08

### Fixed
- The managed Caddy proxy container failed to start (`exec: "run": executable file not found`) — the `docker run` didn't set the image entrypoint, so `run` was execed directly. The agent now starts it with `--entrypoint caddy`.

## [0.9.0] - 2026-08-08

### Added
- **Reverse proxy & host management (Nginx-Proxy-Manager style)** powered by a managed **Caddy** container the agent runs on the `berth` network. A new **Proxy Hosts** screen maps a domain → a running service with **automatic HTTPS** (Let's Encrypt, auto-renew), **HTTP/2 + HTTP/3**, and force-HTTPS. The add dialog auto-detects your services and pre-fills the container port; certificates persist in a `berth-caddy-data` volume.
- `ProxyHost` model + `GET/POST/PATCH/DELETE /api/proxy-hosts`. Proxy routes flow to the agent over the existing reconcile channel (`Reconcile.proxies`); the agent regenerates the full Caddy config each reconcile and applies it via `caddy reload`. Caddy proxies to services by their stable container name, so renaming a service never breaks a route. The Service API now exposes `containerPort`.
- The agent installer opens ports 80/443 when `ufw` is active, and an optional `BERTH_ACME_EMAIL` sets the Let's Encrypt contact.

## [0.8.5] - 2026-08-08

### Added
- Rename a service inline from its detail page: click the name, edit, and it saves on blur (or Enter; Escape cancels). `PATCH /api/services/:id` now accepts `name` for any service kind (build-config fields stay git-only).

## [0.8.4] - 2026-08-08

### Fixed
- Agent Docker/Nixpacks builds failed under the hardened systemd unit (`mkdir /root/.docker: read-only file system`). The agent unit now provisions a writable state directory (`StateDirectory=berth`) with `HOME` and `DOCKER_CONFIG` pointing into it, and raises the memory ceiling to 1G for the build client. `self-update.sh` now also reinstalls the systemd unit so existing installs pick up unit changes on update.

## [0.8.3] - 2026-08-07

### Added
- The Variables tab now actually persists environment variables to a service and applies them to the container on the next deploy, backed by `GET`/`PUT /api/services/:id/env`. Includes a **bulk ".env paste"** import that parses `KEY=value` lines, overwrites/adds by key, and auto-flags secret-looking keys (stored encrypted at rest).

## [0.8.2] - 2026-08-07

### Added
- Build settings now include a **builder selector** (Auto / Dockerfile / Nixpacks) and a **Dockerfile path**, so a repository's own Dockerfile can be used instead of Nixpacks — including a monorepo Dockerfile built from the repo root. This lets one repo back multiple services (e.g. a frontend and a backend) by pointing each at a different Dockerfile.

## [0.8.1] - 2026-08-07

### Fixed
- The footer "Update now" button no longer fails with "No local server found" after the local server was removed and re-added. The panel now falls back to the sole server on a single-box install, and any enrolling agent whose hostname matches the panel host is automatically flagged as the local server.

## [0.8.0] - 2026-08-07

### Added
- Railway-style build settings for git services (service → Settings → Build & deploy): **root directory**, **build command**, and **start command**. The root directory scopes the build to one app in a monorepo, and the build/start commands are passed to Nixpacks (`--build-cmd` / `--start-cmd`) so a Turborepo app deploys correctly. A `PATCH /api/services/:id` endpoint persists them; redeploy to apply.

## [0.7.2] - 2026-08-07

### Added
- "Regenerate token" on a server's detail page re-issues a fresh bootstrap so an agent can re-enroll — for example after the panel is reinstalled with a new certificate authority. For the local server it prints the exact update-token-and-restart commands.

### Changed
- Bootstrap tokens now last 60 minutes instead of 15, giving more time to run the install command.

### Fixed
- A panel reinstall no longer strands the local agent: the installer removes an agent certificate that no longer matches the panel's CA and restarts the agent on re-run, so it re-enrolls automatically.

## [0.7.1] - 2026-08-07

### Added
- Settings → General now shows the running Berth version and commit, and whether a newer `production` build is available.

## [0.7.0] - 2026-08-07

### Added
- One-click GitHub App setup via the GitHub App Manifest flow: **Create GitHub App** in Settings registers a per-instance App on GitHub and stores the returned App ID, private key, and webhook secret encrypted in the database — no manual App creation, permissions, or `.env` editing. The Connect card now walks through Create → Install → Connected.

### Changed
- GitHub App credentials are resolved from the database first (manifest-created App) and fall back to environment variables, so `GITHUB_APP_*` env vars are now optional.

## [0.6.0] - 2026-08-07

### Added
- GitHub App installation flow with signed callbacks, installation-scoped repository and branch pickers, and support for public and private repositories.
- HMAC-verified GitHub push webhooks that queue deployments and reconcile services tracking the pushed branch.
- Agent-side Git builds using a Dockerfile when present and Nixpacks otherwise; installation tokens are short-lived and redacted from errors.

### Changed
- The agent installer now installs Nixpacks, and deployment records transition to live or failed from agent status events.

### Fixed
- Copy buttons now fall back to `execCommand` on plain HTTP where the Clipboard API is unavailable.

### Security
- Hardened the GitHub App install callback: the OAuth `state` now carries a single-use, organization-bound nonce verified with a pinned algorithm, invalid state is rejected cleanly, and an installation already linked to another organization can no longer be rebound (prevents cross-organization repository access).

## [0.5.0] - 2026-08-07

### Added
- Self-update: a footer shows the running version and, when a newer `production` build exists, an "Update available" pill with a copy-able `sudo berth-update` command and an owner/admin "Update now" button.
- One-click update runs on the native agent (over the existing mTLS channel, in its own systemd scope) so it survives the agent's own restart; deployed apps, databases, Postgres and Redis keep running — only the panel's own containers recreate briefly.
- SSH login notice (`/etc/update-motd.d`) that flags when a Berth update is available.
- `GET /api/system/version` (version, commit, latest `production` commit, update-available) and an owner-only `POST /api/system/update`.

### Changed
- Default branch is now **`production`**; the installer, agent, and self-update track and update from `production` only. The commit SHA is baked into the server image at build time.

## [0.4.1] - 2026-08-07

### Fixed
- Panel installer crashed at `cd` because log output was written to stdout and captured alongside function return values. Logs now go to stderr.

### Changed
- Installer is now re-runnable and shows clean, checkmarked steps (details captured to `/var/log/berth-install.log`) instead of raw command output; prompts on the real terminal only when a decision is needed (e.g. reusing an existing config).

## [0.4.0] - 2026-07-13

### Added
- Docker Hub image search in the New Service wizard — search by name, see official/star badges, and pick a tag from a live list (Docker-Desktop style).
- Managed databases (Railway-style): choose Redis, Postgres, MySQL, MariaDB, or MongoDB and Berth generates the username, password, data volume, and port automatically. A new **Connect** tab shows private and public connection URLs, credentials (reveal + copy), and all variables.
- Service-to-service private networking: managed containers join a shared `berth` Docker network and are addressable by service name; public exposure is opt-in per service.

### Changed
- Environment variables are now persisted per service and encrypted at rest; the agent supports container `command` overrides (used for Redis auth) and reports its dial-in address so public URLs resolve.

## [0.3.0] - 2026-07-12

### Added
- Docker Hub image search and live tag selection in the service creation wizard, including official-image metadata and database detection.
- Managed Redis, PostgreSQL, MySQL, MariaDB, and MongoDB templates with generated encrypted credentials, persistent volumes, engine-specific configuration, and optional public networking.
- Railway-style database connection details with private and public URLs, reveal/copy controls, and generated connection variables.
- A shared Docker network with service-name aliases, custom container commands, and persisted environment, port, and volume configuration across the panel-to-agent protocol.
- Public landing page (`apps/berth-landing-page`, Vite + Tailwind v4) with a one-command install box and copy-to-clipboard button for `curl -fsSL https://berth.sh | sudo bash`.
- Berth brand identity — a bespoke mooring-cleat logo shipped as source SVGs plus a generated favicon, Apple touch icon, PWA icons, `favicon.ico`, and an OpenGraph social image, with a reproducible icon generator.
- Amazon Linux / RHEL support in both the panel and agent installers: package-manager detection (`apt`/`dnf`/`yum`) and a Docker Compose plugin fallback.

### Changed
- The in-app brand mark and browser favicons now use the new mooring-cleat logo instead of the placeholder anchor.
- Installers branch package installation and Docker setup by OS family instead of assuming Debian/Ubuntu.

### Removed
- Placeholder `anchor.svg` favicon.

## [0.2.0] - 2026-07-04

### Added
- Agent-to-panel mTLS infrastructure across the Rust agent and NestJS gateway, including certificate enrollment, CA issuance, persistent WebSocket reconciliation, and reconnect handling.
- Production-facing deployment assets for the panel stack, including container Dockerfiles, `docker-compose.prod.yml`, a root `install.sh`, and a local dev bootstrap script for the server.
- Initial Prisma migration files and bootstrap provisioning for the local managed server during first-time setup.

### Changed
- Authentication now uses secure httpOnly cookie sessions with a `GET /auth/me` flow, logout support, setup-aware routing, and frontend session hydration instead of persisted bearer tokens.
- The agent now validates desired `ServiceSpec` payloads before applying Docker changes and runs with a more defensive release profile and hardened systemd service defaults.
- Server startup now enables stricter production configuration, CORS configuration, cookie parsing, and centralized exception handling.

### Security
- Added CSRF enforcement for the web client, encrypted secret storage support, `helmet` hardening, and cookie-based auth guard support on the API.

## [0.1.0] - 2026-07-03

### Added
- Initial project scaffold as a Turborepo + pnpm monorepo.
- Architecture and design documentation (`README.md`, `CLAUDE.md`, `docs/architecture.md`) covering the self-hosted topology, native Rust agent + containerized panel split, declarative reconciliation protocol, and the `ServiceSpec` core abstraction.
- `@berth/protocol` shared package defining the panel↔agent message contract (`ServiceSpec`, `Reconcile`, and event types).
- Placeholder workspaces for `berth-agent` (Rust/Cargo), `berth-server` (NestJS), and `berth-ui` (React + Vite, shadcn/ui, Tailwind CSS v4).
