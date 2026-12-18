import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as React from "react";

import { clsx } from "clsx";

// The shadcn tabs (new-york v4) on @radix-ui/react-tabs. berberine: clsx in place of cn, as in the other pieces.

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
        "brne-well text-muted-foreground inline-flex h-8 w-fit items-center justify-center rounded-md p-[2px] border border-input",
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
        "data-[state=active]:bg-background data-[state=active]:border-input text-foreground inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-sm border border-transparent px-2 py-1 text-xs font-semibold whitespace-nowrap transition-all outline-none focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-45 data-[state=active]:brne-raised [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content data-slot="tabs-content" className={clsx("flex-1 outline-none", className)} {...props} />;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
