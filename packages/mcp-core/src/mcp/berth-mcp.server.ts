import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { BerthApiClient } from '../api/berth-api.client.js';
import type { McpScope, ServiceAction } from '../interfaces.js';
import { ConfigFileUtil } from '../utils/config-file.util.js';
import { FormatUtil } from '../utils/format.util.js';

const DEFAULT_LOG_LINES = 100;
const MAX_LOG_LINES = 500;

const asText = (value: unknown) => ({
  content: [
    { type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) },
  ],
});

const asError = (error: unknown) => ({
  isError: true,
  content: [{ type: 'text' as const, text: error instanceof Error ? error.message : String(error) }],
});

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const WRITES = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;
const DISRUPTIVE = { readOnlyHint: false, destructiveHint: true, openWorldHint: false } as const;

export class BerthMcpServer {
  /**
   * `scope` only decides which tools are advertised: a read-only grant never sees the
   * mutating ones. The API still enforces the role on every call.
   */
  constructor(
    private readonly api: BerthApiClient,
    private readonly scope: McpScope = 'full',
  ) {}

  register(server: McpServer): void {
    this.read(server, 'list_services', 'List every service with its state, server, source and domain.', {}, async () =>
      this.api.listServices(),
    );

    this.read(
      server,
      'get_service',
      'Show one service: state, server, source, domain and resources.',
      { service: z.string().describe('Service name or id') },
      async ({ service }) => this.api.getService((await this.api.findService(service)).id),
    );

    this.read(
      server,
      'get_logs',
      'Fetch recent log lines for a service. Use build=true for the latest build output.',
      {
        service: z.string().describe('Service name or id'),
        build: z.boolean().optional(),
        lines: z.number().int().min(1).max(MAX_LOG_LINES).optional(),
      },
      async ({ service, build, lines }) => {
        const target = await this.api.findService(service);
        const all = await this.api.logs(target.id);
        const selected = all.filter((entry) => (build ? entry.stream === 'build' : entry.stream !== 'build'));
        return selected
          .slice(-(lines ?? DEFAULT_LOG_LINES))
          .map((entry) => FormatUtil.cleanLog(entry.line))
          .join('\n');
      },
    );

    this.read(
      server,
      'get_metrics',
      'Recent CPU and memory samples for a service.',
      { service: z.string().describe('Service name or id') },
      async ({ service }) => this.api.metrics((await this.api.findService(service)).id),
    );

    this.read(server, 'list_servers', 'List the servers (VPS hosts) the panel manages.', {}, async () =>
      this.api.listServers(),
    );

    this.read(server, 'list_proxy_hosts', 'List domains routed to services, with HTTPS state.', {}, async () =>
      this.api.listProxyHosts(),
    );

    this.read(
      server,
      'validate_berth_json',
      'Check berth.json text against the Berth config schema. Returns errors and warnings with the setting path. Runs offline.',
      { text: z.string().max(262_144).describe('The berth.json file content') },
      async ({ text }) => ConfigFileUtil.validate(text).lines.join('\n'),
    );

    this.read(
      server,
      'get_berth_json',
      'Show which berth.json a service follows, the settings changed in Berth over the file (overrides), and the file text matching the service as it runs now.',
      { service: z.string().describe('Service name or id') },
      async ({ service }) => {
        const target = await this.api.findService(service);
        const [status, exported] = await Promise.all([this.api.configStatus(target.id), this.api.exportConfig(target.id)]);
        return [...ConfigFileUtil.statusLines(target.name, status), '', exported.text].join('\n');
      },
    );

    this.read(
      server,
      'list_deployments',
      'List recent deployments, optionally for one service.',
      { service: z.string().optional() },
      async ({ service }) => {
        const target = service ? await this.api.findService(service) : undefined;
        return this.api.deployments(target?.id);
      },
    );

    this.read(
      server,
      'get_env',
      "List a service's environment variables. Secret values are masked. Needs a deploy or full grant.",
      { service: z.string() },
      async ({ service }) => {
        const target = await this.api.findService(service);
        return FormatUtil.maskSecrets(await this.api.env(target.id));
      },
    );

    this.registerAction(server, 'restart_service', 'restart', 'Restart a service.', DISRUPTIVE);
    this.registerAction(server, 'redeploy_service', 'redeploy', 'Rebuild and redeploy a service.', DISRUPTIVE);
    this.registerAction(server, 'start_service', 'start', 'Start a stopped service.', WRITES);
    this.registerAction(server, 'stop_service', 'stop', 'Stop a running service.', DISRUPTIVE);

    this.write(
      server,
      'rollback_deployment',
      'Roll a service back to a previous deployment by deployment id.',
      { deploymentId: z.string() },
      DISRUPTIVE,
      async ({ deploymentId }) => this.api.rollback(deploymentId),
    );
  }

  private read<Shape extends z.ZodRawShape>(
    server: McpServer,
    name: string,
    description: string,
    inputSchema: Shape,
    handler: (args: z.infer<z.ZodObject<Shape>>) => Promise<unknown>,
  ): void {
    this.registerLoose(server, name, { description, inputSchema, annotations: READ_ONLY }, handler);
  }

  private write<Shape extends z.ZodRawShape>(
    server: McpServer,
    name: string,
    description: string,
    inputSchema: Shape,
    annotations: typeof WRITES | typeof DISRUPTIVE,
    handler: (args: z.infer<z.ZodObject<Shape>>) => Promise<unknown>,
  ): void {
    if (this.scope === 'read') return;
    this.registerLoose(server, name, { description, inputSchema, annotations }, handler);
  }

  // The SDK's per-tool generics do not compose with a shared helper; the zod shape is still validated by the SDK.
  private registerLoose(
    server: McpServer,
    name: string,
    config: unknown,
    handler: (args: never) => Promise<unknown>,
  ): void {
    server.registerTool(name, config as never, (async (args: never) => this.run(() => handler(args))) as never);
  }

  private registerAction(
    server: McpServer,
    tool: string,
    action: ServiceAction,
    description: string,
    annotations: typeof WRITES | typeof DISRUPTIVE,
  ): void {
    this.write(
      server,
      tool,
      description,
      { service: z.string().describe('Service name or id') },
      annotations,
      async ({ service }) => {
        const target = await this.api.findService(service);
        await this.api.serviceAction(target.id, action);
        return `${action} requested for ${target.name}`;
      },
    );
  }

  private async run(work: () => Promise<unknown>) {
    try {
      return asText(await work());
    } catch (error) {
      return asError(error);
    }
  }
}
