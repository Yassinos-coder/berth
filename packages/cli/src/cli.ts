import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { Command } from 'commander';
import { CONFIG_FILE_NAME } from '@berth/config';
import { BerthApiClient, ConfigFileUtil, FormatUtil } from '@berth/mcp-core';
import type { LogLine, ServiceAction } from '@berth/mcp-core';
import { OpenBackup } from '@/backup/open-backup';
import { PasswordPrompt } from '@/backup/password-prompt';
import { ConfigStore } from '@/config/config-store';
import { DeviceLogin } from '@/connect/device-login';
import { ShellSession } from '@/shell/shell-session';
import { serveStdio } from '@/mcp/stdio';
import pkg from '../package.json' with { type: 'json' };

const FOLLOW_INTERVAL_MS = 2000;
const DEFAULT_LOG_LINES = 100;
const SEEN_LIMIT = 5000;

const client = () => new BerthApiClient(ConfigStore.load());

const program = new Command();
program.name('berth').description('Manage your Berth panel from the terminal').version(pkg.version);

program
  .command('login')
  .description('Connect to a panel: approve in the browser, or pass --token')
  .requiredOption('--url <url>', 'Panel URL, e.g. https://panel.example.com')
  .option('--token <token>', 'Personal API token (brth_...) instead of the browser flow')
  .option('--scope <scope>', 'Access to request: read, deploy or full', 'deploy')
  .option('--no-open', 'Print the approval link instead of opening a browser')
  .action(async (options: { url: string; token?: string; scope: string; open: boolean }) => {
    const url = FormatUtil.normalizeUrl(options.url);
    let token = options.token?.trim();

    if (!token) {
      if (!['read', 'deploy', 'full'].includes(options.scope)) throw new Error('--scope must be read, deploy or full');
      const login = new DeviceLogin(url);
      const start = await login.start(`berth CLI on ${hostname()}`, options.scope as 'read' | 'deploy' | 'full');
      const link = login.verifyUrl(start);
      console.log(`Approve this login in your browser:\n\n  ${link}\n\nCode: ${start.userCode}`);
      if (options.open) DeviceLogin.openBrowser(link);
      console.log('\nWaiting for approval...');
      token = (await login.wait(start)).token;
    }

    const config = { url, token };
    const services = await new BerthApiClient(config).listServices();
    ConfigStore.save(config);
    console.log(`Logged in to ${config.url} (${services.length} services). Saved to ${ConfigStore.path()}`);
  });

program
  .command('services')
  .alias('ls')
  .description('List services')
  .action(async () => {
    const services = await client().listServices();
    if (services.length === 0) return console.log('No services yet.');
    console.log(
      FormatUtil.table(
        ['NAME', 'STATE', 'SERVER', 'SOURCE', 'DOMAIN'],
        services.map((service) => [
          service.name,
          service.state,
          service.serverName,
          service.source.kind === 'git'
            ? `${service.source.repo}@${service.source.branch}`
            : `${service.source.image}:${service.source.tag}`,
          service.domain ?? '',
        ]),
      ),
    );
  });

const ACTIONS: { name: ServiceAction; description: string }[] = [
  { name: 'redeploy', description: 'Rebuild and redeploy a service' },
  { name: 'restart', description: 'Restart a service' },
  { name: 'start', description: 'Start a stopped service' },
  { name: 'stop', description: 'Stop a running service' },
];

for (const action of ACTIONS) {
  program
    .command(`${action.name === 'redeploy' ? 'deploy' : action.name} <service>`)
    .description(action.description)
    .action(async (reference: string) => {
      const api = client();
      const service = await api.findService(reference);
      await api.serviceAction(service.id, action.name);
      console.log(`${action.name} requested for ${service.name}`);
    });
}

