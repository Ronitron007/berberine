// listen_loop.hints: the hints that an agent meets in the answers of install, reload, and describe, and the loop text.
// Run: corepack pnpm exec vitest run --root berberine/mcp tests/listen-hints.test.ts
import { describe, expect, it } from 'vitest'
import { AWAIT_DESCRIPTION, AWAIT_TIMEOUT_NEXT_STEP, INTERACT_GUIDE, LISTEN_HINT, SERVER_INSTRUCTIONS, SLOT_HINT, useHint } from '../src/interact-guide.ts'
import { DESIGN_GUIDE } from '../src/design-guide.ts'

describe('listen_loop.hints', () => {
  it('tells the agent to tell the user in plain words before it listens, and never to name the tool to the user', () => {
    expect(LISTEN_HINT).toContain('tell the user in plain words')
    expect(LISTEN_HINT).toContain('Never name widget_await to the user')
  })

  it.each([
    ['connect', SERVER_INSTRUCTIONS],
    ['tool description', AWAIT_DESCRIPTION],
    ['interact guide', INTERACT_GUIDE],
  ])('explains who wakes the main agent and who answers in %s', (_, text) => {
    expect(text).toContain('lower-cost model')
    expect(text).toContain('background sub-agent')
    expect(text).toContain('wake the main agent with the change and cursor')
    expect(text).toContain('keep your turn open')
    expect(text).toContain('call widget_await yourself')
    expect(text).toContain('reply in the widget')
    expect(text).toContain('resume from the returned cursor')
  })

  it('starts with the condition, gives the short rule, and names the part of the guide with the rest (agent_fixes.listen)', () => {
    expect(LISTEN_HINT).toMatch(/^Listen only when the user must answer you through this widget\./)
    expect(LISTEN_HINT).toContain('call widget_await in a loop')
    expect(LISTEN_HINT).toContain('"Keep listening" of widget_guide with mode "interact"')
    expect(LISTEN_HINT.length).toBeLessThan(400)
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

  it('points listeners to the result fields for a matching event', () => {
    for (const text of [AWAIT_DESCRIPTION, INTERACT_GUIDE]) {
      expect(text).toContain('result.status')
      expect(text).toContain('"changed"')
      expect(text).toContain('result.changes')
      expect(text).toContain('result.cursor')
    }
  })

  it('names no look action in the Slot guide', () => {
    expect(DESIGN_GUIDE).not.toContain('Call look')
    expect(DESIGN_GUIDE).toContain('seen.rev === rev')
  })
})
