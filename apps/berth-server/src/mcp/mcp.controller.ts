import { Controller, Delete, Get, HttpCode, Options, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { RateLimit } from 'nestjs-shield';
import { McpService } from './mcp.service';
import { Public } from '../common/decorators/public.decorator';
import { SkipCsrf } from '../common/decorators/skip-csrf.decorator';

/**
 * Remote MCP over Streamable HTTP, served statelessly. It authenticates itself (bearer token or
 * OAuth access token) so it can answer 401 with the discovery header instead of the API's generic one.
 */
@Public()
@SkipCsrf()
@Controller('mcp')
export class McpController {
  constructor(private readonly mcp: McpService) {}

  @RateLimit({ limit: 300, ttl: 60_000, keyBy: (req) => `mcp:${req.ip ?? ''}` })
  @Post()
  handle(@Req() req: Request, @Res() res: Response): Promise<void> {
    return this.mcp.handle(req, res);
  }

  @Get()
  @Delete()
  notSupported(@Res() res: Response): void {
    this.mcp.cors(res);
    res.status(405).set('Allow', 'POST').json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed: this endpoint is stateless, use POST.' },
      id: null,
    });
  }

  @Options()
  @HttpCode(204)
  preflight(@Res({ passthrough: true }) res: Response): void {
    this.mcp.cors(res);
  }
}