program
  .command('logs <service>')
  .description('Show service logs')
  .option('-b, --build', 'show build output instead of runtime logs')
  .option('-n, --lines <count>', 'number of lines to show', String(DEFAULT_LOG_LINES))
  .option('-f, --follow', 'keep streaming new lines')
  .action(async (reference: string, options: { build?: boolean; lines: string; follow?: boolean }) => {
    const api = client();
    const service = await api.findService(reference);
    const wanted = (entry: LogLine) => (options.build ? entry.stream === 'build' : entry.stream !== 'build');
    const count = Math.max(1, Number.parseInt(options.lines, 10) || DEFAULT_LOG_LINES);

    const seen = new Set<string>();
    const print = (entries: LogLine[]) => {
      for (const entry of entries) {
        if (seen.has(entry.id)) continue;
        seen.add(entry.id);
        console.log(FormatUtil.cleanLog(entry.line));
      }
      if (seen.size > SEEN_LIMIT) seen.clear();
    };

    print((await api.logs(service.id)).filter(wanted).slice(-count));
    if (!options.follow) return;
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, FOLLOW_INTERVAL_MS));
      print((await api.logs(service.id)).filter(wanted));
    }
  });

program
  .command('deployments [service]')
  .description('List recent deployments')
  .action(async (reference?: string) => {
    const api = client();
    const service = reference ? await api.findService(reference) : undefined;
    const deployments = await api.deployments(service?.id);
    if (deployments.length === 0) return console.log('No deployments.');
    console.log(
      FormatUtil.table(
        ['ID', 'SERVICE', 'STATUS', 'TRIGGER', 'COMMIT', 'CREATED'],
        deployments.map((deployment) => [
          deployment.id,
          deployment.serviceName ?? deployment.serviceId,
          deployment.status,
          deployment.trigger ?? '',
          deployment.commitSha?.slice(0, 7) ?? '',
          deployment.createdAt,
        ]),
      ),
    );
  });

program
  .command('rollback <deploymentId>')
  .description('Roll back to a previous deployment')
  .action(async (deploymentId: string) => {
    await client().rollback(deploymentId);
    console.log(`Rollback to ${deploymentId} requested`);
  });

const env = program.command('env').description('Read and change service variables');

env
  .command('get <service>')
  .description('Print variables (secrets are masked unless --reveal)')
  .option('--reveal', 'show secret values')
  .action(async (reference: string, options: { reveal?: boolean }) => {
    const api = client();
    const service = await api.findService(reference);
    const entries = await api.env(service.id);
    for (const entry of options.reveal ? entries : FormatUtil.maskSecrets(entries)) {
      console.log(`${entry.key}=${entry.value}`);
    }
  });

env
  .command('set <service> <assignments...>')
  .description('Set KEY=value pairs (redeploy to apply)')
  .option('--secret', 'store the values as secrets')
  .action(async (reference: string, assignments: string[], options: { secret?: boolean }) => {
    const api = client();
    const service = await api.findService(reference);
    const current = await api.env(service.id);
    const merged = new Map(current.map((entry) => [entry.key, entry]));
    for (const assignment of assignments) {
      const { key, value } = FormatUtil.parseAssignment(assignment);
      merged.set(key, { key, value, isSecret: options.secret ?? merged.get(key)?.isSecret ?? false });
    }
    await api.setEnv(service.id, [...merged.values()]);
    console.log(`Updated ${assignments.length} variable(s) on ${service.name}. Redeploy to apply.`);
  });

env
  .command('unset <service> <keys...>')
  .description('Remove variables (redeploy to apply)')
  .action(async (reference: string, keys: string[]) => {
    const api = client();
    const service = await api.findService(reference);
    const remaining = (await api.env(service.id)).filter((entry) => !keys.includes(entry.key));
    await api.setEnv(service.id, remaining);
    console.log(`Removed ${keys.length} variable(s) from ${service.name}. Redeploy to apply.`);
  });

program
  .command('shell <service>')
  .description('Open an interactive shell in a running service')
  .action(async (reference: string) => {
    const config = ConfigStore.load();
    const service = await new BerthApiClient(config).findService(reference);
    await ShellSession.open(config, service.id);
  });

