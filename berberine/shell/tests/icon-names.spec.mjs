// @vitest-environment node
/**
 * The list of Lucide names of the test gate (spec `dock`, part `dock.look.definition`). The test run gate checks
 * `window.icon` against `berberine/mcp/src/icon-names.json`, because its child process has no `lucide-react`. That list
 * must be `iconNames` of `lucide-react/dynamic` in the version of the shell, sorted. After a change of `lucide-react`,
 * this spec fails until `node berberine/mcp/src/icon-names.mjs` writes the list again (`dock.look.names`).
 * Run: corepack pnpm exec vitest run --root berberine/shell
 */
import { iconNames } from 'lucide-react/dynamic'
import { describe, expect, it } from 'vitest'
import names from '../../mcp/src/icon-names.json' with { type: 'json' }

describe('dock.look.definition: the Lucide names of the test gate', () => {
  it('are iconNames of lucide-react/dynamic of the shell, sorted', () => {
    expect(names).toEqual([...iconNames].sort())
  })
})
