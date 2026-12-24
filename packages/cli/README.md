# @berth/cli

Manage a Berth panel from the terminal, and expose it to AI assistants over MCP.

## Setup

Create a personal API token in the panel (Settings → API tokens), then:

```sh
berth login --url https://panel.example.com --token berth_...
```

The login is stored in `~/.config/berth/config.json` (mode 600). `BERTH_URL` and `BERTH_TOKEN` override it.

## Commands

| Command | What it does |
| --- | --- |
| `berth ls` | List services |
| `berth deploy <service>` | Rebuild and redeploy |
| `berth restart\|start\|stop <service>` | Control a service |
| `berth logs <service> [-b] [-n 200] [-f]` | Runtime logs, `-b` for the latest build, `-f` to follow |
| `berth deployments [service]` | Recent deployments |
| `berth rollback <deploymentId>` | Roll back |
| `berth env get\|set\|unset <service> ...` | Variables (`--reveal`, `--secret`) |
| `berth shell <service>` | Interactive shell in the container |
| `berth mcp` | MCP server over stdio |

`<service>` accepts a name, an id, or any unambiguous prefix.

## Backups

`berth backup open <file>` turns a downloaded `.berth.tar` into the plain dump. It asks for the backup
password (or reads `BERTH_BACKUP_PASSWORD`) and works without the panel or the server.

## MCP

```json
{
  "mcpServers": {
    "berth": { "command": "berth", "args": ["mcp"] }
  }
}
```

Tools: read tools (`list_services`, `get_service`, `get_logs`, `get_env` with secrets masked, `list_proxy_hosts`, `list_templates` and more) and, with a Deploy or Full token, the tools that change things: `create_service`, `update_service`, `set_env`, `create_proxy_host`, `restart_service`, `redeploy_service`, `rollback_deployment` and others. Deletes need `confirm: true`. The token's panel role applies to every call. See the API, tokens and MCP guide for the full list.
