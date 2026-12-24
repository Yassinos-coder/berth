import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PublicStatus } from '@/features/status/PublicStatus';
import { statusService } from '@/services/statusService';
import '@/fonts';

// The entry for a custom status domain. Kept apart from the panel: it must not pull in sign-in code.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <PublicStatus queryKey={['public-status']} load={() => statusService.forHost()} />
    </QueryClientProvider>
  </StrictMode>,
);
