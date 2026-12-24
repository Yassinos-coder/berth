import type { Page, Route } from '@playwright/test';

export const USER = { id: 'u1', name: 'Ada Admin', email: 'ada@example.com', role: 'owner' };

export const SERVER = {
  id: 'srv1',
  name: 'edge-1',
  status: 'online',
  ip: '203.0.113.7',
  region: 'eu',
  os: 'Ubuntu 24.04',
  agentVersion: '0.14.0',
  cpuCores: 4,
  memoryMb: 8192,
  diskGb: 80,
  serviceCount: 2,
  storage: { budgetGb: 25, reservedGb: 4, allocatedGb: 6, allocatableGb: 21, freeGb: 15 },
  usage: { cpuPct: 12, memPct: 30, diskGb: 20, diskTotalGb: 80 },
  lastSeen: new Date().toISOString(),
  createdAt: new Date().toISOString(),
};

export const GIT_SERVICE = {
  id: 'svc-web',
  name: 'storefront',
  kind: 'git',
  state: 'running',
  serverId: 'srv1',
  serverName: 'edge-1',
  source: {
    kind: 'git',
    repo: 'acme/storefront',
    branch: 'main',
    build: { builder: 'auto' },
  },
  resources: { cpuCores: 1, memoryMb: 512 },
  replicas: 1,
  internalDomains: ['storefront-abc.berth.local'],
  previewsEnabled: false,
  usage: { cpuPct: 4, memPct: 20, memMb: 120 },
  createdAt: new Date().toISOString(),
};

export const DB_SERVICE = {
  ...GIT_SERVICE,
  id: 'svc-db',
  name: 'orders-db',
  kind: 'database',
  templateKind: 'postgres',
  source: { kind: 'image', image: 'postgres', tag: '16-alpine' },
};

export const TEMPLATES = [
  { id: 'tpl_postgres', name: 'PostgreSQL', description: 'Managed Postgres.', category: 'database', icon: 'Database', accent: '#3E6FB0', official: true, kind: 'postgres', app: false },
  { id: 'tpl_redis', name: 'Redis', description: 'In-memory cache.', category: 'cache', icon: 'Zap', accent: '#D64B3C', official: true, kind: 'redis', app: false },
  { id: 'tpl_n8n', name: 'n8n', description: 'Workflow automation.', category: 'app', icon: 'Workflow', accent: '#EA4B71', official: true, kind: 'n8n', app: true },
  { id: 'tpl_grafana', name: 'Grafana', description: 'Dashboards.', category: 'tooling', icon: 'LineChart', accent: '#F46800', official: true, kind: 'grafana', app: true },
];

export const LOGS = [
  { id: '1', ts: 1_000, stream: 'stdout', line: 'server listening on :3000' },
  { id: '2', ts: 2_000, stream: 'build', line: '==> Build started' },
  { id: '3', ts: 3_000, stream: 'build', line: '==> Building with Dockerfile' },
];

export interface ApiCall {
  method: string;
  path: string;
  search: string;
  body: unknown;
}

export interface MockOptions {
  authenticated?: boolean;
  statusPages?: unknown[];
  incidents?: unknown[];
  services?: unknown[];
  githubConnected?: boolean;
  proxyHosts?: unknown[];
  env?: unknown[];
  server?: Record<string, unknown>;
  setup?: { needsSetup: boolean; setupKeyRequired?: boolean; hostDisk?: { totalGb: number; freeGb: number; suggestedBudgetGb: number } | null };
  channels?: unknown[];
  role?: string;
  environments?: unknown[];
  alertSettings?: Record<string, unknown>;
  deployments?: unknown[];
  logs?: unknown[];
  traffic?: Record<string, unknown>;
  extraServers?: Record<string, unknown>[];
  advisor?: { enabled?: boolean; findings?: Record<string, unknown>[] };
  dns?: { status: string; message: string; resolved?: string[]; expectedIp?: string };
  /** GET /services/:id/config. */
  configStatus?: Record<string, unknown>;
  /** GET /config/detect. */
  configDetection?: Record<string, unknown>;
  githubRepos?: { fullName: string; defaultBranch: string; private: boolean }[];
  /** False until a backup password has been set. */
  backupKey?: boolean;
  backups?: unknown[];
}

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

