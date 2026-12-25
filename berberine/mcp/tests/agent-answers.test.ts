import { expect, it } from 'vitest'
import { createGuideText } from '../src/create-guide.ts'
import { INTERACT_GUIDE, SERVER_INSTRUCTIONS } from '../src/interact-guide.ts'

it('distinguishes interactive work from direct answers and prioritises reuse', () => {
  expect(SERVER_INSTRUCTIONS).toContain('Answer one-off questions directly')
  expect(SERVER_INSTRUCTIONS).toContain('Inspect existing widgets before creating')
  expect(INTERACT_GUIDE).toContain('preserve saved inputs')
})

it('sends an agent to the widgets before it answers a request to see something or builds a page', () => {
  const first = 'When the user asks to see, draw, or make something, do this before you answer in chat or build a page'
  expect(SERVER_INSTRUCTIONS).toContain(first)
  expect(SERVER_INSTRUCTIONS.indexOf(first)).toBeLessThan(SERVER_INSTRUCTIONS.indexOf('Answer one-off questions directly'))
  expect(INTERACT_GUIDE).toContain('use the widget that shows it, and do not build a page of your own')
})

it('separates snapshots, local links and decisions that need an agent', () => {
  expect(INTERACT_GUIDE).toContain('read once and apply once')
  expect(INTERACT_GUIDE).toContain('shared: true')
  expect(INTERACT_GUIDE).toContain('If the source has no shared query that matches, offer a snapshot')
  expect(INTERACT_GUIDE).toContain('To add a link, follow the create guide')
  expect(INTERACT_GUIDE).toContain('Never widen sharing without permission')
  expect(INTERACT_GUIDE).toContain('Changes can coalesce')
  expect(INTERACT_GUIDE).toContain('check each call outcome')
  expect(INTERACT_GUIDE).toContain('Stopping AI replies leaves local actions and subscriptions running')
})

it('lists the steps that agents miss before they answer, in order', () => {
  const steps = ['1. Pick the mode.', '2. Call widget_list.', '3. Look for slot: true.', '4. Look for shared.', '5. Decide if you listen.']
  const at = steps.map((step) => INTERACT_GUIDE.indexOf(step))
  expect(at.every((index) => index >= 0)).toBe(true)
  expect([...at].sort((a, b) => a - b)).toEqual(at)
  expect(INTERACT_GUIDE.indexOf('## Before you answer')).toBeLessThan(INTERACT_GUIDE.indexOf('## Steps'))
})

it('says when to listen and when not to listen', () => {
  expect(SERVER_INSTRUCTIONS).toContain('Listen only when the user must answer you through a widget')
  expect(INTERACT_GUIDE).toContain('Do not listen when the widget works by itself')
  expect(SERVER_INSTRUCTIONS).toContain('widget_list shows each widget with a Slot')
})

it('documents links in the create guide, in version A and version B, so the interact guide can send agents there', () => {
  for (const askFirst of [true, false]) {
    const guide = createGuideText('', ['stat'], askFirst)
    expect(guide).toContain('## Link to another widget')
    expect(guide).toContain('add subscriptions: { source, query, mutation }')
    expect(guide).toContain('set shared: true on a query that takes {}')
  }
})
