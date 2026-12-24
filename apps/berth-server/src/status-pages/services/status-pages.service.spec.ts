import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StatusPagesService } from './status-pages.service';
import { IncidentsService } from './incidents.service';
import { PublicStatusService } from './public-status.service';

const page = {
  id: 'p1',
  orgId: 'org1',
  slug: 'acme',
  title: 'Acme',
  description: '',
  serviceIds: ['s1'],
  serviceNames: { s1: 'API' },
  domain: null as string | null,
  published: true,
};

const pages = {
  findById: vi.fn(),
  findPublishedBySlug: vi.fn(),
  findPublishedByDomain: vi.fn(),
  services: vi.fn(),
  countServices: vi.fn(),
  localServer: vi.fn(),
  domainInUse: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
};
const registry = { reconcileServer: vi.fn() };
const service = () => new StatusPagesService(pages as never, registry as never, {} as never);

beforeEach(() => {
  vi.resetAllMocks();
  pages.findById.mockResolvedValue(page);
  pages.countServices.mockImplementation((_org, ids: string[]) => Promise.resolve(ids.length));
  pages.localServer.mockResolvedValue({ id: 'srv1', ip: '203.0.113.7' });
  pages.domainInUse.mockResolvedValue(false);
  pages.create.mockImplementation((data) => Promise.resolve({ ...page, ...data }));
  pages.update.mockImplementation((_id, data) => Promise.resolve({ ...page, ...JSON.parse(JSON.stringify(data)) }));
});

describe('StatusPagesService', () => {
  it('pushes the edge config when a page gets a domain', async () => {
    await service().update('org1', 'p1', { domain: 'Status.Acme.com' });

    expect(pages.update).toHaveBeenCalledWith('p1', expect.objectContaining({ domain: 'status.acme.com' }));
    expect(registry.reconcileServer).toHaveBeenCalledWith('srv1');
  });

  it('leaves the edge alone for a title change', async () => {
    await service().update('org1', 'p1', { title: 'Acme Cloud' });

    expect(registry.reconcileServer).not.toHaveBeenCalled();
  });

  it('refuses a domain the panel or an app already uses', async () => {
    pages.domainInUse.mockResolvedValue(true);

    await expect(service().update('org1', 'p1', { domain: 'panel.acme.com' })).rejects.toThrow(BadRequestException);
    expect(pages.update).not.toHaveBeenCalled();
  });

  it('refuses services of another organization', async () => {
    pages.countServices.mockResolvedValue(0);

    await expect(
      service().create('org1', { title: 'A', slug: 'a', serviceIds: ['theirs'] }),
    ).rejects.toThrow(NotFoundException);
  });

  it('cannot delete a page of another organization', async () => {
    pages.findById.mockResolvedValue(null);

    await expect(service().remove('org2', 'p1')).rejects.toThrow(NotFoundException);
    expect(pages.delete).not.toHaveBeenCalled();
  });
});

describe('IncidentsService', () => {
  const incidents = { create: vi.fn(), findById: vi.fn(), addUpdate: vi.fn() };
  const record = {
    id: 'i1',
    statusPageId: 'p1',
    statusPage: { title: 'Acme' },
    title: 'Down',
    status: 'resolved',
    impact: 'major',
    serviceIds: ['s1'],
    createdAt: new Date(),
    resolvedAt: new Date(),
    updates: [],
  };
  const incidentService = () => new IncidentsService(incidents as never, pages as never);

  it('rejects an affected service that is not on the page', async () => {
    await expect(
      incidentService().create('org1', {
        statusPageId: 'p1',
        title: 'Down',
        message: 'Looking',
        status: 'investigating',
        impact: 'major',
        serviceIds: ['s2'],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(incidents.create).not.toHaveBeenCalled();
  });

  it('clears the resolution time when an incident is reopened', async () => {
    incidents.findById.mockResolvedValue(record);
    incidents.addUpdate.mockResolvedValue(record);

    await incidentService().addUpdate('org1', 'i1', { status: 'investigating', message: 'It is back' });

    expect(incidents.addUpdate).toHaveBeenCalledWith('i1', 'investigating', 'It is back', null);
  });
});

describe('PublicStatusService', () => {
  const incidents = { listPublic: vi.fn() };
  const uptime = { history: vi.fn(), checks: vi.fn() };
  const publicService = () => new PublicStatusService(pages as never, incidents as never, uptime as never);

  it('shows the public name in place of the internal one', async () => {
    pages.findPublishedByDomain.mockResolvedValue(page);
    pages.services.mockResolvedValue([{ id: 's1', name: 'prod-api-v2', state: 'running', server: { status: 'online' } }]);
    incidents.listPublic.mockResolvedValue([]);
    uptime.history.mockResolvedValue([]);
    uptime.checks.mockResolvedValue([{ at: new Date('2026-12-24T10:00:00Z'), health: 'degraded' }]);

    const view = await publicService().byHost('Status.Acme.com:443');

    expect(pages.findPublishedByDomain).toHaveBeenCalledWith('status.acme.com');
    expect(view.services[0].name).toBe('API');
    expect(JSON.stringify(view)).not.toContain('prod-api-v2');
    expect(view.overall).toBe('operational');
    expect(view.services[0].checks).toEqual([{ at: '2026-12-24T10:00:00.000Z', health: 'degraded' }]);
  });

  it('is not found for an unknown domain', async () => {
    await expect(publicService().byHost('other.example.com')).rejects.toThrow(NotFoundException);
  });
});
