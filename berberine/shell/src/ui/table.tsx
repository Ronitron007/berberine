"use client";

import * as React from "react";

import { clsx } from "clsx";
import { Opening, useArrival } from "./arrival.ts";

/**
 * Rows and columns of values, with a head.
 * @match-words table, data grid, rows and columns, data table
 * @match-rule tag=table
 * @program Table
 */
function Table({ className, children, ...props }: React.ComponentProps<"table">) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      <table
        data-slot="table"
        className={clsx("w-full caption-bottom brne-text-body", className)}
        {...props}
      >
        <Opening>{children}</Opening>
      </table>
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead data-slot="table-header" className={clsx("[&_tr]:border-b-(length:--brne-divider-thick,1px)", className)} {...props} />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={clsx("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={clsx("border-t-(length:--brne-divider-thick,1px) bg-muted/50 font-medium [&>tr]:last:border-b-0", className)}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  const arrival = useArrival();
  return (
    <tr
      data-slot="table-row"
      className={clsx(
        arrival,
        "border-b-(length:--brne-divider-thick,1px) transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={clsx(
        "h-(--brne-row-height,--spacing(10)) px-(--brne-row-side,--spacing(2)) text-left align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={clsx(
        "h-(--brne-row-height,auto) [--brne-pad:min(--spacing(2),calc((var(--brne-row-height,--spacing(10))-1.25rem)/2))_var(--brne-row-side,--spacing(2))] p-(--brne-pad) align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={clsx("mt-4 brne-text-body text-muted-foreground", className)}
      {...props}
    />
  );
}

export { Table, TableBody, TableCaption, TableCell, TableFooter, TableHead, TableHeader, TableRow };
