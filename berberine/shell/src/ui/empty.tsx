import type { ReactNode } from "react";

import { clsx } from "clsx";

// berberine `kit_components.frame`: what a page shows when there is nothing. It is plain markup: UI SDK has no control for
// it. The catalog `shadcn-widgets@1` draws its Empty with it, so it loads no UI SDK (`ui_sdk.lazy`).

export interface EmptyProps {
  /** What is not there, in one line, such as "No messages yet". */
  title: string;
  /** What a person can do about it, in a short sentence. */
  hint?: string;
  /** One icon above the title, such as `<Inbox />`. A screen reader does not hear it. */
  icon?: ReactNode;
  /** One Button, such as "New note". */
  action?: ReactNode;
  /** Layout classes. With `h-full`, it stands in the middle of a Page. */
  className?: string;
}

/** A page often writes `action={ready && <Button />}`, and `false` draws nothing. */
const nothing = (part: ReactNode) => part === undefined || part === null || typeof part === "boolean";

function Empty({ title, hint, icon, action, className }: EmptyProps) {
  return (
    <div className={clsx("flex min-w-0 flex-col items-center justify-center gap-1 py-4 text-center wrap-anywhere", className)} data-brne="empty">
      {nothing(icon) ? null : <span aria-hidden="true" className="mb-1 inline-flex text-muted-foreground [&_svg]:size-6">{icon}</span>}
      <span className="text-sm font-medium">{title}</span>
      {hint === undefined ? null : <span className="text-xs text-muted-foreground">{hint}</span>}
      {nothing(action) ? null : <div className="mt-2">{action}</div>}
    </div>
  );
}

export { Empty };
