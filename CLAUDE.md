# Berth — Project Context for Claude

This file is your memory of what Berth is and every architectural decision made so far. Read it fully before working. Global preferences in `~/.claude/CLAUDE.md` still apply (TypeScript conventions, no self-attribution in commits, never push without explicit approval, run `/changelog` before push, gitignore `package-lock.json`, etc.). **Package manager is Bun, not pnpm** (`bun install`, `bun --filter @berth/x <script>`, `bunx`); `bun.lock` is committed..

## Commands

- `bun run check` before any push: type-check, tests and build of every workspace (the `lint` scripts are dead: there is no ESLint config yet) (the Rust agent has its own `cargo fmt --check`, `cargo clippy`, `cargo test` in CI).
- `bunfig.toml` sets a seven-day release cooldown for new dependency versions. For a vetted urgent patch add `package@x.y.z` to `minimumReleaseAgeExcludes`; do not lower the cooldown.
- Berth ships a root install script and a panel that runs as root-adjacent infrastructure: treat anything touching `install.sh`, the agent, mTLS or enrollment as security-critical and use the `security-scan` skill before changing it.

## What Berth is

A **self-hosted, source-available deployment panel** for your own VPS — the manageability of Railway/Render/Hostinger, but on infrastructure the user owns (OVH, Hetzner, any Ubuntu box). Install a panel on your VPS, connect GitHub, deploy apps/databases/services with per-container resource limits, RBAC teams, and CI/CD on push.

Onboarding: user buys a cheap VPS → `curl -fsSL https://yassinos-coder.github.io/berth/install.sh | sudo bash` (served from GitHub Pages; the workflow copies `install.sh` and `apps/berth-agent/install.sh` into the site as `/install.sh` and `/agent-install.sh`) → opens `http://<server-ip>:3000` → creates admin account → connects GitHub → deploys.

## Settled decisions (do not relitigate without reason)

