const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export class BrandingImageValidator {
  /** True only for a data URL whose bytes really start like a PNG: this is served to signed-out visitors. */
  static isPng(value: string): boolean {
    if (!PNG_DATA_URL.test(value)) return false;
    const head = Buffer.from(value.slice(value.indexOf(',') + 1, value.indexOf(',') + 13), 'base64');
    return head.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);
  }
}
