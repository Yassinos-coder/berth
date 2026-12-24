import { Module } from '@nestjs/common';
import { BrandingController } from './controllers/branding.controller';
import { BrandingService } from './services/branding.service';
import { BrandingRepository } from './repositories/branding.repository';

@Module({
  controllers: [BrandingController],
  providers: [BrandingService, BrandingRepository],
})
export class BrandingModule {}
