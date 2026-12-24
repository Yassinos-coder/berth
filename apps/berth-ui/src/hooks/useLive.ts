import { useEffect, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { LiveCache } from '@/lib/liveCache';
import { liveSocket } from '@/lib/liveSocket';

/** Refetching while the live socket is up only covers a message that never arrived. */
const BACKSTOP_MS = 30_000;

/** Keeps the signed-in app current. Mount once. */
export function useLiveUpdates() {
  const client = useQueryClient();
  useEffect(
    () =>
      liveSocket.start({
        message: (message) => LiveCache.apply(client, message),
        connected: () => void client.invalidateQueries(),
        signedOut: () => void client.invalidateQueries({ queryKey: ['auth', 'me'] }),
      }),
    [client],
  );
}

/** The polling interval to use: `fallbackMs` only while the live socket is down. */
export function useLiveInterval(fallbackMs: number): number {
  const connected = useSyncExternalStore(liveSocket.subscribe, liveSocket.isConnected);
  return connected ? BACKSTOP_MS : fallbackMs;
}

/** Asks for this service's log lines and metrics while the component is shown. */
export function useWatchService(serviceId: string) {
  useEffect(() => (serviceId ? liveSocket.watch(serviceId) : undefined), [serviceId]);
}
