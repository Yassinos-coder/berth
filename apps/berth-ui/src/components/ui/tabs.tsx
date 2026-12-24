import * as React from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';

function Tabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn('flex flex-col gap-2', className)}
      {...props}
    />
  );
}

function TabsList({
  className,
  children,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  const list = React.useRef<HTMLDivElement>(null);
  const indicator = useActiveTabIndicator(list);

  return (
    <TabsPrimitive.List
      ref={list}
      data-slot="tabs-list"
      className={cn(
        'bg-muted text-muted-foreground relative isolate inline-flex h-9 w-fit items-center justify-center rounded-lg p-[3px]',
        className,
      )}
      {...props}
    >
      {indicator ? (
        <span
          aria-hidden="true"
          className="bg-card pointer-events-none absolute top-0 left-0 -z-10 rounded-[7px] shadow-sm transition-[translate,width,height] duration-200 ease-out"
          style={indicator}
        />
      ) : null}
      {children}
    </TabsPrimitive.List>
  );
}

/** Where the active trigger sits, so one highlight can slide between tabs. */
function useActiveTabIndicator(list: React.RefObject<HTMLDivElement | null>) {
  const [box, setBox] = React.useState<React.CSSProperties>();

  React.useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const measure = () => {
      const active = element.querySelector<HTMLElement>('[data-state="active"]');
      if (!active) return setBox(undefined);
      setBox({
        translate: `${active.offsetLeft}px ${active.offsetTop}px`,
        width: active.offsetWidth,
        height: active.offsetHeight,
      });
    };
    measure();
    const mutations = new MutationObserver(measure);
    mutations.observe(element, { subtree: true, childList: true, attributeFilter: ['data-state'] });
    const resizes = new ResizeObserver(measure);
    resizes.observe(element);
    return () => {
      mutations.disconnect();
      resizes.disconnect();
    };
  }, [list]);

  return box;
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        "data-[state=active]:text-foreground focus-visible:ring-ring/40 inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-[7px] border border-transparent px-2.5 py-1 text-sm font-medium whitespace-nowrap transition-colors focus-visible:ring-[3px] focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        'focus-visible:ring-ring/40 flex-1 rounded-md outline-none focus-visible:ring-[3px]',
        className,
      )}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
