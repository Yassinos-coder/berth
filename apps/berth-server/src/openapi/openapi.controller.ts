import { Controller, Get, Header } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { PanelVersionUtil } from '../common/utils/panel-version.util';

const id = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
const spec = {
  openapi: '3.1.0',
  info: { title: 'Berth API', version: PanelVersionUtil.read(), description: 'Manage services, deployments, variables, backups, and infrastructure. Authenticate with a brth_* API token (Settings > API tokens, or `berth login`). A token never exceeds its owner\'s role and can be narrowed to read, deploy or full access.' },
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
    '/services/{id}/{action}': { post: { summary: 'start, stop, restart or redeploy a service', parameters: [id, { name: 'action', in: 'path', required: true, schema: { type: 'string', enum: ['start', 'stop', 'restart', 'redeploy'] } }], responses: { '201': { description: 'Requested' } } } },
    '/services/{id}/metrics': { get: { summary: 'Recent CPU and memory samples', parameters: [id], responses: { '200': { description: 'Samples' } } } },
    '/servers': { get: { summary: 'List servers', responses: { '200': { description: 'Servers' } } } },
    '/proxy-hosts': { get: { summary: 'List proxy hosts', responses: { '200': { description: 'Proxy hosts' } } } },
    '/deployments': { get: { summary: 'List deployments', parameters: [{ name: 'serviceId', in: 'query', schema: { type: 'string' } }], responses: { '200': { description: 'Deployments' } } } },
    '/deployments/{id}/rollback': { post: { summary: 'Roll back to a deployment', parameters: [id], responses: { '201': { description: 'Requested' } } } },
    '/api-tokens': { get: { summary: 'List your API tokens (sign-in session only)', responses: { '200': { description: 'Tokens' } } }, post: { summary: 'Create an API token with a scope of read, deploy or full (sign-in session only)', responses: { '201': { description: 'Created; the token is shown once' } } } },
    '/connect/start': { post: { summary: 'Begin a browser-approved login; returns a code and a device secret', security: [], responses: { '201': { description: 'Started' } } } },
    '/connect/poll': { post: { summary: 'Poll for the token once the user approves in the panel', security: [], responses: { '200': { description: 'pending, approved (with token), denied or expired' } } } },
    '/mcp': { post: { summary: 'Remote MCP endpoint (Streamable HTTP, stateless). Accepts an API token or an OAuth access token.', responses: { '200': { description: 'JSON-RPC response' }, '401': { description: 'Missing or invalid token; WWW-Authenticate points at OAuth metadata' } } } },
    '/oauth/register': { post: { summary: 'Dynamic client registration (RFC 7591), public clients only', security: [], responses: { '201': { description: 'Client' } } } },
    '/oauth/token': { post: { summary: 'Authorization code (PKCE S256) and refresh token grants', security: [], responses: { '200': { description: 'Tokens' } } } },
    '/oauth/revoke': { post: { summary: 'Revoke an access or refresh token', security: [], responses: { '200': { description: 'Revoked' } } } },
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
