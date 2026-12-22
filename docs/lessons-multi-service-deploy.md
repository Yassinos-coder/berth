# Lessons from deploying a monorepo with Berth

Written after putting a real product (a Turborepo monorepo: two NestJS APIs, three static React apps, Postgres, Redis, S3-compatible storage, a migration job) on one Berth server, driven mostly through the MCP. It records what hurt, what was fixed, and what should change before Berth runs many services across several servers from one panel.

## What went wrong

1. **Builds are serial and slow, and nothing tells you why.** One server builds one image at a time. A push to a monorepo queued a rebuild of every service, each pulling and exporting a very large image (image export alone took about six minutes). The panel showed "Starting / Queued" for an hour on services that were already serving traffic, so it was impossible to tell a stuck deploy from a waiting one.
2. **A push rebuilt everything.** Every service watching the repo redeployed on every push, including a database image and a one-shot migration job. Two pushes in a row queued twelve builds.
3. **New domains did not go live until the whole queue finished.** Caddy's config was only rewritten at the *end* of a reconcile, after every build. New proxy hosts had no certificate and a TLS handshake error for an hour, and a header rule I had already pushed did not apply either. This looked exactly like a DNS or certificate problem and cost the most time to diagnose.
4. **Response headers leaked the proxy.** `Via: 1.1 Caddy` and `Server: Caddy` were sent on every response. Deleting them in the `reverse_proxy` handler does nothing, because Caddy adds them afterwards.
5. **A service could not be told "trust only the proxy".** The apps support an origin secret (reject any request that did not come through the proxy), but a proxy host could not add a request header, so the lock could not be switched on.
6. **Auto builder did not understand a monorepo.** Railpack ran `npm install` on a `workspace:` dependency and failed. Every service needed an explicit Dockerfile and `rootDirectory`.
7. **Run-to-completion jobs look like crashes.** A migration container exits after success and was restart-looped. Berth has no "job" kind.
8. **Config drift between the MCP and the API.** The MCP's tool schema was stale for new fields (`autoDeploy`, `watchPaths`, and now `requestHeaders`), so they had to be set with SQL on Berth's own database.
9. **`restart_service` does not pick up new env.** Only a rebuild does, which on a busy queue means an hour.
10. **Env values that must reference other services** (internal `*.berth.local` names with a random suffix) have to be copied by hand and go stale if a service is recreated.
11. **The panel is briefly unreachable during `berth-update`**, and a screenshot of the error page looked like an outage.
12. **Hard to see what the agent is doing.** The journal said "reconcile requested" and nothing else for long stretches; there was no per-step progress or ETA.

## What was fixed

| Problem | Fix |
|---|---|
| Push rebuilds everything | Per-service `autoDeploy` and `watchPaths` (a push only deploys a service when a changed file matches). |
| Headers leak the proxy | The agent adds a first handler to every route that deletes `Server`, `X-Powered-By` and `Via` in a *deferred* header step, so it runs after Caddy adds its own. |
| Routes wait for builds | The agent applies proxy routes at the start of a reconcile as well as the end. |
| No origin lock possible | Proxy hosts take `requestHeaders`; Caddy sets them on the upstream request, replacing any client value. The panel shows header names only, never values. |

## What should change next

Ordered by how much it would have saved.

1. **Build off the deploy path.** Build on a separate worker (or a build queue with its own concurrency) and ship the image to the target server. Deploys then never wait for a build on the machine serving traffic, and several servers can share one builder. Cache layers and use a registry so a second server pulls instead of rebuilding.
2. **Show the queue.** A panel view that lists what is building, what is waiting and why, with elapsed time and a rough ETA. Collapse duplicate queued deployments of the same service: a newer commit should supersede an older queued one instead of building both.
3. **Make reconcile incremental.** Services, proxy routes, env and certificates should apply independently, so a slow build never blocks a route change or a restart. A failed step should be reported on its own.
4. **Job and release-command kinds.** A service that runs to completion (migrations) needs a "job" kind: run once per deploy, record the exit code, no restart policy. It should be orderable, "run before service X deploys", so a schema change lands before the API that needs it. Today both deploy in parallel on a push.
5. **Env references.** Let a variable reference another service (`${hayatid-api.internal_url}`) so internal addresses stay correct when a service is recreated or moved to another server.
6. **Generated secrets.** A "generate" option on env (`ORIGIN_SECRET`, auth secrets), shared across services by reference, so a secret never has to be typed into a chat or a shell.
7. **One source of truth for the schema.** Generate the MCP tool schemas from the server DTOs so the MCP can never lag the API, and add a berth.json field for every proxy and service setting.
8. **UI for what only exists in the API.** `autoDeploy`, `watchPaths` and `requestHeaders` have no panel controls yet.
9. **Multi-server concerns.**
   - Place a service on a server, and move it, from the panel; keep the proxy on each server pointing only at local replicas, with an optional upstream to another server.
   - One DNS and certificate view across servers (which A record should point where, which hosts have a valid certificate).
   - Per-server build concurrency and disk pressure alerts: a 40 GB disk fills fast with large images; prune old images on a schedule.
   - Health that crosses servers: a probe from one server to a service on another, with latency, so an "up/down" page can be built in the panel itself rather than in each app.
10. **Safer self-update.** Say clearly that the panel will drop for a minute and that services keep running (the panel's toast now does), and keep the last good agent so a bad update can roll back.
11. **Agent logging.** Log each reconcile step with a request id, duration and result, so "why is my domain not live" is answered from the journal in seconds.

## Operating notes

- A static site image can be tiny; keep API images lean (large images dominate build time).
- DNS for anything that carries sensitive data should stay DNS-only (no third-party proxy); marketing pages can sit on a CDN.
- Turn on the origin lock only after the proxy header is live, or the apps lock out their own clients.
