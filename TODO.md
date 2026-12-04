# TODO

## Runtime reliability

- [ ] Fix the existing Rust formatting baseline in `backup.rs`, `crash_watch.rs`, `docker.rs`, and other agent files so `cargo fmt --manifest-path apps/berth-agent/Cargo.toml --check` passes. Agent tests currently pass (92 passed, 2 existing ignored), and Clippy passes with `--all-targets -- -D warnings`.
- [ ] Update Docker memory and memory-swap limits together when increasing a service's RAM, with regression coverage. The agent currently changes only memory, so Docker rejects increases above the old swap limit; the worker stayed at 4096 MB despite a reconciled 9216 MB target until both limits were updated manually.

## Security

- [ ] Update the dependency paths that install `cross-spawn@7.0.6` to resolve the Windows command and argument injection advisories GHSA-ghv9-86vm-4v8m and GHSA-m6qr-m48x-3xhh, reported by `bun audit --audit-level high` on 2026-12-04.
- [ ] Update the dependency paths that install `effect@3.20.0` to resolve the schema regex denial-of-service advisory GHSA-7589-6fvf-x4pw, reported by `bun audit --audit-level high` on 2026-12-04.
- [ ] Update the dependency path that installs `minimatch@11.0.5` to resolve the wildcard compilation denial-of-service advisory GHSA-cf2h-pxjq-68xw, reported by `bun audit --audit-level high` on 2026-12-04.
- [ ] Update the affected Vite dependency paths to resolve the transitive Windows `launch-editor` advisory GHSA-587h-7wmj-h5pm; the 2026-12-04 audit lists Vite 8.3.8, 6.4.4, and 5.4.21.
- [ ] Reserve the panel's names on the shared `berth` network. Service names and internal domains become network aliases (`service_network_aliases` in `apps/berth-agent/src/docker.rs`), so a service called `server`, `postgres`, `redis`, `berth-ui` or `berth-caddy` also answers to the panel's own lookups. Reproduced for `server`: about half of the panel's API requests reached the other container. Fix by moving panel-internal traffic to a private network and/or rejecting reserved names in the panel and agent, including existing services.
