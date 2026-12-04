# Panel HTTP redirect regression

After deploying 0.22.0, a real toggle test confirmed that HTTP access was hidden and HTTPS remained available. It also found that an HTTP request to the configured domain returned 502 because Caddy forwarded it to the now-hidden HTTP panel rather than redirecting it.

`cargo test --manifest-path apps/berth-agent/Cargo.toml redirects_plain_http_panel_requests_before_proxying --locked` reproduced the missing HTTP redirect: expected the `http` matcher, got `Null`. The fix inserts a protocol-scoped 308 response before the panel proxy and preserves the path and query.

The complete Rust suite then passed: 92 tests, 2 existing ignored tests. `cargo clippy --manifest-path apps/berth-agent/Cargo.toml --all-targets --locked -- -D warnings` passed. The formatter check reports pre-existing differences across multiple files; those are tracked separately rather than reformatted in this fix.
