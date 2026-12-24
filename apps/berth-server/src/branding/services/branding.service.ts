import { BadRequestException, Injectable } from '@nestjs/common';
import { BrandingRepository } from '../repositories/branding.repository';
import { BrandingImageValidator } from '../validators/branding-image.validator';
import type { SaveBrandingDto } from '../dto/save-branding.dto';
import type { BrandingDto } from '../interfaces';

const DEFAULT_BRANDING: BrandingDto = { name: null, pageTitle: null, logo: null, favicon: null };

@Injectable()
export class BrandingService {
  constructor(private readonly branding: BrandingRepository) {}

  async get(): Promise<BrandingDto> {
    return (await this.branding.findForPanel()) ?? DEFAULT_BRANDING;
  }

  save(orgId: string, dto: SaveBrandingDto): Promise<BrandingDto> {
    const images = [dto.logo, dto.favicon].filter((image): image is string => Boolean(image));
    if (!images.every((image) => BrandingImageValidator.isPng(image))) {
      throw new BadRequestException('Images must be PNG files');
    }
    return this.branding.save(orgId, {
      name: dto.name?.trim() || null,
      pageTitle: dto.pageTitle?.trim() || null,
      logo: dto.logo || null,
      favicon: dto.favicon || null,
    });
  }
}