export async function mockApi(page: Page, options: MockOptions = {}): Promise<ApiCall[]> {
  const {
    authenticated = true,
    services = [GIT_SERVICE, DB_SERVICE],
    githubConnected = false,
    proxyHosts = [],
    env = [],
    server = {},
    setup = { needsSetup: false },
    channels = [],
    role = 'owner',
    environments = [],
    alertSettings = { enabled: true, cpuPct: 90, memPct: 90, diskPct: 90, minutes: 5 },
    deployments = [],
    logs = LOGS,
    dns = { status: 'ok', message: 'app.example.com points to this server.', resolved: ['203.0.113.7'], expectedIp: '203.0.113.7' },
  } = options;
  const traffic = options.traffic ?? { hasTraffic: false, requests: 0, errors4xx: 0, errors5xx: 0, errorRatePct: 0, p95Ms: 0, series: [] };
  const advisor = {
    enabled: options.advisor?.enabled ?? false,
    findings: (options.advisor?.findings ?? []).map((finding) => ({ ...finding })),
  };
  let configStatus: Record<string, unknown> = options.configStatus ?? { linked: false, inFile: true, overrides: [], missingSecrets: [] };
  const configDetection = options.configDetection ?? { found: false, path: 'berth.json', services: [], errors: [], warnings: [] };
  const calls: ApiCall[] = [];
  let branding: unknown = { name: null, pageTitle: null, logo: null, favicon: null };
  const currentServer = { ...SERVER, ...server };

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^\/api/, '');
    const method = request.method();
    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = null;
    }
    calls.push({ method, path, search: url.search, body });

    if (path === '/auth/me') {
      return authenticated ? json(route, { ...USER, role }) : json(route, { message: 'Unauthorized' }, 401);
    }
    if (path === '/auth/setup-state') return json(route, setup);
    if (path === '/auth/register' && method === 'POST') return json(route, { user: { ...USER, role: 'owner' } });
    if (path === '/auth/sso/config') {
      const origin = 'https://panel.example.com';
      return json(route, { config: null, endpoints: { redirectUri: `${origin}/sso/callback`, initiateLoginUri: `${origin}/sso/start`, backchannelLogoutUri: `${origin}/api/auth/sso/backchannel-logout` } });
    }
    if (path === '/branding' && method === 'GET') return json(route, branding);
    if (path === '/branding' && method === 'PUT') {
      branding = body;
      return json(route, branding);
    }
    if (path === '/environments' && method === 'GET') return json(route, environments);
    if (path === '/environments' && method === 'POST') return json(route, { id: 'env-new', ...(body as object) });
    if (path.startsWith('/environments/assign/') && method === 'PATCH') return json(route, { ok: true });
    if (path === '/alert-settings' && method === 'GET') return json(route, alertSettings);
    if (path === '/alert-settings' && method === 'PATCH') return json(route, { ...alertSettings, ...(body as object) });
    if (path === '/advisor/summary') {
      const open = advisor.findings.filter((finding) => finding.status === 'open');
      return json(route, {
        enabled: advisor.enabled,
        openCount: open.length,
        criticalCount: open.filter((finding) => finding.severity === 'critical').length,
        spentUsd: 0.42,
        capUsd: 5,
      });
    }
    if (path === '/advisor/settings' && method === 'GET') {
      return json(route, {
        enabled: advisor.enabled, provider: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5',
        hasKey: true, monthlyCapUsd: 5, spentUsd: 0.42, priceInPerMTok: 3, priceOutPerMTok: 15,
        periodStart: '2026-11-01T00:00:00.000Z',
      });
    }
    if (path === '/advisor/settings' && method === 'PUT') {
      advisor.enabled = Boolean((body as { enabled?: boolean }).enabled);
      return json(route, { enabled: advisor.enabled });
    }
    if (path === '/advisor/findings' && method === 'GET') {
      const history = url.searchParams.get('view') === 'history';
      return json(route, advisor.findings.filter((finding) => (finding.status === 'open') !== history));
    }
    const findingAction = path.match(/^\/advisor\/findings\/([^/]+)\/(apply|dismiss|undo)$/);
    if (findingAction && method === 'POST') {
      const finding = advisor.findings.find((item) => item.id === findingAction[1]);
      if (!finding) return json(route, { message: 'Not found' }, 404);
      finding.status = findingAction[2] === 'apply' ? 'applied' : findingAction[2] === 'dismiss' ? 'dismissed' : 'dismissed';
      finding.canUndo = findingAction[2] === 'apply';
      delete finding.action;
      return json(route, finding);
    }
    if (path === '/advisor/run' && method === 'POST') return json(route, { ran: true, usedAi: false, findings: advisor.findings.length, costUsd: 0 });
    if (/^\/services\/[^/]+\/move$/.test(path) && method === 'POST') return json(route, { ok: true });
    if (/^\/services\/[^/]+\/config$/.test(path) && method === 'GET') return json(route, configStatus);
    if (/^\/services\/[^/]+\/config\/revert$/.test(path) && method === 'POST') {
      const paths = (body as { paths?: string[] } | null)?.paths;
      const overrides = (configStatus.overrides as { path: string }[]).filter((item) => paths && !paths.includes(item.path));
      configStatus = { ...configStatus, overrides };
      return json(route, configStatus);
    }
    if (/^\/services\/[^/]+\/config\/export$/.test(path)) {
      return json(route, { path: 'berth.json', mode: 'single', text: '{\n  "resources": { "cpuCores": 2 }\n}\n' });
    }
    if (path === '/config/detect') return json(route, configDetection);
    if (path === '/config/stacks' && method === 'POST') {
      return json(route, { id: 'stack-1', path: 'berth.json', mode: 'single', services: [{ id: 'svc-new', name: 'api', key: null, overrides: 0 }] }, 201);
    }
    if (path === '/github/repositories') return json(route, options.githubRepos ?? []);
    if (path === '/github/branches') return json(route, [{ name: 'main' }]);
    if (/^\/services\/[^/]+\/traffic$/.test(path)) return json(route, traffic);
    if (path === '/templates') return json(route, TEMPLATES);
    if (path === '/servers') return json(route, [currentServer, ...(options.extraServers ?? [])]);
    if (path === `/servers/${SERVER.id}` && method === 'GET') return json(route, currentServer);
    if (path === `/servers/${SERVER.id}/storage` && method === 'PATCH') {
      const budget = (body as { storageBudgetGb: number }).storageBudgetGb;
      return json(route, { ...currentServer, storage: { ...SERVER.storage, budgetGb: budget } });
    }
    if (path === '/services' && method === 'GET') return json(route, services);
    if (path === '/services' && method === 'POST') return json(route, { ...GIT_SERVICE, id: 'svc-new', ...(body as object) }, 201);

    const service = (services as { id: string }[]).find((item) => path === `/services/${item.id}`);
    if (service && method === 'GET') return json(route, service);
    if (service && method === 'PATCH') {
      return json(route, { ...service, ...(body as object) });
    }

    if (/^\/services\/[^/]+\/logs$/.test(path)) return json(route, logs);
    if (/^\/services\/[^/]+\/metrics\/peak$/.test(path)) return json(route, { cpuPct: 10, memMb: 200 });
    if (/^\/services\/[^/]+\/metrics(\/history)?$/.test(path)) {
      return json(route, [
        { ts: 1_000, cpuPct: 5, memMb: 100, netRxMb: 1, netTxMb: 1 },
        { ts: 2_000, cpuPct: 15, memMb: 150, netRxMb: 2, netTxMb: 2 },
      ]);
    }
    if (/^\/services\/[^/]+\/env$/.test(path)) {
      return method === 'PUT' ? json(route, (body as { env: unknown[] }).env) : json(route, env);
    }
    if (/^\/services\/[^/]+\/connection$/.test(path)) {
      return json(route, { available: false, publicNetworking: false, variables: [] });
    }
    if (path === '/github/tree') return json(route, { directories: [], dockerfiles: [], monorepoMarkers: [] });
    if (path === '/github/status') return json(route, { configured: githubConnected, connected: githubConnected });
    if (path === '/dashboard/stats') {
      return json(route, { servers: 1, serversOnline: 1, services: services.length, servicesRunning: services.length, deploymentsToday: 0, avgCpuPct: 5, avgMemPct: 20 });
    }
    if (path === '/notification-channels') return json(route, channels);
    if (path === '/system/version') return json(route, { current: '0.14.0', latest: '0.14.0', updateAvailable: false });
    if (path === '/deployments') return json(route, deployments);
    if (path === '/proxy-hosts/dns-check') return json(route, { domain: url.searchParams.get('domain'), resolved: [], ...dns });
    if (path === '/proxy-hosts') return json(route, proxyHosts);
    const proxyHost = (proxyHosts as { id: string }[]).find((item) => path === `/proxy-hosts/${item.id}`);
    if (proxyHost && method === 'PATCH') return json(route, { ...proxyHost, ...(body as object) });
    if (proxyHost && method === 'DELETE') return route.fulfill({ status: 204 });

    if (path === '/status-host' || path.startsWith('/status/')) return json(route, PUBLIC_STATUS);
    if (path === '/status-pages/dns-check') return json(route, { domain: url.searchParams.get('domain'), resolved: [], ...dns });
    if (path === '/status-pages' && method === 'GET') return json(route, options.statusPages ?? []);
    if (path === '/incidents' && method === 'GET') return json(route, options.incidents ?? []);

    if (path === '/backup-key' && method === 'GET') {
      return json(route, (options.backupKey ?? true) ? { configured: true, createdAt: BACKUP.startedAt } : { configured: false });
    }
    if (path === '/backups' && method === 'GET') return json(route, options.backups ?? [BACKUP]);
    if (path === '/backups/subjects') return json(route, BACKUP_SUBJECTS);
    if (path === '/services/svc-db/server-settings' && method === 'GET') return json(route, { supported: true, settings: [] });
    if (path === '/services/svc-db/data/tables') return json(route, DATA_TABLES);
    if (path === '/services/svc-db/data/rows') return json(route, DATA_ROWS);

    if (method === 'GET') return json(route, []);
    return json(route, {});
  });

  return calls;
}