program
  .command('init [service]')
  .description(`Write a ${CONFIG_FILE_NAME}: a service's current settings, or a starter file`)
  .option('-o, --out <file>', 'file to write', CONFIG_FILE_NAME)
  .option('--stdout', 'print instead of writing a file')
  .option('--force', 'overwrite an existing file')
  .action(async (reference: string | undefined, options: { out: string; stdout?: boolean; force?: boolean }) => {
    let text = ConfigFileUtil.starter();
    if (reference) {
      const api = client();
      const service = await api.findService(reference);
      text = (await api.exportConfig(service.id)).text;
    }
    if (options.stdout) return void process.stdout.write(text);
    if (existsSync(options.out) && !options.force) {
      throw new Error(`${options.out} already exists. Use --force to overwrite it, or --stdout to print.`);
    }
    writeFileSync(options.out, text);
    console.log(`Wrote ${options.out}. Commit it, then link the service in Berth (Settings > Config as code).`);
  });

program
  .command('validate [file]')
  .description(`Check a ${CONFIG_FILE_NAME} against the schema, offline`)
  .action((file: string = CONFIG_FILE_NAME) => {
    if (!existsSync(file)) throw new Error(`${file} not found`);
    const report = ConfigFileUtil.validate(readFileSync(file, 'utf8'), file);
    for (const line of report.lines) console.log(line);
    if (!report.ok) process.exitCode = 1;
  });

const config = program.command('config').description(`Inspect and apply the ${CONFIG_FILE_NAME} a service follows`);

config
  .command('status <service>')
  .description('Show the file a service follows and the settings changed in Berth')
  .action(async (reference: string) => {
    const api = client();
    const service = await api.findService(reference);
    for (const line of ConfigFileUtil.statusLines(service.name, await api.configStatus(service.id))) console.log(line);
  });

config
  .command('sync <service>')
  .description('Re-read the file now (branch head, or --file for a pasted stack) and apply it')
  .option('--file <file>', 'local file to apply to a stack that does not follow a repository')
  .action(async (reference: string, options: { file?: string }) => {
    const api = client();
    const service = await api.findService(reference);
    const status = await api.configStatus(service.id);
    if (!status.linked || !status.stack) throw new Error(`${service.name} is not linked to a ${CONFIG_FILE_NAME}`);
    const document = options.file ? readFileSync(options.file, 'utf8') : undefined;
    const result = await api.syncConfigStack(status.stack.id, document);
    for (const failure of result.failed) console.error(`failed: ${failure.serviceId}: ${failure.message}`);
    console.log(`${result.stack.path} applied${result.created.length > 0 ? `, ${result.created.length} service(s) created` : ''}.`);
    if (result.failed.length > 0) process.exitCode = 1;
  });

config
  .command('revert <service> [paths...]')
  .description('Drop Berth overrides so the file values apply again (all of them without paths)')
  .action(async (reference: string, paths: string[]) => {
    const api = client();
    const service = await api.findService(reference);
    const status = await api.revertConfig(service.id, paths.length > 0 ? paths : undefined);
    for (const line of ConfigFileUtil.statusLines(service.name, status)) console.log(line);
  });

const backup = program.command('backup').description('Work with downloaded backups');

backup
  .command('open <file>')
  .description('Decrypt a downloaded .berth.tar on this computer, without the panel')
  .option('--out <path>', 'Where to write the plain dump (default: next to the file)')
  .action(async (file: string, options: { out?: string }) => {
    const password = process.env.BERTH_BACKUP_PASSWORD ?? (await PasswordPrompt.ask('Backup password: '));
    console.log(`Wrote ${await OpenBackup.run(file, password, options.out)}`);
  });

program
  .command('mcp')
  .description('Run an MCP server over stdio for AI assistants')
  .action(async () => {
    await serveStdio(client());
  });

program.parseAsync().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
