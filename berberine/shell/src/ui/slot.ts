import type { ReactNode } from "react";

// berberine `kit_components.frame`: the rule of each slot of a part. A page uses the parts, not this file.

/** A page often writes `action={ready && <Button />}`, and `false` draws nothing. */
export const nothing = (part: ReactNode) => part === undefined || part === null || typeof part === "boolean";
