# Config as code (berth.json)

Put a `berth.json` in your repository and Berth reads its settings from there: build, deploy, resources, networking, storage, variables and more. Settings live next to the code, change through pull requests, and are applied at the exact commit that is deployed.

## Quick start

Create `berth.json` at the root of your repository:

```json
{
  "$schema": "https://yassinos-coder.github.io/berth/schema/v1.json",
  "build": { "builder": "auto", "buildCommand": "bun run build" },
  "deploy": { "startCommand": "bun run start", "releaseCommand": "bun run migrate", "strategy": "rolling" },
  "resources": { "cpuCores": 1, "memoryMb": 1024 },
  "networking": { "port": 3000, "domains": ["app.example.com"] },
  "env": { "NODE_ENV": "production" },
  "secrets": ["DATABASE_URL", "STRIPE_KEY"]
}
```

The `$schema` line gives you validation and autocomplete in VS Code and other editors.

Then open **New service → GitHub Repository** and pick the repository. Berth shows **berth.json detected**, fills in the form from the file, and asks for the values of the secrets it names. Deploy, and the service follows the file from then on.

You can also start from a running service: `berth init <service>` writes its current settings as a `berth.json`.

## Where Berth looks

Berth looks for `<root directory>/berth.json` first, then `berth.json` at the repository root. The file is read at the commit being deployed, so a branch and the file always match.

## What a file can set

| Group | Fields |
| --- | --- |
| `build` | `builder` (`auto`, `railpack`, `dockerfile`), `rootDirectory`, `dockerfilePath`, `buildCommand`, `targetPlatform` |
| `deploy` | `startCommand`, `releaseCommand`, `command`, `replicas`, `autoscale`, `strategy` (`rolling`, `recreate`), `stopGracePeriodSeconds`, `autoRollback` |
| `resources` | `cpuCores`, `memoryMb`, `cpuShares`, `diskGb` |
| `networking` | `port`, `public`, `domains` (`"example.com/api"` routes one path) |
| `volume` | `path`: a folder inside the container kept on a persistent volume |
| `env` | Plain variables |
| `secrets` | Names of variables whose values you set in Berth |
| `previews` | `enabled`: a preview environment per pull request |
| `alerts` | `muted` |
| `image` / `template` | Run an image (`"redis:7"`) or a Berth template (`"postgres"`) instead of building the repository |

The [JSON Schema](https://yassinos-coder.github.io/berth/schema/v1.json) has the limits for each field.

## Several services in one file

Declare a `services` map to deploy a whole stack. Each key becomes a service with that name:

```json
{
  "$schema": "https://yassinos-coder.github.io/berth/schema/v1.json",
  "services": {
    "db": { "template": "postgres", "resources": { "diskGb": 10 } },
    "cache": { "template": "redis", "resources": { "memoryMb": 256 } },
    "api": {
      "build": { "rootDirectory": "apps/api" },
      "networking": { "port": 4000, "domains": ["api.example.com"] },
      "env": {
        "DATABASE_URL": "postgres://${{ db.POSTGRES_USER }}:${{ db.POSTGRES_PASSWORD }}@${{ db.HOST }}:${{ db.PORT }}/${{ db.POSTGRES_DB }}",
        "CACHE_HOST": "${{ cache.HOST }}"
      },
      "secrets": ["JWT_SECRET"]
    },
    "web": {
      "build": { "rootDirectory": "apps/web" },
      "networking": { "port": 3000, "domains": ["example.com"] }
    }
  }
}
```

Berth lists the services before deploying. You can skip any of them and enter the secrets each one needs. Templates and images are created first, then the services that reference them. A service added to the file later is created on the next push. A service removed from the file keeps running with its current settings; delete it in Berth if you no longer need it.

A file can declare up to 30 services and be up to 256 KB.

## Variable references

A value can reference another service with <code v-pre>${{ service.VARIABLE }}</code>, <code v-pre>${{ service.HOST }}</code> or <code v-pre>${{ service.PORT }}</code> (see [Databases and templates](/guides/databases-templates)). Berth resolves references each time it sends the desired state to the agent, so a changed value reaches the services that use it on the next reconcile. References resolve between services on the same server, by service name. In a multi-service file the keys are the names, so references between them work as long as the referenced service is deployed too. Berth warns when you skip one.

## Secrets

Never put secret values in `berth.json`. List their names under `secrets`, and Berth asks for the values when you deploy. They are stored encrypted (AES-256-GCM) in the panel. A name that is listed but has no value is shown on the service's **Config as code** card and returned by `berth config status`.

## Changing settings in Berth: overrides

You can still change any setting in the panel. Berth never edits your repository, so a change made in Berth becomes an **override**:

- The override wins over the file, on this deploy and on every later push.
- The service's **Settings → Config as code** card lists each override with the file value and the current value.
- **Revert** (one setting) or **Revert all** brings back the value from the file.
- **Updated berth.json** shows the file as the service runs now, ready to copy into your repository. Once the file says the same thing, the override disappears by itself.

When you change prefilled settings before the first deploy, Berth warns that the file is not updated and offers **Copy updated berth.json**.

## When the file changes

- **Push.** Berth reads the file at the pushed commit and applies it before building. Variables and domains the file no longer declares are removed, unless you overrode them in Berth.
- **Redeploy.** Berth reads the file at the branch head first. If GitHub cannot be reached, the redeploy goes ahead with the settings already applied.
- **Invalid file.** The deployment is marked failed with the file path and the reason (for example `resources.memoryMb: Too small`), nothing is built, and the running version keeps serving.
- **Sync now** on the card (or `berth config sync <service>`) re-reads the branch head and applies it without a new build. Build settings take effect on the next deploy.

## Safety checks

Berth checks a file before it changes anything:

- Resource limits must fit on the server, like any change made in the panel.
- `volume.path` is a folder inside the container. Berth always creates a named volume, so a file cannot mount a host path.
- A domain already used by another service, or by the panel itself, is refused.
- `rootDirectory` and `dockerfilePath` must stay inside the repository.
- Template services manage their own volume, so `volume` is refused for them.

## Without a repository

**Services → Paste berth.json** deploys a pasted file. Use it for image and template services. To change them later, run `berth config sync <service> --file berth.json`.

## Linking an existing service

On a service built from GitHub, open **Settings → Config as code** and choose **Link to berth.json**. Berth reads the file at the branch head and applies it right away; build settings take effect on the next deploy. In a multi-service file, the service is matched by its name. Run `berth init <service>` first if you want the file to start from the current settings. **Unlink** stops following the file; the service keeps its current settings.

## CLI

| Command | What it does |
| --- | --- |
| `berth init [service]` | Write a `berth.json` from a service's settings, or a starter file. `--stdout` prints it, `--force` overwrites |
| `berth validate [file]` | Check a file offline against the schema. Exits with 1 if it is invalid |
| `berth config status <service>` | The file a service follows, its overrides and missing secrets |
| `berth config sync <service>` | Re-read the file and apply it (`--file` for a pasted stack) |
| `berth config revert <service> [paths...]` | Drop overrides, for example `resources.cpuCores` |

The MCP server has `validate_berth_json` and `get_berth_json` tools too.
