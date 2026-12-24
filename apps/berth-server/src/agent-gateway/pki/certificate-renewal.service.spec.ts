import { describe, expect, it, vi } from 'vitest';
import { CertificateRenewalService } from './certificate-renewal.service';

function setup() {
  const prisma = { server: { updateMany: vi.fn() } };
  const ca = { signCsr: vi.fn().mockReturnValue({ serial: '01', certPem: 'PEM' }) };
  const registry = { send: vi.fn() };
  const service = new CertificateRenewalService(prisma as never, ca as never, registry as never);
  return { service, prisma, ca };
}

describe('CertificateRenewalService.issue', () => {
  it('signs nothing the panel did not ask for', async () => {
    const { service, ca, prisma } = setup();
    await service.issue('s1', 'csr');
    expect(ca.signCsr).not.toHaveBeenCalled();
    expect(prisma.server.updateMany).not.toHaveBeenCalled();
  });

  it('signs one CSR per request', async () => {
    const { service, ca } = setup();
    service.request('s1');
    await service.issue('s1', 'csr');
    await service.issue('s1', 'csr');
    expect(ca.signCsr).toHaveBeenCalledTimes(1);
  });
});
