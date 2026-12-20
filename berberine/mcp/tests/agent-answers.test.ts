import { expect, it } from 'vitest'
import { INTERACT_GUIDE, SERVER_INSTRUCTIONS } from '../src/interact-guide.ts'

it('distinguishes interactive work from direct answers and prioritises reuse', () => {
  expect(SERVER_INSTRUCTIONS).toContain('Answer one-off questions directly')
  expect(SERVER_INSTRUCTIONS).toContain('Inspect existing widgets before creating')
  expect(INTERACT_GUIDE).toContain('preserve saved inputs')
})

it('separates snapshots, local links and decisions that need an agent', () => {
  expect(INTERACT_GUIDE).toContain('read once and apply once')
  expect(INTERACT_GUIDE).toContain('shared: true')
  expect(INTERACT_GUIDE).toContain('If either is missing, offer a snapshot')
  expect(INTERACT_GUIDE).toContain('Never widen sharing without permission')
  expect(INTERACT_GUIDE).toContain('Changes can coalesce')
  expect(INTERACT_GUIDE).toContain('check each call outcome')
  expect(INTERACT_GUIDE).toContain('Stopping AI replies leaves local actions and subscriptions running')
})
