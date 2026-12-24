import { StatusDot } from '@/components/shared/StatusDot';
import { useServers } from '@/hooks/useServersQueries';

/** How much of the fleet is reachable, visible from every screen. */
export function ServerPulse() {
  const { data } = useServers();
  if (!data?.length) return null;
  const online = data.filter((server) => server.status === 'online').length;

  return (
    <p className="text-muted-foreground flex items-center gap-2 px-3 pt-1 pb-3 text-xs">
      <StatusDot tone={online === data.length ? 'success' : 'warning'} />
      <span className="tabular-nums">
        {online} of {data.length} {data.length === 1 ? 'server' : 'servers'} online
      </span>
    </p>
  );
}
