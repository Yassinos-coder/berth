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

    this.read(server, 'list_templates', 'List the service templates (databases, buckets, apps) that create_service can start from.', {}, async () =>
      this.api.listTemplates(),
    );

    this.read(server, 'list_environments', 'List environments, the groups services can be assigned to.', {}, async () =>
      this.api.listEnvironments(),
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

    this.registerManagement(server);
  }

  /** Everything needed to build and run a platform from nothing: services, variables, domains, environments, servers. */
  private registerManagement(server: McpServer): void {
    const resources = z.object({
      cpuCores: z.number().positive().optional(),
      memoryMb: z.number().int().min(16).optional(),
      cpuShares: z.number().int().min(2).optional(),
    });

    this.write(
      server,
      'create_service',
      'Create a service: a database or app from a template (see list_templates), a Docker image, or a GitHub repository. It deploys right away. Env vars given here are plain unless listed in secretEnv.',
      {
        name: z.string().min(1),
        server: z.string().describe('Server name or id (see list_servers)'),
        kind: z.enum(['git', 'image', 'database', 'bucket']),
        template: z.string().optional().describe('Template id, e.g. postgres, redis'),
        templateTag: z.string().optional().describe('Image tag for a database template, e.g. 18-alpine. Defaults to the template tag.'),
        source: z
          .object({
            kind: z.enum(['git', 'image']),
            image: z.string().optional(),
            tag: z.string().optional(),
            repo: z.string().optional().describe('owner/name'),
            branch: z.string().optional(),
            build: z
              .object({
                builder: z.enum(['auto', 'railpack', 'nixpacks', 'dockerfile']),
                dockerfilePath: z.string().optional(),
                rootDirectory: z.string().optional(),
                buildCommand: z.string().optional(),
                startCommand: z.string().optional(),
              })
              .optional(),
          })
          .optional(),
        containerPort: z.number().int().min(1).max(65535).optional(),
        publicNetworking: z.boolean().optional(),
        environment: z.string().optional().describe('Environment id (see list_environments)'),
        env: z.record(z.string(), z.string()).optional(),
        secretEnv: z.array(z.string()).optional().describe('Keys of env that are secrets'),
        resources: resources.optional().describe('Defaults to 0.5 CPU and 512 MB'),
        diskGb: z.number().int().min(1).max(2048).optional(),
        volumePath: z.string().optional(),
        replicas: z.number().int().min(1).max(32).optional(),
        command: z.array(z.string()).optional(),
        deployStrategy: z.enum(['rolling', 'recreate']).optional(),
        username: z.string().optional(),
        password: z.string().min(8).optional(),
      },
      WRITES,
      async ({ server: serverRef, env, secretEnv, resources: limits, environment, ...rest }) => {
        const target = await this.api.findServer(serverRef);
        const secrets = new Set(secretEnv ?? []);
        return this.api.createService({
          ...rest,
          serverId: target.id,
          environmentId: environment,
          resources: { cpuCores: 0.5, memoryMb: 512, ...limits },
          ...(env
            ? { env: Object.entries(env).map(([key, value]) => ({ key, value, isSecret: secrets.has(key) })) }
            : {}),
        });
      },
    );

    this.write(
      server,
      'update_service',
      'Change a service: name, image and tag (image services), build settings (git services), resources, storage, replicas, deploy strategy. Most changes need a redeploy_service to take effect. A database major version change needs a dump and restore, not only a new tag.',
      {
        service: z.string().describe('Service name or id'),
        name: z.string().min(1).optional(),
        image: z.string().optional(),
        tag: z.string().optional(),
        builder: z.enum(['auto', 'railpack', 'nixpacks', 'dockerfile']).optional(),
        dockerfilePath: z.string().optional(),
        rootDirectory: z.string().optional(),
        buildCommand: z.string().optional(),
        startCommand: z.string().optional(),
        releaseCommand: z.string().optional(),
        previewsEnabled: z.boolean().optional(),
        alertsMuted: z.boolean().optional(),
        deployStrategy: z.enum(['rolling', 'recreate']).optional(),
        autoRollback: z.boolean().optional(),
        autoDeploy: z.boolean().optional().describe('Redeploy on every push to the branch. Turn off for databases and anything that should only change on request.'),
        watchPaths: z.array(z.string()).optional().describe('Only redeploy on a push that changes a file under one of these paths, e.g. ["apps/server/", "packages/"]. Empty means any change.'),
        resources: resources.optional(),
        volumePath: z.string().optional(),
        diskGb: z.number().int().min(1).max(2048).optional(),
        replicas: z.number().int().min(1).max(32).optional(),
      },
      WRITES,
      async ({ service, ...changes }) => this.api.updateService((await this.api.findService(service)).id, changes),
    );

    this.write(
      server,
      'delete_service',
      'Delete a service and stop its containers. Its data volume may be lost. Pass confirm: true.',
      { service: z.string(), confirm: z.boolean().optional() },
      DISRUPTIVE,
      async ({ service, confirm }) => {
        if (confirm !== true) throw new Error('Deleting is permanent. Call again with confirm: true.');
        const target = await this.api.findService(service);
        await this.api.deleteService(target.id);
        return `deleted ${target.name}`;
      },
    );

    this.write(
      server,
      'set_env',
      'Add, change or remove environment variables on a service without touching the others. Redeploy to apply. Secret values are never returned.',
      {
        service: z.string(),
        set: z.record(z.string(), z.string()).optional().describe('KEY: value pairs to add or overwrite'),
        secret: z.array(z.string()).optional().describe('Keys in set that are secrets'),
        unset: z.array(z.string()).optional().describe('Keys to remove'),
      },
      WRITES,
      async ({ service, set, secret, unset }) => {
        const target = await this.api.findService(service);
        const removed = new Set(unset ?? []);
        const secrets = new Set(secret ?? []);
        const next = (await this.api.env(target.id)).filter((entry) => !removed.has(entry.key));
        for (const [key, value] of Object.entries(set ?? {})) {
          const index = next.findIndex((entry) => entry.key === key);
          const entry = { key, value, isSecret: secrets.has(key) || (index >= 0 && next[index]!.isSecret) };
          if (index >= 0) next[index] = entry;
          else next.push(entry);
        }
        return FormatUtil.maskSecrets(await this.api.setEnv(target.id, next));
      },
    );

    this.write(
      server,
      'create_proxy_host',
      'Route a domain (and optional path prefix such as /api) to a service with automatic HTTPS. The path is not stripped. Point the domain DNS at the server first.',
      {
        domain: z.string(),
        path: z.string().optional().describe('Defaults to /'),
        service: z.string(),
        targetPort: z.number().int().min(1).max(65535),
        ssl: z.boolean().optional(),
        forceHttps: z.boolean().optional(),
        requestHeaders: z.record(z.string(), z.string()).optional().describe('Headers added to every forwarded request, e.g. an origin secret'),
      },
      WRITES,
      async ({ service, ...host }) => this.api.createProxyHost({ ...host, serviceId: (await this.api.findService(service)).id }),
    );

    this.write(
      server,
      'update_proxy_host',
      'Change a proxy host, found by its current domain and path.',
      {
        domain: z.string(),
        path: z.string().optional().describe('Current path, defaults to /'),
        newDomain: z.string().optional(),
        newPath: z.string().optional(),
        service: z.string().optional(),
        targetPort: z.number().int().min(1).max(65535).optional(),
        ssl: z.boolean().optional(),
        forceHttps: z.boolean().optional(),
        requestHeaders: z.record(z.string(), z.string()).optional().describe('Replaces all request headers; send {} to clear'),
      },
      WRITES,
      async ({ domain, path, newDomain, newPath, service, ...changes }) => {
        const host = await this.api.findProxyHost(domain, path);
        return this.api.updateProxyHost(host.id, {
          ...changes,
          ...(newDomain ? { domain: newDomain } : {}),
          ...(newPath ? { path: newPath } : {}),
          ...(service ? { serviceId: (await this.api.findService(service)).id } : {}),
        });
      },
    );

    this.write(
      server,
      'delete_proxy_host',
      'Remove a domain route. Pass confirm: true.',
      { domain: z.string(), path: z.string().optional(), confirm: z.boolean().optional() },
      DISRUPTIVE,
      async ({ domain, path, confirm }) => {
        if (confirm !== true) throw new Error('Removing a route takes the domain offline. Call again with confirm: true.');
        const host = await this.api.findProxyHost(domain, path);
        await this.api.deleteProxyHost(host.id);
        return `removed ${host.domain}${host.path && host.path !== '/' ? host.path : ''}`;
      },
    );

    this.write(
      server,
      'scale_service',
      'Set how many replicas a service runs.',
      { service: z.string(), replicas: z.number().int().min(1).max(32) },
      WRITES,
      async ({ service, replicas }) => this.api.scaleService((await this.api.findService(service)).id, { replicas }),
    );

    this.write(
      server,
      'create_environment',
      'Create an environment (a group of services such as production or staging).',
      { name: z.string().min(1).max(80), isProduction: z.boolean().optional(), preview: z.boolean().optional() },
      WRITES,
      async (environment) => this.api.createEnvironment(environment),
    );

    this.write(
      server,
      'assign_environment',
      'Put a service in an environment, or pass no environment to clear it.',
      { service: z.string(), environment: z.string().optional().describe('Environment id') },
      WRITES,
      async ({ service, environment }) =>
        this.api.assignEnvironment((await this.api.findService(service)).id, environment ?? null),
    );

    this.admin(
      server,
      'enroll_server',
      'Register a new server. Returns a one-time install command to run as root on the VPS. Needs a full grant.',
      { name: z.string().min(2).max(63), storageBudgetGb: z.number().int().min(5).max(65536).optional() },
      async ({ name, storageBudgetGb }) => this.api.enrollServer(name, storageBudgetGb),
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

  /** Owner or admin only: the API rejects anything below that, so a deploy grant does not even see the tool. */
  private admin<Shape extends z.ZodRawShape>(
    server: McpServer,
    name: string,
    description: string,
    inputSchema: Shape,
    handler: (args: z.infer<z.ZodObject<Shape>>) => Promise<unknown>,
  ): void {
    if (this.scope !== 'full') return;
    this.registerLoose(server, name, { description, inputSchema, annotations: WRITES }, handler);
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
