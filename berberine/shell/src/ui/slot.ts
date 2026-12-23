import type { ReactNode } from "react";

/** A page often writes `action={ready && <Button />}`, and `false` draws nothing. */
export const nothing = (part: ReactNode) => part === undefined || part === null || typeof part === "boolean";
