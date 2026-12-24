import { describe, expect, it } from 'vitest';
import { BrandingImageValidator } from './branding-image.validator';

const dataUrl = (bytes: number[]) => `data:image/png;base64,${Buffer.from(bytes).toString('base64')}`;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d];

describe('BrandingImageValidator', () => {
  it('accepts a PNG data URL', () => {
    expect(BrandingImageValidator.isPng(dataUrl(PNG))).toBe(true);
  });

  it('refuses other content labelled as a PNG', () => {
    expect(BrandingImageValidator.isPng(dataUrl([...Buffer.from('<svg onload="x()"/>')]))).toBe(false);
  });

  it('refuses other types, links and broken base64', () => {
    expect(BrandingImageValidator.isPng('data:image/svg+xml;base64,PHN2Zy8+')).toBe(false);
    expect(BrandingImageValidator.isPng('https://example.com/logo.png')).toBe(false);
    expect(BrandingImageValidator.isPng(`${dataUrl(PNG)}"><script>`)).toBe(false);
  });
});
