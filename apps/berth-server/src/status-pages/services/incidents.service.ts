import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateIncidentDto } from '../dto/create-incident.dto';
import { IncidentUpdateBodyDto } from '../dto/incident-update.dto';
import { UpdateIncidentDto } from '../dto/update-incident.dto';
import { IncidentRepository, type IncidentRecord } from '../repositories/incident.repository';
import { StatusPageRepository } from '../repositories/status-page.repository';
import { StatusPageMapper } from '../mappers/status-page.mapper';
import type { IncidentDto } from '../interfaces';

@Injectable()
export class IncidentsService {
  constructor(
    private readonly incidents: IncidentRepository,
    private readonly pages: StatusPageRepository,
  ) {}

  async list(orgId: string): Promise<IncidentDto[]> {
    return (await this.incidents.list(orgId)).map((incident) => StatusPageMapper.toIncident(incident));
  }

  async create(orgId: string, dto: CreateIncidentDto): Promise<IncidentDto> {
    await this.assertAffected(orgId, dto.statusPageId, dto.serviceIds);
    const incident = await this.incidents.create({
      orgId,
      statusPageId: dto.statusPageId,
      title: dto.title.trim(),
      status: dto.status,
      impact: dto.impact,
      serviceIds: dto.serviceIds,
      resolved: dto.status === 'resolved',
      resolvedAt: dto.status === 'resolved' ? new Date() : null,
      updates: { create: { status: dto.status, message: dto.message.trim() } },
    });
    return StatusPageMapper.toIncident(incident);
  }

  /** Posting an update is also how an incident is resolved or reopened. */
  async addUpdate(orgId: string, id: string, dto: IncidentUpdateBodyDto): Promise<IncidentDto> {
    const existing = await this.requireIncident(orgId, id);
    const resolvedAt = dto.status === 'resolved' ? (existing.resolvedAt ?? new Date()) : null;
    return StatusPageMapper.toIncident(await this.incidents.addUpdate(id, dto.status, dto.message.trim(), resolvedAt));
  }

  async update(orgId: string, id: string, dto: UpdateIncidentDto): Promise<IncidentDto> {
    const existing = await this.requireIncident(orgId, id);
    if (dto.serviceIds) await this.assertAffected(orgId, existing.statusPageId, dto.serviceIds);
    return StatusPageMapper.toIncident(
      await this.incidents.update(id, { title: dto.title?.trim(), impact: dto.impact, serviceIds: dto.serviceIds }),
    );
  }

  async remove(orgId: string, id: string): Promise<void> {
    await this.requireIncident(orgId, id);
    await this.incidents.delete(orgId, id);
  }

  private async requireIncident(orgId: string, id: string): Promise<IncidentRecord> {
    const incident = await this.incidents.findById(orgId, id);
    if (!incident) throw new NotFoundException('Incident not found');
    return incident;
  }

  private async assertAffected(orgId: string, statusPageId: string, serviceIds: string[]): Promise<void> {
    const page = await this.pages.findById(orgId, statusPageId);
    if (!page) throw new NotFoundException('Status page not found');
    if (serviceIds.some((id) => !page.serviceIds.includes(id))) {
      throw new BadRequestException('An affected service is not on that status page');
    }
  }
}
