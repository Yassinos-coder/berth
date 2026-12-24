import { BadRequestException } from '@nestjs/common';

const DOMAIN = /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/;
const PUBLIC_NAME_MAX = 60;

export class StatusPageValidator {
  static slug(input: string): string {
    const slug = input.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!slug) throw new BadRequestException('Give the page an address using letters or numbers');
    return slug;
  }

  static domain(input: string | null | undefined): string | null {
    const domain = (input ?? '').trim().toLowerCase();
    if (!domain) return null;
    if (!DOMAIN.test(domain) || domain.length > 253) {
      throw new BadRequestException('Enter a domain on its own, e.g. status.example.com');
    }
    return domain;
  }

  static serviceNames(input: Record<string, unknown>, serviceIds: string[]): Record<string, string> {
    const names: Record<string, string> = {};
    for (const id of serviceIds) {
      const value = Object.hasOwn(input, id) ? input[id] : '';
      if (typeof value !== 'string' || value.length > PUBLIC_NAME_MAX) {
        throw new BadRequestException(`Each public name must be text of at most ${PUBLIC_NAME_MAX} characters`);
      }
      if (value.trim()) names[id] = value.trim();
    }
    return names;
  }
}
