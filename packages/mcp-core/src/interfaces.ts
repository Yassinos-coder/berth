export interface BerthConfig {
  url: string;
  token: string;
  /** Sent as X-Berth-Client; the panel only checks that it is present. */
  client?: string;
  /** Alternate base for API calls, e.g. loopback when the panel calls itself. */
  apiBase?: string;
  /** Extra headers on every API call (the panel marks its own loopback calls this way). */
  headers?: Record<string, string>;
}

export type McpScope = 'read' | 'deploy' | 'full';

export interface ServerSummary {
  id: string;
  name: string;
  status?: string;
  [key: string]: unknown;
}

export interface EnrollmentSummary {
  token: string;
  installCommand: string;
  expiresAt: string;
}

export interface ProxyHostSummary {
  id: string;
  domain: string;
  path?: string;
  [key: string]: unknown;
}

export interface ServiceSummary {
  id: string;
  name: string;
  kind: string;
  state: string;
  serverName: string;
  domain?: string;
  source: { kind: 'git' | 'image'; repo?: string; branch?: string; image?: string; tag?: string };
}

export interface LogLine {
  id: string;
  ts: number;
  stream: string;
  line: string;
}

export interface DeploymentSummary {
  id: string;
  serviceId: string;
  serviceName?: string;
  status: string;
  trigger?: string;
  commitSha?: string;
  createdAt: string;
}

export interface EnvEntry {
  key: string;
  value: string;
  isSecret: boolean;
}

export type ServiceAction = 'start' | 'stop' | 'restart' | 'redeploy';

export interface ConfigStackSummary {
  id: string;
  repo?: string;
  branch?: string;
  path: string;
  mode: 'single' | 'multi';
  lastSha?: string;
  lastError?: string;
}

export interface ConfigOverride {
  path: string;
  fileValue: unknown;
  currentValue: unknown;
}

export interface ServiceConfigStatus {
  linked: boolean;
  stack?: ConfigStackSummary;
  key?: string | null;
  inFile: boolean;
  overrides: ConfigOverride[];
  missingSecrets: string[];
}

export interface ConfigExport {
  path: string;
  mode: 'single' | 'multi';
  text: string;
}

export interface ConfigStackSync {
  stack: ConfigStackSummary;
  failed: { serviceId: string; message: string }[];
  created: string[];
}
