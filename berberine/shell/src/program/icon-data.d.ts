import type { IconNode } from 'lucide-react'

/**
 * Each icon of `lucide-react` by its Lucide name (`kit_in_programs.rules.icons`): its shapes, or the name of an icon with
 * the same shapes. `scripts/icons.ts` writes `icon-data.json`.
 */
declare const icons: Readonly<Record<string, IconNode | string>>
export default icons
