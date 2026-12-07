import { z } from 'zod';
import { CONFIG_MAX_SERVICES } from './constants.js';

const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SERVICE_KEY = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/;
const IMAGE_REF = /^[A-Za-z0-9][A-Za-z0-9._\-/:@]{0,254}$/;
const TEMPLATE = /^[a-z0-9-]{1,64}$/;
const DOMAIN = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+(\/[A-Za-z0-9\-._~!$&'()*+,;=:@%/]*)?$/i;

function hasParentSegment(path: string): boolean {
  return path.split('/').some((segment) => segment === '..');
}

const repoPath = z
  .string()
  .min(1)
  .max(512)
  .refine((value) => !value.startsWith('/') && !value.includes('\\') && !hasParentSegment(value), {
    message: 'Must be a path inside the repository, without a leading / or ..',
  });

const command = z.string().min(1).max(4096);

const envKey = z.string().regex(ENV_KEY, 'Use letters, digits and _, not starting with a digit');

export const buildSchema = z
  .strictObject({
    builder: z.enum(['auto', 'railpack', 'nixpacks', 'dockerfile']).optional(),
    rootDirectory: repoPath.optional(),
    dockerfilePath: repoPath.optional(),
    buildCommand: command.optional(),
    targetPlatform: z.enum(['linux/amd64', 'linux/arm64']).optional(),
  })
  .describe('How Berth builds this service from the repository.');

export const autoscaleSchema = z
  .strictObject({
    strategy: z.enum(['manual', 'cpu', 'memory', 'balanced']),
    minReplicas: z.int().min(1).max(32).optional(),
    maxReplicas: z.int().min(1).max(32).optional(),
    targetCpuPct: z.int().min(10).max(100).optional(),
    targetMemoryPct: z.int().min(10).max(100).optional(),
    cooldownSeconds: z.int().min(30).max(86_400).optional(),
  })
  .describe('Replica autoscaling. strategy "manual" turns it off.');

export const deploySchema = z
  .strictObject({
    startCommand: command.optional(),
    releaseCommand: command.optional().describe('Runs once before the new release takes traffic, e.g. migrations.'),
    command: z.array(z.string().max(4096)).max(64).optional().describe('Container command override, for image services.'),
    replicas: z.int().min(1).max(32).optional(),
    autoscale: autoscaleSchema.optional(),
    strategy: z.enum(['rolling', 'recreate']).optional(),
    stopGracePeriodSeconds: z.int().min(0).max(7200).optional(),
    autoRollback: z.boolean().optional(),
  })
  .describe('How Berth runs and replaces the containers.');

export const resourcesSchema = z
  .strictObject({
    cpuCores: z.number().min(0.05).max(256).optional(),
    memoryMb: z.int().min(64).max(1_048_576).optional(),
    cpuShares: z.int().min(2).max(262_144).optional(),
    diskGb: z.int().min(1).max(2048).optional().describe('Storage limit for the volume, in GB.'),
  })
  .describe('Per-container limits. Berth refuses limits the server cannot fit.');

export const networkingSchema = z
  .strictObject({
    port: z.int().min(1).max(65_535).optional().describe('Port the app listens on inside the container.'),
    public: z.boolean().optional().describe("Publish the port on the server's public IP."),
    domains: z
      .array(z.string().regex(DOMAIN, 'Use a domain like app.example.com, optionally followed by a path'))
      .max(20)
      .optional()
      .describe('Domains routed to this service over HTTPS. "example.com/api" routes only that path.'),
  });

export const volumeSchema = z.strictObject({
  path: z
    .string()
    .max(512)
    .refine((value) => value.startsWith('/') && value !== '/' && !hasParentSegment(value), {
      message: 'Must be an absolute folder inside the container, not /',
    })
    .describe('Folder inside the container kept on a persistent volume.'),
});

const serviceShape = {
  image: z.string().regex(IMAGE_REF, 'Use an image reference like redis:7 or ghcr.io/org/app:tag').optional()
    .describe('Run this image instead of building the repository.'),
  template: z.string().regex(TEMPLATE).optional()
    .describe('Provision from a Berth template, e.g. postgres, redis, minio.'),
  build: buildSchema.optional(),
  deploy: deploySchema.optional(),
  resources: resourcesSchema.optional(),
  networking: networkingSchema.optional(),
  volume: volumeSchema.optional(),
  env: z
    .record(envKey, z.string().max(32_768))
    .refine((value) => Object.keys(value).length <= 500, { message: 'At most 500 variables' })
    .optional()
    .describe('Plain variables. Values may reference other services: ${{ db.HOST }}, ${{ db.PORT }} or ${{ db.POSTGRES_PASSWORD }}.'),
  secrets: z.array(envKey).max(200).optional()
    .describe('Names of variables whose values you set in Berth. Never put secret values in this file.'),
  previews: z.strictObject({ enabled: z.boolean().optional() }).optional(),
  alerts: z.strictObject({ muted: z.boolean().optional() }).optional(),
};

type ServiceShape = { [K in keyof typeof serviceShape]?: z.infer<(typeof serviceShape)[K]> };

function checkService(service: ServiceShape, ctx: z.RefinementCtx): void {
  if (service.image && service.template) {
    ctx.addIssue({ code: 'custom', path: [], message: 'Use either image or template, not both' });
  }
  if ((service.image || service.template) && service.build) {
    ctx.addIssue({ code: 'custom', path: ['build'], message: 'build only applies to services built from the repository' });
  }
  if (service.template && service.volume) {
    ctx.addIssue({ code: 'custom', path: ['volume'], message: 'The volume of a template service is managed by the template' });
  }
  const envKeys = new Set(Object.keys(service.env ?? {}));
  const clash = (service.secrets ?? []).filter((key) => envKeys.has(key));
  if (clash.length > 0) {
    ctx.addIssue({ code: 'custom', path: ['secrets'], message: `${clash.join(', ')} cannot be both a plain variable and a secret` });
  }
}

export const serviceSchema = z.strictObject(serviceShape).superRefine(checkService);

export const singleFileSchema = z
  .strictObject({ $schema: z.string().optional(), ...serviceShape })
  .superRefine(checkService)
  .describe('One service. The file sits at the repo root or in the service root directory.');

export const multiFileSchema = z
  .strictObject({
    $schema: z.string().optional(),
    services: z
      .record(z.string().regex(SERVICE_KEY, 'Service names use letters, digits, - and _'), serviceSchema)
      .refine((value) => Object.keys(value).length > 0, { message: 'Declare at least one service' })
      .refine((value) => Object.keys(value).length <= CONFIG_MAX_SERVICES, {
        message: `At most ${CONFIG_MAX_SERVICES} services`,
      })
      .describe('Several services deployed together. Keys are the service names.'),
  })
  .describe('A stack of services. Keys become service names, so ${{ key.VAR }} references work.');

export const fileSchema = z.union([multiFileSchema, singleFileSchema]);

export type ServiceConfig = z.infer<typeof serviceSchema>;
export type AutoscaleConfig = z.infer<typeof autoscaleSchema>;
