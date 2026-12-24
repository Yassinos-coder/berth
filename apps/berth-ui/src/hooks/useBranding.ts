import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { brandingService, type Branding } from '@/services/brandingService';
import { BrandingCache } from '@/features/branding/brandingCache';
import { notify } from '@/lib/toast';

const DEFAULT_NAME = 'Berth';
const key = ['branding'];

export function useBranding() {
  return useQuery({
    queryKey: key,
    queryFn: async () => {
      const branding = await brandingService.find();
      BrandingCache.write(branding);
      return branding;
    },
    placeholderData: () => BrandingCache.read(),
    staleTime: 5 * 60_000,
  });
}

export function useBrandName(): string {
  return useBranding().data?.name || DEFAULT_NAME;
}

export function useSaveBranding() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (branding: Branding) => brandingService.save(branding),
    onSuccess: (data) => {
      BrandingCache.write(data);
      client.setQueryData(key, data);
      notify.success('Branding saved');
    },
    onError: (error) => notify.error('Could not save branding', { description: error.message }),
  });
}

/** Puts the panel's tab title and icon on the document. Mounted once, at the root. */
export function useBrandingHead(): void {
  const { data } = useBranding();
  const title = data?.pageTitle || data?.name || DEFAULT_NAME;

  useEffect(() => {
    document.title = title;
  }, [title]);

  useBrandingIcon();
}

/** The branded tab icon alone, for pages that have a title of their own. */
export function useBrandingIcon(): void {
  const { data } = useBranding();
  const icon = data?.favicon || data?.logo;

  useEffect(() => {
    if (!icon) return;
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="apple-touch-icon"]')];
    const originals = links.map((link) => ({ link, href: link.getAttribute('href'), type: link.getAttribute('type') }));
    for (const link of links) {
      link.setAttribute('href', icon);
      link.setAttribute('type', 'image/png');
    }
    return () => {
      for (const { link, href, type } of originals) {
        if (href) link.setAttribute('href', href);
        if (type) link.setAttribute('type', type);
        else link.removeAttribute('type');
      }
    };
  }, [icon]);
}
