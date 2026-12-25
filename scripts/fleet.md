# Three-server releases

Use Node 26 on a trusted release host with access to the panel and each origin over HTTPS. Keep the panel on its own host. Restrict its management routes and published UI port to the VPN, and restrict agent access to enrolled hosts. The Compose networks isolate containers. They do not configure the host firewall or VPN.

## Prepare the panel and agents

- Set a strong, URL-safe `POSTGRES_PASSWORD` in the panel environment. The installer generates one. On an existing database use the actual password.
- Complete setup and enroll each operator in two-factor authentication first. Store recovery codes offline and test a second owner login. Set `BERTH_REQUIRE_MFA=true` in the panel environment and recreate the server. Browser sessions without a verified second factor are rejected, including SSO sessions. API tokens remain independent. Review their scopes and revoke unused credentials.
- Mandatory mode blocks first setup, accepting invitations and disabling two-factor authentication. For enrollment or recovery, restrict access to the operator, temporarily disable the policy and recreate the server. Restore the policy after enrollment and verify sign-in.
- Upgrade the local agent alongside Compose. The agent connects Caddy to `berth-panel` when it exists. Check the panel domain before closing the management session.
- In each agent's `/etc/berth/agent.env`, set `BERTH_TRUSTED_PROXIES` to the comma-separated source CIDRs of the load balancers, for example `192.0.2.10/32,192.0.2.11/32`. Leave it unset for direct traffic. Have the balancers sanitize incoming forwarding headers. Restart the agent and verify the client address at each origin.
- New service and release containers use no-new-privileges and drop NET_RAW, MKNOD and AUDIT_WRITE. If necessary the host operator can list exact service IDs in `BERTH_SANDBOX_EXCEPTIONS` in the agent environment. Restart the agent and redeploy to change existing containers.

## Prepare the services

Create three image services using the same repository and immutable version tag, one per host. Set each container port and set the service variable `BERTH_HEALTH_PATH=/ready`. Return HTTP 2xx only when ready, without redirects. Probes go directly to the container. Keep the endpoint free of secrets. Test it from the origin and through each host's own domain. Without a path the agent checks five seconds of continuous uptime only.

Allow capacity for a second set of replicas during rollout. Persistent volumes, recreate mode and directly published ports require stopping the previous instance first. The release hook runs once per service deployment, including a rollback deployment. Make migrations idempotent and compatible with both versions. A container rollback cannot undo data changes.

## Release

Set `BERTH_URL` to the panel origin. Supply `BERTH_TOKEN` from a secret store with deploy scope. Set `BERTH_TARGETS` to a JSON array using real service IDs and independent origin URLs. For example

```json
[
  {"id":"service-a","health":"https://api-a.example.org/ready"},
  {"id":"service-b","health":"https://api-b.example.org/ready"},
  {"id":"service-c","health":"https://api-c.example.org/ready"}
]
```

Run `node scripts/fleet.mts release v1.2.3`. Enforce immutable registry tags and a single release job at a time. The script checks deployment history and probes each origin during the soak period (`BERTH_SOAK_SECONDS`, default 60). It stops on failure and tries to restore touched hosts in reverse order. A lost process cannot run rollback. If interrupted or rollback fails, inspect the panel deployment history and actual image IDs before resuming. This script does not drain load balancers or verify registry digests across machines.

## Independent alert

On a separate monitoring host schedule `node scripts/fleet.mts monitor` every minute with `BERTH_URL` and an HTTPS `BERTH_ALERT_URL` that accepts a JSON object with a `text` field. No panel token is needed. The monitor checks the public branding API and exits unsuccessfully on failure even when notification succeeds. Alert on missed scheduler runs separately. Test delivery with a staging outage before relying on it.
