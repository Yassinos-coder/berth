import { Link } from 'react-router-dom';
import { Cpu, ExternalLink, GitPullRequest, Gauge, Globe, MemoryStick, Server } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ServiceStateBadge } from '@/components/shared/StatusBadge';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { KIND_META, sourceSummary } from '@/features/services/serviceMeta';
import { Format } from '@/lib/format';
import { ProxyHostUrl } from '@/features/proxy-hosts/utils/proxyHostUrl';
import type { ProxyHost, Service } from '@/interfaces';

export function ServiceCard({
  service,
  hosts,
}: {
  service: Service;
  hosts?: ProxyHost[];
}) {
  const { icon: Icon, label } = KIND_META[service.kind];
  const shownDomains: { key: string; label: string; href: string }[] =
    hosts && hosts.length > 0
      ? hosts.map((host) => ({
          key: host.id,
          label: ProxyHostUrl.label(host),
          href: ProxyHostUrl.href(host),
        }))
      : service.domain
        ? [
            {
              key: service.domain,
              label: service.domain,
              href: ProxyHostUrl.legacyHref(service.domain),
            },
          ]
        : [];

  return (
    <div className="group grid min-w-0">
      <Card className="hover:border-primary/50 relative min-w-0 gap-3 p-5 transition-[border-color,translate] duration-200 hover:-translate-y-0.5">
        <div className="flex min-w-0 items-start gap-3">
          <Icon className="text-muted-foreground mt-1 size-5 shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p
              className="group-hover:text-primary font-display truncate text-lg font-semibold transition-colors"
              title={service.name}
            >
              <Link
                to={`/services/${service.id}`}
                className="focus-visible:after:ring-ring/50 outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-[3px]"
              >
                {service.name}
              </Link>
            </p>
            <p className="text-muted-foreground flex items-center gap-1 text-xs">
              {service.prNumber ? (
                <>
                  <GitPullRequest className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Preview #{service.prNumber}</span>
                </>
              ) : (
                <span className="truncate">{label}</span>
              )}
            </p>
          </div>
        </div>

        {/* Their own row, on every card: a second badge never takes width from the name or adds a line. */}
        <div className="flex">
          <ServiceStateBadge state={service.state} activeDeployment={service.activeDeployment} />
        </div>

        <p className="text-muted-foreground flex items-center gap-2 truncate font-mono text-xs">
          <span className="truncate">{sourceSummary(service.source)}</span>
          {service.config ? (
            <Badge
              variant={service.config.overrides.length > 0 ? 'warning' : 'secondary'}
              className="shrink-0 font-mono"
              title={
                service.config.overrides.length > 0
                  ? `${service.config.overrides.length} setting(s) changed in Berth over ${service.config.path}`
                  : `Follows ${service.config.path}`
              }
            >
              {service.config.path.split('/').pop()}
              {service.config.overrides.length > 0 ? ` +${service.config.overrides.length}` : ''}
            </Badge>
          ) : null}
        </p>

        {shownDomains.length > 0 ? (
          <div className="flex flex-col gap-0.5">
            {shownDomains.slice(0, 2).map((domain) => (
              <a
                key={domain.key}
                href={domain.href}
                target="_blank"
                rel="noreferrer"
                translate="no"
                className="text-primary relative z-10 inline-flex w-fit max-w-full items-center gap-1 text-xs hover:underline"
              >
                <Globe className="size-3 shrink-0" aria-hidden="true" />
                <span className="truncate">{domain.label}</span>
                <ExternalLink className="size-3 shrink-0 opacity-60" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ))}
            {shownDomains.length > 2 ? (
              <span className="text-muted-foreground text-xs">
                +{shownDomains.length - 2} more
              </span>
            ) : null}
          </div>
        ) : null}

        {service.lastSmartResourceAt ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="border-warning/30 bg-warning/10 text-warning inline-flex w-fit items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium">
                <Gauge className="size-3" aria-hidden="true" />
                Memory raised to {Format.bytes(service.resources.memoryMb)}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              Smart resources raised the memory limit{' '}
              {Format.relativeTime(service.lastSmartResourceAt)}
            </TooltipContent>
          </Tooltip>
        ) : null}

        <div className="border-border/60 text-muted-foreground relative mt-auto flex items-center gap-4 border-t pt-3 font-mono text-xs">
          {/* Drawn over the divider, so a deploy starting or ending moves nothing. */}
          {service.activeDeployment === 'building' || service.activeDeployment === 'deploying' ? (
            <div
              className="bg-muted working-bar absolute inset-x-0 -top-0.5 h-[3px] overflow-hidden rounded-full"
              aria-hidden="true"
            />
          ) : null}
          <span className="inline-flex min-w-0 items-center gap-1">
            <Server className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{service.serverName}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Cpu className="size-3.5 shrink-0" aria-hidden="true" />
            {Format.percent(service.usage.cpuPct)}
          </span>
          <span className="inline-flex items-center gap-1">
            <MemoryStick className="size-3.5 shrink-0" aria-hidden="true" />
            {Format.bytes(service.usage.memMb)}
          </span>
        </div>
      </Card>
    </div>
  );
}
