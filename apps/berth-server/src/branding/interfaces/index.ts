export interface BrandingDto {
  name: string | null;
  pageTitle: string | null;
  /** PNG data URLs, so the sign-in page needs no second request and no file store. */
  logo: string | null;
  favicon: string | null;
}