export const PROXY_HOST = {
  id: 'ph-1',
  domain: 'shop.example.com',
  path: '/',
  serviceId: 'svc-web',
  serviceName: 'storefront',
  targetPort: 3000,
  ssl: true,
  forceHttps: true,
  createdAt: new Date().toISOString(),
};

export const STATUS_PAGE = {
  id: 'sp1',
  title: 'Harbour status',
  slug: 'harbour',
  description: 'Live state of our website and API.',
  domain: null,
  published: true,
  serviceIds: ['svc-web', 'svc-db'],
  serviceNames: { 'svc-web': 'Website' },
  locales: ['en'],
};

const update = (id: string, status: string, message: string, createdAt: string) => ({ id, status, message, createdAt });

export const INCIDENT = {
  id: 'inc1',
  statusPageId: 'sp1',
  statusPageTitle: 'Harbour status',
  title: 'Checkout is slow',
  status: 'identified',
  impact: 'minor',
  serviceIds: ['svc-web'],
  createdAt: '2026-12-24T09:10:00Z',
  resolvedAt: null,
  updates: [
    update('u2', 'identified', 'A slow database query is behind it. A fix is on the way.', '2026-12-24T09:40:00Z'),
    update('u1', 'investigating', 'Some orders take longer than usual to confirm.', '2026-12-24T09:10:00Z'),
  ],
};

