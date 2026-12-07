import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';

const id = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
const spec = {
  openapi: '3.1.0',
  info: { title: 'Berth API', version: '0.11.1', description: 'Manage services, deployments, variables, backups, and infrastructure. Authenticate with a berth_* personal API token.' },
  servers: [{ url: '/api' }],
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer' } } },
  security: [{ bearerAuth: [] }],
  paths: {
    '/services': { get: { summary: 'List services', responses: { '200': { description: 'Services' } } }, post: { summary: 'Create a service', responses: { '201': { description: 'Created' } } } },
    '/services/{id}': { get: { summary: 'Get a service', parameters: [id], responses: { '200': { description: 'Service' } } } },
    '/services/{id}/redeploy': { post: { summary: 'Redeploy a service', parameters: [id], responses: { '201': { description: 'Requested' } } } },
    '/services/{id}/logs': { get: { summary: 'Get buffered logs', parameters: [id], responses: { '200': { description: 'Log lines' } } } },
    '/services/{id}/env': { get: { summary: 'Get variables', parameters: [id], responses: { '200': { description: 'Variables' } } }, put: { summary: 'Replace variables', parameters: [id], responses: { '200': { description: 'Variables' } } } },
    '/services/{id}/config': { get: { summary: 'berth.json status of a service: link, overrides, missing secrets', parameters: [id], responses: { '200': { description: 'Status' } } }, delete: { summary: 'Stop following berth.json', parameters: [id], responses: { '204': { description: 'Unlinked' } } } },
    '/services/{id}/config/export': { get: { summary: 'berth.json with panel overrides folded in', parameters: [id], responses: { '200': { description: 'File text' } } } },
    '/services/{id}/config/link': { post: { summary: 'Follow the berth.json at the branch head', parameters: [id], responses: { '201': { description: 'Status' } } } },
    '/services/{id}/config/revert': { post: { summary: 'Revert overrides to the berth.json values', parameters: [id], responses: { '200': { description: 'Status' } } } },
    '/config/detect': { get: { summary: 'Look for berth.json in a repository', responses: { '200': { description: 'Detection result' } } } },
    '/config/preview': { post: { summary: 'Validate a pasted berth.json', responses: { '200': { description: 'Detection result' } } } },
    '/config/stacks': { post: { summary: 'Deploy every service of a berth.json', responses: { '201': { description: 'Stack' } } } },
    '/config/stacks/{id}': { get: { summary: 'Get a berth.json stack', parameters: [id], responses: { '200': { description: 'Stack' } } }, delete: { summary: 'Stop following the file; services stay', parameters: [id], responses: { '204': { description: 'Removed' } } } },
    '/config/stacks/{id}/sync': { post: { summary: 'Re-read berth.json and apply it', parameters: [id], responses: { '200': { description: 'Sync result' } } } },
    '/compose/import': { post: { summary: 'Import Docker Compose services', responses: { '201': { description: 'Imported services' } } } },
    '/notification-channels': { post: { summary: 'Create an outbound webhook', description: 'Generic webhooks receive deployment.succeeded, deployment.failed, and service.crashed events. HMAC signatures use X-Berth-Signature.', responses: { '201': { description: 'Created' } } } },
  },
};

@Public()
@Controller()
export class OpenApiController {
  @Get('openapi.json') openapi() { return spec; }
  @Get('docs') @Header('Content-Type', 'text/html; charset=utf-8') docs() {
    return '<!doctype html><title>Berth API</title><meta name="viewport" content="width=device-width"><script id="api-reference" data-url="/api/openapi.json"></script><script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>';
  }
}
