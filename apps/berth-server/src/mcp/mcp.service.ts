import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { BerthApiClient, BerthMcpServer } from '@berth/mcp-core';
import type { Request, Response } from 'express';
import { ApiTokensService } from '../api-tokens/services/api-tokens.service';
import { ApiTokenGenerator } from '../api-tokens/utils/api-token.util';
import { OAuthService } from '../oauth/services/oauth.service';
import { INTERNAL_CALL_HEADER, InternalCallUtil } from '../common/utils/internal-call.util';

@Injectable()
export class McpService {
  private readonly logger = new Logger('Mcp');

  constructor(
    private readonly apiTokens: ApiTokensService,
    private readonly oauth: OAuthService,
    private readonly config: ConfigService,
  ) {}

  cors(res: Response): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, MCP-Protocol-Version, Mcp-Session-Id');
    res.setHeader('Access-Control-Expose-Headers', 'WWW-Authenticate');
  }

  async handle(req: Request, res: Response): Promise<void> {
    this.cors(res);
    const token = this.bearer(req);
    const auth = token && ApiTokenGenerator.isApiToken(token) ? await this.apiTokens.resolveForAuth(token) : null;
    if (!token || !auth) return this.unauthorized(res);

    // Each tool call goes back through this server's own API with the caller's token, so roles,
    // scopes, audit and rate limits behave exactly as they do for the CLI.
    const port = process.env.BERTH_HTTP_PORT ?? '4000';
    const api = new BerthApiClient({
      url: `http://127.0.0.1:${port}`,
      apiBase: `http://127.0.0.1:${port}/api`,
      token,
      client: 'mcp',
      headers: { [INTERNAL_CALL_HEADER]: InternalCallUtil.headerValue(this.config.get<string>('jwtSecret') ?? '') },
    });

    const server = new McpServer({ name: 'berth', version: '1' });
    new BerthMcpServer(api, auth.scope).register(server);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      this.logger.error(`MCP request failed: ${error instanceof Error ? error.message : String(error)}`);
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
      }
    }
  }

  private async unauthorized(res: Response): Promise<void> {
    // Without a panel domain there is no OAuth to point at; a personal token still works.
    const challenge = await this.oauth.challenge().catch(() => 'Bearer');
    res.status(401).set('WWW-Authenticate', challenge).json({ error: 'unauthorized', error_description: 'Missing or invalid access token' });
  }

  private bearer(req: Request): string | null {
    const header = req.headers.authorization;
    if (!header) return null;
    const [scheme, token] = header.split(' ');
    return scheme?.toLowerCase() === 'bearer' && token ? token : null;
  }
}