// The last hour of checks, ending at 09:40: the minor incident opened at 09:10.
const checks = (bad: Record<number, string>) =>
  Array.from({ length: 48 }, (_, index) => ({
    at: new Date(Date.UTC(2026, 11, 24, 8, 53 + index)).toISOString(),
    health: bad[index] ?? 'operational',
  }));

export const PUBLIC_STATUS = {
  title: 'Harbour status',
  locales: ['en', 'fr', 'ar'],
  description: 'Live state of our website and API.',
  overall: 'degraded',
  services: [
    { id: 'svc-web', name: 'Website', health: 'degraded', uptimePercent: 99.98, checks: checks({ 46: 'degraded', 47: 'degraded' }) },
    { id: 'svc-db', name: 'Orders database', health: 'operational', uptimePercent: 99.98, checks: checks({ 9: 'outage' }) },
  ],
  incidents: [
    { ...INCIDENT, services: ['Website'], serviceIds: ['svc-web'] },
    {
      id: 'inc0',
      title: 'Database maintenance',
      status: 'resolved',
      impact: 'maintenance',
      services: ['Orders database'],
      serviceIds: ['svc-db'],
      createdAt: '2026-12-10T01:00:00Z',
      resolvedAt: '2026-12-10T01:30:00Z',
      updates: [update('u3', 'resolved', 'The upgrade finished and everything is back.', '2026-12-10T01:30:00Z')],
    },
  ],
};

