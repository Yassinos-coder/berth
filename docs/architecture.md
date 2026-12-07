# Berth — Architecture

## Topology (self-hosted, per customer VPS)

```
Customer's VPS (where they ran the install)
├── berth-agent   (Rust, native/systemd, root)   ← Docker, cgroups, reverse proxy
├── berth-server  (NestJS API, container)
├── berth-ui      (React + Vite UI, container)
├── postgres      (container)                     ← panel's source of truth
└── docker        ← runs the customer's deployed services (berths)

Additional servers:
Another VPS ── berth-agent only ──► dials back to panel over WebSocket/mTLS
```

Agents **dial out** to the panel (sidesteps NAT/firewalls). The panel holds a live handle per agent and pushes commands down it.

## Why native agent + containerized panel

- **Agent** needs privileged host access (Docker socket, cgroups, Caddy) → **native**, root, systemd.
- **Panel + Postgres** never touch the host; they delegate every privileged op to the agent → **containers**, for atomic upgrades (`docker pull` + restart). The access concern that motivates "native" simply doesn't apply to powerless components.

## Core abstraction: `ServiceSpec`

Every deployable thing is one spec. Every menu item is a pre-filled spec.

```typescript
interface ServiceSpec {
  id: string;
  name: string;
  serverId: string;                    // which agent runs it
  source: ServiceSource;
  env: EnvVar[];                       // secrets encrypted at rest
  ports: PortMapping[];
  volumes: VolumeMount[];
  resources: ResourceLimits;
  healthCheck?: HealthCheck;
  restartPolicy: 'no' | 'on-failure' | 'always' | 'unless-stopped';
  replicas: number;                    // 1 for v1
}

type ServiceSource =
  | { kind: 'image'; image: string; tag: string }
  | { kind: 'git'; repo: string; branch: string; build: BuildConfig };

interface BuildConfig {
  builder: 'auto' | 'railpack' | 'nixpacks' | 'dockerfile';
  dockerfilePath?: string;
  buildArgs?: Record<string, string>;
  rootDirectory?: string;              // monorepo support
}

interface ResourceLimits {
  cpuCores: number;                    // Docker --cpus
  memoryMb: number;                    // Docker --memory
  cpuShares?: number;                  // Docker --cpu-shares → "priority"
  pidsLimit?: number;
}

interface PortMapping { containerPort: number; domain?: string; public: boolean }
interface VolumeMount { name: string; mountPath: string }
interface EnvVar { key: string; value: string; isSecret: boolean }
```

Menu item → spec mapping: Docker Image = `image` source · Database = image + volume + generated creds (template) · GitHub Repo = `git` source + build · Bucket = minio image + volume (template) · Template = spec factory (maybe multi-container) · Empty = blank · Function = deferred.

## Protocol (declarative reconciliation)

```typescript
type PanelToAgent =
  | { type: 'Reconcile'; services: ServiceSpec[] }   // desired state
  | { type: 'RemoveService'; serviceId: string }
  | { type: 'StreamLogs'; serviceId: string; follow: boolean }
  | { type: 'GetMetrics'; serviceId?: string };

type AgentToPanel =
  | { type: 'Enrolled'; agentId: string; serverSpecs: ServerSpecs }
  | { type: 'ServiceStatus'; serviceId: string; state: ServiceState; containerId?: string }
  | { type: 'BuildProgress'; serviceId: string; stage: string; logChunk: string }
  | { type: 'LogChunk'; serviceId: string; line: string; ts: number }
  | { type: 'Metrics'; serviceId: string; cpuPct: number; memMb: number }
  | { type: 'ReconcileResult'; applied: string[]; failed: FailedApply[] };

type ServiceState = 'building' | 'starting' | 'running' | 'unhealthy' | 'stopped' | 'crashed';
```

Agent reconcile loop:

```
on Reconcile(desired):
    actual = docker.list_containers(label berth.service_id)
    for spec in desired:
        if not running OR spec_hash changed:
            build if git-source → start new container → healthcheck → swap → stop old
    for container in actual not in desired:
        stop + remove
    report ServiceStatus for each
```

