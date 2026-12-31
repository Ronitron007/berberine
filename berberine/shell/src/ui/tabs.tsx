import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as React from "react";

import { clsx } from "clsx";
import { Opening } from "./arrival.ts";

/**
 * A few views of one page, with a tab for each. For open files, use closable-tabs.
 * @match-words tabs, tab bar, view tabs, tab list
 * @match-rule role=tablist
 * @program later: programs.frame
 */
function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root data-slot="tabs" className={clsx("flex flex-col gap-2", className)} {...props} />;
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={clsx(
        "brne-track brne-tabs inline-flex h-(--brne-tabs-height,max(30px,--spacing(8))) max-w-(--brne-tabs-most,none) min-w-min items-center justify-center gap-(--brne-tabs-gap,0px) rounded-md p-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={clsx(
        "brne-choice inline-flex h-[calc(100%-1px)] min-h-[min(100%,24px)] flex-1 items-center justify-center gap-1.5 rounded-sm px-(--brne-tabs-side,--spacing(2)) py-1 brne-text-control-small whitespace-nowrap transition-all focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:-outline-offset-(--brne-focus-width,2px) focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-(--brne-fade,45%) [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-(--brne-icon-normal,--spacing(4))",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, children, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={clsx("flex-1 rounded-sm focus-visible:outline-(length:--brne-focus-width,2px) focus-visible:outline-offset-(--brne-focus-gap,3px) focus-visible:outline-focus", className)} {...props}><Opening>{children}</Opening></TabsPrimitive.Content>;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
