# API, tokens and MCP

Berth has a REST API, personal API tokens, a browser-approved login for the CLI, and a remote MCP endpoint that AI assistants connect to by URL.

## Access levels

Every token and every connected app has one of three levels. A token never exceeds what its owner can do, so a viewer's Full access token is still read-only.

| Level | What it can do |
| --- | --- |
| Read-only | View services, logs, deployments, servers and proxy hosts |
| Deploy | Read, plus deploy, restart, roll back and edit variables |
| Full access | Everything your own role can do |

Tokens cannot create other tokens, manage sessions or two-factor settings, or manage the team. Those need a signed-in browser session.

## Personal API tokens

**Settings → Security → API tokens → Create token.** Pick a name, an access level and an expiry. The token (`brth_...`) is shown once; only a hash is stored.

```bash
curl -H "Authorization: Bearer brth_..." -H "X-Berth-Client: script" https://panel.example.com/api/services
```

The OpenAPI description is at `/api/openapi.json`, with an interactive view at `/api/docs`.

## Connect the CLI with a link

```bash
berth login --url https://panel.example.com
```

The CLI prints a link and a code and opens your browser. Sign in if needed, check what the client is asking for, choose the access level and expiry, and approve. The CLI then receives its token. The code lasts ten minutes and works once. On a server with no browser, open the printed link on any device. `--scope read|deploy|full` sets what is suggested. `berth login --url ... --token brth_...` still works for CI.

## Remote MCP

Remote MCP lets Claude, Cursor, VS Code and other assistants connect to your panel by URL, with no local install.

It needs a verified HTTPS domain for the panel (**Settings → Networking**), because assistants will not talk OAuth to a bare IP address over HTTP. Berth uses that domain as its OAuth issuer.

1. Open **Settings → Security → Connect an AI assistant** and copy the URL, `https://<your-panel>/api/mcp`.
2. Add it to your assistant. For Claude Code: `claude mcp add --transport http berth https://<your-panel>/api/mcp`.
3. The assistant opens your panel. Approve it and choose an access level. A read-only grant is never shown the tools that change things.

Approved apps appear under **Connected apps**, where revoking one signs it out at once. Access tokens last an hour and refresh quietly; a refresh token that is used twice revokes the whole connection.

If you cannot give the panel a domain, run the local server instead: `berth login`, then add `{ "command": "berth", "args": ["mcp"] }` to your assistant.

### Tools

Read-only access: `list_services`, `get_service`, `get_logs`, `get_metrics`, `list_servers`, `list_proxy_hosts`, `list_templates`, `list_environments`, `list_deployments`, `get_env` (secret values masked), `get_berth_json`, `validate_berth_json`.

Deploy or Full access adds the tools that run the platform, so an assistant can set one up from nothing:

- Services: `create_service` (from a template such as `postgres` with `templateTag`, a Docker image, or a GitHub repository), `update_service` (image and tag, build settings, resources, storage, replicas), `scale_service`, `delete_service`, `restart_service`, `redeploy_service`, `start_service`, `stop_service`, `rollback_deployment`.
- Variables: `set_env` adds, changes or removes variables without touching the others. Secret values are never returned.
- Domains: `create_proxy_host`, `update_proxy_host`, `delete_proxy_host`. A path such as `/api` routes to a different service than `/`; the path is not stripped.
- Grouping: `create_environment`, `assign_environment`.
- Servers: `enroll_server` returns the one-time install command for a new VPS. It needs Full access, because only owners and admins can add servers.

`delete_service` and `delete_proxy_host` refuse to run unless called with `confirm: true`. A token never does more than its owner's role allows.

## Security notes

- Tokens are stored as SHA-256 hashes and shown once.
- OAuth uses PKCE (S256 only), exact redirect URI matching, single-use codes valid for 60 seconds, and public clients only.
- Every request made through a token is recorded in the audit log under the token owner.
