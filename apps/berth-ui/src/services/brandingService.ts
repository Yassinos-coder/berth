import { BaseApiClient } from '@/services/baseApiClient';

export interface Branding {
  name: string | null;
  pageTitle: string | null;
  logo: string | null;
  favicon: string | null;
}

class BrandingService extends BaseApiClient {
  protected resource = 'branding';

  find(): Promise<Branding> {
    return this.get<Branding>();
  }

  save(branding: Branding): Promise<Branding> {
    return this.put<Branding>('', branding);
  }
}

export const brandingService = new BrandingService();
