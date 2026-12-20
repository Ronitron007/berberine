// listen_loop.hints: the hints that an agent meets in the answers of install, reload, and describe, and the loop text.
// Run: corepack pnpm exec vitest run --root berberine/mcp tests/listen-hints.test.ts
import { describe, expect, it } from 'vitest'
import { AWAIT_DESCRIPTION, AWAIT_TIMEOUT_NEXT_STEP, INTERACT_GUIDE, LISTEN_HINT, SERVER_INSTRUCTIONS, SLOT_HINT, useHint } from '../src/interact-guide.ts'
import { DESIGN_GUIDE } from '../src/design-guide.ts'

describe('listen_loop.hints', () => {
  it('tells the agent to tell the user in plain words before it listens, and never to name the tool to the user', () => {
    expect(LISTEN_HINT).toContain('tell the user in plain words')
    expect(LISTEN_HINT).toContain('Never name widget_await to the user')
    expect(LISTEN_HINT).toContain('helper agent')
  })

  it('points to the Slot, and to adding one when the widget has none', () => {
    expect(SLOT_HINT).toContain('Slot')
    expect(useHint(true)).toContain('This widget has a Slot')
    expect(useHint(false)).toContain('This widget has no Slot')
    for (const hint of [useHint(true), useHint(false)]) expect(hint).toContain(LISTEN_HINT)
  })

  it('makes listening a loop until the task is done, in each text that an agent reads', () => {
    for (const text of [SERVER_INSTRUCTIONS, AWAIT_DESCRIPTION, AWAIT_TIMEOUT_NEXT_STEP, INTERACT_GUIDE]) {
      expect(text).toContain('widget_await')
      expect(text).toContain('the task is done')
    }
    expect(INTERACT_GUIDE).toContain('## Keep listening')
  })

  it('names no look action in the Slot guide', () => {
    expect(DESIGN_GUIDE).not.toContain('Call look')
    expect(DESIGN_GUIDE).toContain('seen.rev === rev')
  })
})
