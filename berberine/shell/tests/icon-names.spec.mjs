// @vitest-environment node
import { iconNames } from 'lucide-react/dynamic'
import { describe, expect, it } from 'vitest'
import names from '../../mcp/src/icon-names.json' with { type: 'json' }

describe('dock.look.definition: the Lucide names of the test gate', () => {
  it('are iconNames of lucide-react/dynamic of the shell, sorted', () => {
    expect(names).toEqual([...iconNames].sort())
  })
})
