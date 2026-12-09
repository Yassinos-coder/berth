import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { DatabaseTemplateFactory } from './database-template.factory';

describe('DatabaseTemplateFactory', () => {
  it('defaults postgres to the 18 image', () => {
    expect(DatabaseTemplateFactory.build('postgres', 'main').tag).toBe('18-alpine');
  });

  it('mounts postgres 18 and newer at the parent directory the image expects', () => {
    expect(DatabaseTemplateFactory.build('postgres', 'main', { tag: '18-alpine' }).volumePath).toBe(
      '/var/lib/postgresql',
    );
    expect(DatabaseTemplateFactory.build('postgres', 'main', { tag: '19' }).volumePath).toBe('/var/lib/postgresql');
  });

  it('keeps the classic data directory for postgres 17 and older', () => {
    const generated = DatabaseTemplateFactory.build('postgres', 'main', { tag: '16-alpine' });
    expect(generated.tag).toBe('16-alpine');
    expect(generated.volumePath).toBe('/var/lib/postgresql/data');
  });

  it('keeps the classic data directory for a non-numeric tag such as latest', () => {
    expect(DatabaseTemplateFactory.build('postgres', 'main', { tag: 'latest' }).volumePath).toBe(
      '/var/lib/postgresql/data',
    );
  });

  it('applies a tag override to other databases without touching their volume', () => {
    const generated = DatabaseTemplateFactory.build('redis', 'cache', { tag: '7-alpine' });
    expect(generated.tag).toBe('7-alpine');
    expect(generated.volumePath).toBe('/data');
  });

  it.each(['', ' ', 'a b', 'tag;rm', '../x', '-bad'])('rejects the unsafe tag %j', (tag) => {
    expect(() => DatabaseTemplateFactory.build('postgres', 'main', { tag: tag || ' ' })).toThrow(
      BadRequestException,
    );
  });
});
