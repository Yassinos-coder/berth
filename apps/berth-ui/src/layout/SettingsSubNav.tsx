import { Link, useLocation } from 'react-router-dom';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useAuth } from '@/hooks/useAuth';
import type { SettingsSection } from '@/layout/nav';
import { cn } from '@/lib/utils';

/** The settings pages, listed under Settings in the sidebar and in the phone menu. */
export function SettingsSubNav({ sections, collapsed = false }: { sections: SettingsSection[]; collapsed?: boolean }) {
  const { pathname } = useLocation();
  const { user } = useAuth();
  const canManage = user?.role === 'owner' || user?.role === 'admin';

  return (
    <ul className={cn('space-y-0.5', collapsed ? 'mt-1' : 'border-sidebar-border mt-1 ml-5 border-l pl-3')}>
      {sections
        .filter((section) => canManage || !section.managersOnly)
        .map((section) => {
          const to = `/settings/${section.id}`;
          // Plain /settings shows the first page, so that one is marked there too.
          const active = pathname === to || (pathname === '/settings' && section.id === 'general');
          const link = (
            <Link
              to={to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'focus-visible:ring-ring/40 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors outline-none focus-visible:ring-[3px]',
                'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                active && 'bg-sidebar-accent text-sidebar-accent-foreground font-medium',
                collapsed && 'justify-center px-0',
              )}
            >
              {collapsed ? (
                <>
                  <section.icon className="size-4" aria-hidden="true" />
                  <span className="sr-only">{section.label}</span>
                </>
              ) : (
                <span className="truncate">{section.label}</span>
              )}
            </Link>
          );
          return (
            <li key={section.id}>
              {collapsed ? (
                <Tooltip>
                  <TooltipTrigger asChild>{link}</TooltipTrigger>
                  <TooltipContent side="right">{section.label}</TooltipContent>
                </Tooltip>
              ) : (
                link
              )}
            </li>
          );
        })}
    </ul>
  );
}
