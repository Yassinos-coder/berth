# GitHub deploys

## How it works

Berth registers its own GitHub App on your account through a one-click flow. When you push, GitHub sends a signed webhook to your panel. Berth verifies the signature, queues a deployment, and tells the agent to build and release it.

The agent clones the repository with a short-lived access token, builds the image, and starts it with a health-checked cutover.

## Build settings

By default Berth builds with your `Dockerfile`, or [Railpack](https://railpack.com) if none exists. Each service can override:

| Setting | Purpose |
| --- | --- |
| Root directory | Build a subfolder, useful for monorepos |
| Build command | Overrides the build step Railpack detects |
| Start command | Overrides the start command Railpack detects |
| Target platform | `linux/amd64` or `linux/arm64` |

## Railpack builds

- Only `VITE_*` and `RAILPACK_*` variables are available while building. Their values are passed as build secrets. Use `RAILPACK_*` to configure Railpack, for example `RAILPACK_NODE_VERSION`.
- Railpack reads the Node version from `engines.node`, `.nvmrc` or `.node-version`. It installs only releases that are at least 14 days old, so a brand-new release arrives two weeks late.
- Servers whose Docker uses the classic `overlay2` store get one extra container, `buildx_buildkit_berth-railpack0`, which runs the builds. Docker's own builder is used where the containerd image store is enabled.
- A service set to the old Nixpacks builder keeps using it on servers that have Nixpacks. New installs do not include Nixpacks, so switch such a service to Auto before moving it to a new server.

### Upgrading from Nixpacks

Run `berth-update` **twice** on the panel server first: the first run still uses the previous updater, which does not install Railpack. Then run the agent installer again on each remote server. Services set to Auto without a `Dockerfile` use Railpack from their next build. If that build or its health check fails, the previous version keeps running; check any `nixpacks.toml`, which Railpack does not read.

## Live logs and progress

The build log streams as it runs. The deploy stepper shows **Clone, Build, Start, Health** so you can see where a failure happened. A failed deploy keeps the reason, with credentials removed.

## Rollback

Open **Deployments**, choose a previous successful deployment and roll back. From the CLI: `berth rollback <deploymentId>`.

Rollback rebuilds the **exact commit** of that deployment. If the commit can no longer be fetched, the deploy fails and the running version keeps serving. The next push, or a manual redeploy, goes back to the branch head.

## Pull request previews

Turn on previews for a service and every pull request from the same repository gets a temporary copy. The copy is deleted when the pull request closes. Pull requests from forks are ignored. The GitHub App must be subscribed to the pull request event.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Pushes do not deploy | The GitHub App is installed on the repository, and the webhook shows recent deliveries without errors. |
| Build fails | Read the build log. Try the same build locally with Docker or Railpack. |
| Container never becomes healthy | Confirm the port matches the one your app listens on, and that the health check path returns success. |