Containers labeled `berth.service_id` + `berth.spec_hash`. Unlabeled containers are never touched.

## Enrollment

1. User clicks "Add Server" → panel mints one-time, short-TTL bootstrap token.
2. UI shows `curl -fsSL https://yassinos-coder.github.io/berth/agent-install.sh | BERTH_BOOTSTRAP=xxx sudo bash`.
3. Script installs agent binary + systemd unit.
4. Agent dials panel, presents bootstrap token.
5. Panel verifies → issues long-lived client cert + agent ID. Token burned.
6. All future connections use the cert (mTLS). Cert is revocable to kill a compromised server.

## Deploy loop

```
GitHub push → webhook to Nest (verify HMAC) → which app/agent?
  → Nest sends Reconcile with updated spec down the agent channel (+ short-lived scoped deploy token, NOT the raw GitHub PAT)
  → agent: clone → Dockerfile else Railpack → build (stream logs) → start new container with cpu/mem/priority
  → healthcheck passes → stop old container (zero-downtime) → ServiceStatus(running)
  → Nest records deployment history
```

## Config as code (`berth.json`)

`packages/config` (`@berth/config`) is the one definition of the file, shared by the panel, the UI and the CLI: a Zod schema (also emitted as JSON Schema and published at `/schema/v1.json` on GitHub Pages), the parser, dotted-path field access, the override diff and the exporter.

- A `ConfigStack` row is one file: repo + branch + path (or a pasted document with no repo), in `single` or `multi` mode. Services link to it with `configStackId`, `configKey` (null in single mode), `configSnapshot` (the file entry as last read) and `configOverrides`.
- **Overrides:** after any panel edit, `configOverrides = diff(snapshot, actual)` over the paths the file manages. When a new file version is applied, overridden paths keep the panel value; everything else follows the file. Env keys and domains the file stops declaring are removed unless overridden.
- **Push:** the webhook reads the file at the pushed sha (`ConfigSyncService.syncForPush`) before queuing builds. An invalid file fails the deployment (`Deployment.configError`) and nothing is built. New keys in a multi file create services; removed keys keep running, unmanaged.
- **Redeploy** re-reads the file at the branch head first; a GitHub outage does not block it.
- Variable references (<code v-pre>${{ svc.VAR }}</code>) are not resolved here: they stay in env values and the reconcile-time `EnvReferenceResolver` resolves them per server by service name, which is why a stack's services share one server and are named after their keys.
- Module wiring: `ConfigAsCodeModule` never imports `ServicesModule`; it creates services through `ModuleRef` to avoid a cycle (services → sync → creator → services).

## Security model

- Agent identity = revocable client cert (mTLS). Bootstrap tokens are single-use + short-lived.
- Secrets: envelope encryption in Postgres (per-secret data key wrapped by master key). Decrypted only when sent to agent.
- Agent gets short-lived scoped tokens for git clone — never raw GitHub credentials. Blast-radius control.
- Panel is unprivileged; only the native agent has host power.

## Production-readiness expectations

The system is intentionally built as a self-hosted platform, so operational correctness matters as much as code quality. The project should be treated as a critical infrastructure tool, not a simple demo app.

Before a major release, the platform should prove:
- agent certificate renewal and revocation work without manual cleanup
- deploy rollback remains safe and fast when a new image fails healthchecks
- a panel or agent update can be completed with known rollback steps
- secrets rotate without downtime and are logged only as metadata, never in plain text
- failed deploys show a clear root cause and retain the last known-good service state

See [Operations](operations.md) and the [security policy](security.md) for the operational runbooks and security baseline.

## Build-first order (de-risk)

Prove the novel part first: Rust agent dials Nest over WS, runs a hardcoded `docker run hello-world`, streams output back to a `POST /servers/:id/exec`. Once command-down/logs-up round-trips, the rest (OAuth, RBAC, UI, Nixpacks, webhooks) is well-trodden work.
