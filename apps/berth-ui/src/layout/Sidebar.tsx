import { NavLink, useLocation } from 'react-router-dom';
import { PanelLeftClose, PanelLeft } from 'lucide-react';
import * as m from 'motion/react-m';
import { ServerPulse } from '@/layout/ServerPulse';
import { NAV_SECTIONS } from '@/layout/nav';
import { BrandMark } from '@/layout/BrandMark';
import { SettingsSubNav } from '@/layout/SettingsSubNav';
import { useUiStore } from '@/store/uiStore';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export function Sidebar() {
  const { sidebarCollapsed, toggleSidebar } = useUiStore();
  const { pathname } = useLocation();

  return (
    <aside
      className={cn(
        'bg-sidebar text-sidebar-foreground border-sidebar-border sticky top-0 hidden h-screen shrink-0 flex-col border-r transition-[width] duration-200 md:flex',
        sidebarCollapsed ? 'w-[68px]' : 'w-60',
      )}
    >
      <div
        className={cn(
          'flex h-14 items-center border-b border-sidebar-border px-4',
          sidebarCollapsed && 'justify-center px-0',
        )}
      >
        <BrandMark collapsed={sidebarCollapsed} />
      </div>

      <nav
        aria-label="Main navigation"
        className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-3 py-5"
      >
        {NAV_SECTIONS.map((section, i) => (
          <div key={i} className="space-y-1">
            {section.title && !sidebarCollapsed ? (
              <p className="text-muted-foreground px-3 pb-1 text-[11px] font-semibold tracking-wider uppercase">
                {section.title}
              </p>
            ) : null}
            {section.items.map((item) => {
              const open = Boolean(item.children) && pathname.startsWith(item.to);
              const link = (
                <NavLink
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'group relative isolate flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      'focus-visible:ring-ring/40 outline-none focus-visible:ring-[3px]',
                      'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                      isActive && 'text-sidebar-accent-foreground',
                      isActive && !open && 'hover:bg-transparent',
                      sidebarCollapsed && 'justify-center px-0',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {/* With its pages open, the page carries the highlight instead. */}
                      {isActive && !open ? (
                        <m.span
                          layoutId="nav-indicator"
                          aria-hidden="true"
                          className="bg-sidebar-accent absolute inset-0 -z-10 rounded-md"
                          transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                        />
                      ) : null}
                      <item.icon
                        className={cn('size-4.5 shrink-0', isActive && 'text-sidebar-primary')}
                        aria-hidden="true"
                      />
                      {!sidebarCollapsed ? <span>{item.label}</span> : null}
                    </>
                  )}
                </NavLink>
              );

              return (
                <div key={item.to}>
                  {sidebarCollapsed ? (
                    <Tooltip>
                      <TooltipTrigger asChild>{link}</TooltipTrigger>
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  ) : (
                    link
                  )}
                  {open && item.children ? <SettingsSubNav sections={item.children} collapsed={sidebarCollapsed} /> : null}
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-sidebar-border border-t p-3">
        {sidebarCollapsed ? null : <ServerPulse />}
        <button
          type="button"
          onClick={toggleSidebar}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!sidebarCollapsed}
          className={cn(
            'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-ring/40 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px]',
            sidebarCollapsed && 'justify-center px-0',
          )}
        >
          {sidebarCollapsed ? (
            <PanelLeft className="size-4.5" aria-hidden="true" />
          ) : (
            <>
              <PanelLeftClose className="size-4.5" aria-hidden="true" />
              <span>Collapse</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
