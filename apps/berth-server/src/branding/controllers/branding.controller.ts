import { Body, Controller, Get, Put } from '@nestjs/common';
import { Role } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { BrandingService } from '../services/branding.service';
import { SaveBrandingDto } from '../dto/save-branding.dto';
import type { AuthenticatedUser } from '../../common/interfaces';
import type { BrandingDto } from '../interfaces';

@Controller('branding')
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  /** Public because the sign-in page wears it too. */
  @Public()
  @Get()
  get(): Promise<BrandingDto> {
    return this.branding.get();
  }

  @Roles(Role.owner, Role.admin)
  @Put()
  save(@CurrentUser() user: AuthenticatedUser, @Body() dto: SaveBrandingDto): Promise<BrandingDto> {
    return this.branding.save(user.orgId, dto);
  }
}