export const BACKUP = {
  id: 'bk-1',
  subject: 'svc-db',
  serviceId: 'svc-db',
  serviceName: 'orders-db',
  serverId: 'srv1',
  engine: 'postgres',
  format: 'native',
  trigger: 'schedule',
  status: 'success',
  verified: true,
  sizeBytes: 48_300_000,
  copies: [],
  fileName: 'orders-db-20261224-0200-a1b2c3d4e5f6.berth.tar',
  startedAt: '2026-12-24T02:00:00Z',
  finishedAt: '2026-12-24T02:00:40Z',
};

export const BACKUP_SUBJECTS = [
  {
    subject: 'svc-db',
    name: 'orders-db',
    serverId: 'srv1',
    serverName: 'edge-1',
    unavailable: null,
    suggested: { engine: 'postgres', port: 5432 },
    policy: {
      engine: 'postgres',
      port: 5432,
      every: 'daily',
      hour: 2,
      minute: 0,
      weekday: 0,
      keepDaily: 7,
      keepWeekly: 4,
      keepMonthly: 6,
      verify: true,
      continuous: false,
      destinationIds: [],
    },
    lastBackup: BACKUP,
    lastSuccessAt: BACKUP.finishedAt,
  },
];

export const DATA_TABLES = {
  databases: ['orders'],
  database: 'orders',
  tables: [
    { schema: 'public', name: 'customers', rows: 1284 },
    { schema: 'public', name: 'orders', rows: 90210 },
  ],
};

export const DATA_ROWS = {
  columns: ['id', 'email', 'full_name', 'city', 'country', 'created_at', 'last_order_at', 'notes'],
  rows: Array.from({ length: 40 }, (_, index) => [
    String(index + 1),
    `buyer${index + 1}@example.com`,
    'Salma Bennani',
    'Casablanca',
    'Morocco',
    '2026-11-02 10:14:00+00',
    index % 3 === 0 ? null : '2026-12-20 18:02:11+00',
    'Prefers delivery after six in the evening, rings twice',
  ]),
  offset: 0,
  next: 100,
};