1. **Source-available, free for non-commercial use.** Licensed under PolyForm Noncommercial 1.0.0 (`LICENSE`): anyone may read, run, modify and share it for non-commercial purposes; commercial use needs a separate license from the author. It is deliberately not OSI "open source". No license server, no phone-home, no license-key system. Business model deferred (commercial licenses / managed cloud).
2. **Self-hosted topology.** The panel runs on the *customer's* VPS, not hosted by us. One panel per customer manages many of *their* servers.
3. **Language split (pragmatic, not emotional):**
   - **Agent = Rust.** This is where Rust earns its keep: tiny static binary, safety for root-level Docker/cgroup access, great streaming.
   - **Panel API = NestJS/TypeScript.** The CRUD/OAuth/RBAC/webhooks 80% — fast to build in Nest.
   - **UI = React/TypeScript.** Data-heavy dashboard. NOT Rust (no Leptos).
   - Rejected: all-Rust stack (too slow for the integration-heavy 80%); all-TS (agent wants Rust's safety at root).
4. **Deployment of Berth's own components:**
   - `berth-agent` → **native**, systemd, runs as **root** (needs Docker, cgroups, reverse proxy). NOT containerized.
   - `berth-server` (NestJS) + `berth-ui` (React/Vite) + Postgres → **Docker containers**. They never touch the host (they delegate to the agent), so no access issue — and containers give trivial atomic upgrades (`docker pull` + restart). This was explicitly debated and decided.
5. **Transport:** agent **dials out** to the panel (sidesteps NAT/firewall; agents may be behind changing IPs) and holds a **persistent WebSocket over mTLS**. Chosen over gRPC for v1 (simpler in both Nest and Rust). Panel pushes commands down the live channel.
6. **Protocol is declarative (Kubernetes-style), not imperative.** Panel sends **desired state** `Reconcile(ServiceSpec[])`; agent diffs against actual Docker state and converges. Self-healing, idempotent, survives reboots. Postgres is the source of truth for desired state. NOT imperative Deploy/Stop/Restart commands.
7. **Enrollment:** one-time, short-TTL, single-use bootstrap token → agent exchanges it for a long-lived client cert (revocable). Bootstrap token burned after use.
8. **Builds:** Dockerfile if present, else **Railpack** (replaced Nixpacks, which is in maintenance mode and stops at Node 23). `railpack prepare` + `docker buildx build`; the version and checksums are pinned in `apps/berth-agent/install-builders.sh`. Don't build a build system from scratch. Build runs on the agent's server for v1. Check unit changes against builds: the systemd sandbox can kill build commands.
9. **Reverse proxy:** agent runs **Caddy** (auto-HTTPS via Let's Encrypt) to route app domains → containers.
10. **ORM = Prisma** (plain Postgres, NOT Supabase). Berth is self-hosted, so the DB is a **local Postgres container** co-located with the panel on the customer's VPS — no hosted/Supabase dependency (would violate the no-phone-home principle). The Supabase repository pattern from the global conventions does NOT apply here: no Supabase client, no `.maybeSingle()`, no `schema`/`tableName` props. Keep the Controller→Service→Repository shape, but repositories wrap the Prisma client and talk to local Postgres. Prisma owns migrations + the generated typed client.

## Core abstraction: `ServiceSpec`

Everything deployable is ONE `ServiceSpec`. Every Railway-style menu item is just a pre-filled spec:
- **Docker Image** → `source.kind='image'`
- **Database (Redis/Postgres/MySQL)** → image + volume + generated-credential env. A *template*.
- **GitHub Repository** → `source.kind='git'` + build config (the full CI/CD loop)
- **Bucket** → `bitnamilegacy/minio` image + volume. A template. (Official `minio/minio` images are no longer published on Docker Hub or Quay; the Bitnami legacy build is a frozen stopgap with no security updates, so plan a move to a maintained S3 server.)
- **Template** → factory that pre-fills a spec (possibly multi-container). NOT a separate feature.
- **Empty Service** → blank spec.
- **Function** → deferred (whole runtime problem, skip v1).

So "Templates" are just `ServiceSpec` factories. See `docs/architecture.md` for the full TypeScript shape (source, env, ports, volumes, resources{cpuCores, memoryMb, cpuShares}, healthCheck, restartPolicy, replicas).

Docker labels `berth.service_id` + `berth.spec_hash` let the agent know what it manages and whether a spec changed. Agent NEVER touches unlabeled containers (don't clobber the user's other stuff).

## Naming vocabulary

| Thing | Name |
|---|---|
| Product / panel | **Berth** |
| Rust agent | `berth-agent` |
| Install URL | GitHub Pages `https://yassinos-coder.github.io/berth/` (`berth.sh` not registered) |
| A deployed service | a **berth** ("spin up a new berth") |
| Container labels | `berth.service_id`, `berth.spec_hash` |
| CLI | `berth` (`berth deploy`, `berth logs`, `berth mcp`) |

## RBAC roles (v1)

owner (billing/delete org) · admin (manage servers/members) · deployer (deploy/restart/set limits) · viewer (read + logs). Enforced via Nest guards on mutations.

## Repo layout

```
apps/berth-agent/   — Rust: Tokio, bollard (Docker), tokio-tungstenite (WS), reconciler, Caddy mgmt
apps/berth-server/  — NestJS: auth, RBAC, GitHub OAuth+webhooks, Postgres (Prisma), agent WS channel
apps/berth-ui/      — React + TS dashboard (Vite, shadcn/ui, Tailwind CSS v4)
packages/protocol/  — shared panel⇄agent message contract (source of truth for both sides)
packages/cli/       — `berth` CLI + MCP server (tsup, commander, @modelcontextprotocol/sdk)
docs/architecture.md — full design
```

## Follow the global backend/frontend conventions from ~/.claude/CLAUDE.md

Nest: Controller→Service→Repository→DB. Interfaces in `interfaces/` folders (never inline, never `types/`). Validators in `validators/` folders. Utilities as static-method classes. Early returns. NestJS built-in exceptions. Comments only for the non-obvious why. `@` import alias. **Berth panel uses plain PostgreSQL via Prisma** (settled decision #10) — repositories wrap the Prisma client. Ignore the Supabase repo pattern (schema/tableName class props) from the global conventions; it does not apply here.

**API protection = `nestjs-shield`** (our own package, `yassinoscoder`) — NOT `@nestjs/throttler`. Covers rate limiting, IP allow/block lists, auto-ban, slow-down, UA filtering, burst caps, and payload limits, with pluggable memory/Redis storage. Guards the public panel surface: admin login (auto-ban + slow-down on repeated failures), GitHub webhook receiver, and the agent-facing endpoints.

## Current status

**Alpha — full vertical stack built, running on a real VPS.** UI (all screens), NestJS panel (auth, RBAC, all feature modules, Prisma/Postgres), and the Rust agent (Docker reconciler, host specs) are implemented. The **agent↔panel mTLS WebSocket round-trip is proven on real hardware** (OVH Ubuntu VPS): agent dials the panel `agent-gateway` over TLS, enrolls via CSR, reconnects with a client cert (mTLS), and the panel pushes `Reconcile(ServiceSpec[])` down the live channel. Security hardening (Phase C) and a zero-touch panel installer (Phase D) are in place.

**GitHub push-to-deploy is built (v0.6–0.8).** GitHub App integration via the **one-click App Manifest flow** (Settings → Create GitHub App — auto-registers a per-instance App and stores App id/private key/webhook secret encrypted in a `GithubApp` table, DB-first with env fallback); installation-scoped repo/branch pickers; HMAC-verified push webhooks that queue a deployment and reconcile; and **agent git builds** (shallow clone with a short-lived installation token → Dockerfile if present else Railpack → run), with **Railway-style build config** (root directory, build command, start command → Railpack `--build-cmd`/`--start-cmd`) editable per service. Servers have a **Regenerate token** action for re-enrollment, and the installer self-heals a stale agent cert after a panel reinstall.

**Reverse proxy & TLS is built (v0.9.0).** The agent runs a managed **Caddy** container on the `berth` network (ports 80/443, cert volume `berth-caddy-data`); a **Proxy Hosts** panel screen maps a domain → a service with automatic HTTPS (Let's Encrypt), HTTP/2/3, and force-HTTPS. `ProxyHost` records flow to the agent via `Reconcile.proxies`; the agent regenerates the full Caddy config each reconcile and `caddy reload`s it, proxying to services by stable container name.

**Bucket SFTP access is built (v0.10.2).** `ServiceSpec` carries an optional `templateKind` so the agent can recognize `bucket` (MinIO) services. The agent runs a second managed container, **`berth-sftpgo`** (`drakkan/sftpgo`, port 2022 only — no legacy FTP, since passive-mode FTP needs a large published port range that doesn't fit the current per-container model), and syncs one SFTPGo user per bucket via its REST API (`GET /token` → bearer auth → `PUT/POST/DELETE /users`), each backed by that bucket's own MinIO instance as an S3 filesystem. The agent also creates the bucket itself inside each MinIO instance on reconcile (`bitnamilegacy/minio-client mc mb --ignore-existing`, one-shot container) since a fresh MinIO server has no buckets by default. SFTPGo's own admin credentials are generated once and persisted at `/var/lib/berth/sftpgo/admin.secret` — stable across agent restarts, never sent to the panel. The SFTP login is identical to the bucket's S3 credentials (`MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD`), which is why `DatabaseTemplateFactory`'s default username changed from a fixed `'berth'` to the sanitized service name (avoids every SFTPGo user colliding on the same default login, since — unlike per-container databases — the SFTPGo gateway is shared across all buckets on a server).

**Live build logs, previews, metrics history, CLI/MCP, tests.** Build output streams line-by-line from the agent (`BuildProgress`) into a separate build buffer; the UI polls it (Runtime/Build toggle). PR **preview environments** (`previews/` module): a service with `previewsEnabled` gets a temporary child service per same-repo PR, deleted on close; forks are ignored; needs the GitHub App subscribed to `pull_request`. Per-minute **metric samples** are persisted for 7 days (`metrics/`), with sustained CPU/memory and disk alerts. The template catalog has app templates (`templates/app-catalog.ts`). The Jobs/cron feature was removed. Tests: vitest (server, UI, CLI), Playwright e2e against a mocked API (`apps/berth-ui/e2e`), `cargo test`; CI in `.github/workflows/ci.yml`.

**Also built:** DNS pre-check when adding a proxy host (`proxy-hosts/dns-check`), a deploy-progress stepper (agent emits `==> ...` stage markers into the build log; UI derives Clone/Build/Start/Health from them), org-level alert thresholds plus per-service mute (`metrics/alert-settings`), and environment grouping (Environments are the grouping; services can be filtered/grouped by them, and PR previews go into the environment flagged preview).

**Config as code (v0.23).** A `berth.json` (single service, or a `services` map for a stack) sets build/deploy/resources/networking/volume/env/secret names/previews/alerts. Shared package `packages/config` (`@berth/config`, Zod schema + parser + overrides + exporter, JSON Schema published on Pages). Panel module `config-as-code/`: detection on New service (prefill, "berth.json detected"), the file re-read at the pushed commit on every push and redeploy, panel edits kept as **overrides** that win over the file (revert, copy updated file), paste/import for image and template stacks, `berth init`/`validate`/`config` CLI and MCP tools. Secret values never go in the file. Guide: `docs/guides/config-as-code.md`.

**API tokens, connect link and remote MCP (v0.25).** Tokens carry a scope (`read`/`deploy`/`full`) capped by the owner's role (`TokenScopeUtil.capRole`, applied in `JwtAuthGuard`, so `RolesGuard` enforces it); `@SessionOnly()` keeps tokens off token/session/2FA/team routes. `berth login` uses a device-style flow (`connect/` module: start/poll, approval page `/connect`; the token is minted at poll time, never stored). `packages/mcp-core` holds the API client and MCP tools, shared by the CLI (stdio) and the panel's stateless `POST /api/mcp` (`mcp/` module), which calls its own API on loopback with the caller's token and an internal header (`InternalCallUtil`) so shield does not count it under 127.0.0.1. The panel is its own OAuth 2.1 server (`oauth/` module: DCR, PKCE S256 only, rotating refresh tokens; issuer = the verified `panelDomain`, discovery served at `/.well-known/oauth-*` through an nginx rewrite). Guide: `docs/guides/api-mcp.md`.

**Live updates.** The dashboard holds one WebSocket, `GET /api/live` (`live/` module): cookie sign-in, strict same-origin check (`SocketOriginValidator`), role and session re-read from the database so logout or removal closes it. Postgres triggers (migration `49_live_events`) announce writes as "entity X of org Y changed" and the browser refetches over REST; log lines and metrics are pushed only to tabs watching that service. A new table the UI shows live needs the trigger and an entry in `LiveChangeValidator`. Polling remains only as a fallback while the socket is down. The terminal socket needs deployer or higher.

**Deploys run per service.** The agent keeps one lane per service (`lanes.rs`, `reconcile_queue.rs`): different services build in parallel (cap `BERTH_MAX_PARALLEL_BUILDS`, default one per core), a second deploy of the same service waits and only the newest runs. A deployment is `queued` until the agent emits its start marker. The agent also empties Docker's build cache nightly at server-local midnight (`cache_cleanup.rs`), after running builds finish.

**Status pages and incidents (v0.32).** `status-pages/` module; Incidents is its own sidebar page. A page may have a custom domain: the agent routes it to `status.html` (a second Vite entry with no router or auth code) and allows only the paths in `STATUS_PAGE_PATHS` (`docker.rs`); add a path there if the public page needs a new request. Sampled every minute: `ServiceUptimeCheck` (one row per check, kept a day, the rectangles) and `ServiceUptimeDay` (per UTC day, the 90-day percentage). Guide: `docs/guides/status-pages.md`.

**Backups and data viewer (v0.35).** `backups/` module and agent `src/backup/`: the agent owns the files and runs schedules (they work with the panel down), test-restores, encrypts with age post-quantum keys (server keeps the public key and the password-locked private key), and copies by SFTP or S3; files move over the mTLS `/transfer` socket with one-time tickets. The Data tab is read-only, owner/admin, audited. Guide: `docs/guides/backups.md`; design and the planned restore test on another server: `docs/design/backups.md`.

**Settings and branding.** Settings is one route, `/settings/:section?`; the sections are `SETTINGS_SECTIONS` in `layout/nav.ts`, listed under Settings in the sidebar. White-label branding (`branding/` module, `features/branding/`): name, tab title, logo and favicon, public `GET /api/branding` (the sign-in screens need it), owner/admin `PUT`, PNG only.

**Single sign-on (OIDC).** `sso/` module: one provider per organization, owner-configured. Code flow with PKCE, state and nonce (`openid-client`), third-party initiated login at `/sso/start?iss=`, back-channel logout, just-in-time accounts, role-claim mapping (never owner). The callback is a panel page that POSTs the query back, so cookies stay SameSite=strict. SSO sessions last 12 hours. HayatID (`apps/admin-api/src/sso`) is the first provider. No SAML or SCIM. Guide: `docs/guides/sso.md`.

**UI identity ("Night harbour").** Tokens live in `apps/berth-ui/src/index.css` (dark is the default, light is its daylight version). Bricolage Grotesque for headings, IBM Plex Sans and Mono, all self-hosted: never load fonts or assets from a third party. `components/effects/WaterLines` is the one background effect (small own WebGL shader). It belongs to the sign-in screens only: the user removed it from every page inside the app. The sign-in screens wrap that water (never the form) in `components/canvasui/Ripple`, copied from Canvas UI (MIT + Commons Clause). Pages are lazy-loaded; Motion is used through `LazyMotion strict`, so import `m` from `motion/react-m`, never `motion`.

Still stubbed: nothing user-facing from the original list.

### mTLS / cert issuance (RESOLVED)

Panel **self-signed CA** generated on first boot (`agent-gateway/pki/ca.service.ts`, node-forge); CA key encrypted at rest with `BERTH_MASTER_KEY`. Agent generates a keypair + CSR (rcgen), enrolls over TLS at `wss://panel:4443/enroll?bootstrap=<token>` (single-use token), receives a CA-signed client cert, then holds the persistent channel at `/agent` over **mTLS** (`requestCert` + per-path `socket.authorized` gate). Raw `ws` on a Node `https` server — NOT socket.io. Agent TLS = rustls with the **ring** provider, CA pinned (never `danger_accept_invalid_certs`).

### Auth / security

Sessions are **httpOnly + Secure + SameSite=strict cookies** (not localStorage). CSRF = SameSite + required `X-Berth-Client` header (`CsrfGuard`). `helmet`, CORS locked to the UI origin, prod-secret refusal at boot, env secrets encrypted via `SecretCipher` (AES-256-GCM). Rust agent: `#![forbid(unsafe_code)]`, clippy-clean, crash-proof reconnect (backoff+jitter, log-and-continue), hardened systemd unit.

### Install

`install.sh` (repo root = the `berth.sh` PANEL installer) is fully automated: Docker + `docker-compose.prod.yml` (postgres, redis, server, ui), generates strong secrets, runs `prisma migrate deploy`, installs the native local agent, and auto-provisions the local server on first `/setup` (zero-touch). `apps/berth-agent/install.sh` remains the agent-only installer for remote "Add Server". User's only step: open the panel and create the admin.

## Open questions to resolve before/while building

- Monorepo tooling — using Turborepo + Bun workspaces (settled in practice).
- License: decided, PolyForm Noncommercial 1.0.0 (2026-11-17).
