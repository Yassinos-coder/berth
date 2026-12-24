import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { BrandingDto } from '../interfaces';

const FIELDS = { name: true, pageTitle: true, logo: true, favicon: true } as const;

@Injectable()
export class BrandingRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The panel's own organisation: signed-out visitors have none to name. */
  findForPanel(): Promise<BrandingDto | null> {
    return this.prisma.branding.findFirst({ orderBy: { org: { createdAt: 'asc' } }, select: FIELDS });
  }

  save(orgId: string, data: BrandingDto): Promise<BrandingDto> {
    return this.prisma.branding.upsert({ where: { orgId }, create: { orgId, ...data }, update: data, select: FIELDS });
  }
}
