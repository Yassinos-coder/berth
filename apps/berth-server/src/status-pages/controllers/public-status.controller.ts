import { Controller, Get, Headers, Param } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { PublicStatusService } from '../services/public-status.service';

@Controller()
export class PublicStatusController {
  constructor(private readonly status: PublicStatusService) {}

  @Public()
  @Get('status/:slug')
  bySlug(@Param('slug') slug: string) {
    return this.status.bySlug(slug);
  }

  /** The page whose custom domain the request arrived on. */
  @Public()
  @Get('status-host')
  byHost(@Headers('host') host = '') {
    return this.status.byHost(host);
  }
}
