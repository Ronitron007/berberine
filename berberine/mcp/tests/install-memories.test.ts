import { describe, expect, it } from 'vitest'
import type { InstallOutcome } from '../src/creation.ts'
import { makeOutcome } from './install-outcome.ts'
import { ABSENT, makeHarness } from './kit-harness.ts'

describe('agent_memory.describe in the answers of install and reload', () => {
  const calls = (h: ReturnType<typeof makeHarness>) => [['widget_install', { dir: h.widgetDir }], ['widget_reload', { slug: 'demo' }]] as const

  it('gives the memories and tells the agent to save them, also when the kit setting does not read', async () => {
    const h = makeHarness()
    for (const setting of [ABSENT, { ...ABSENT, error: 'bad file' }]) {
      for (const [name, args] of calls(h)) {
        const answer = await h.call(setting, name, args)
        expect(answer.memories).toEqual({ save: 'the block of demo', mark: 'abc123', items: [] })
        expect(answer.nextStep).toContain('Save memories.save in your own memory')
      }
    }
  })

  it('gives no memories for a widget that is turned off', async () => {
    const off = async (): Promise<InstallOutcome> => ({ ...makeOutcome('demo'), turnedOff: { code: 'turned-off', message: 'off' } })
    const h = makeHarness({ onInstall: off, onReload: off, onMemories: () => Promise.reject(new Error('no widget')) })
    for (const [name, args] of calls(h)) {
      const answer = await h.call(ABSENT, name, args)
      expect(answer).toMatchObject({ slug: 'demo' })
      expect(Object.keys(answer).filter((key) => key.startsWith('memories'))).toEqual([])
    }
  })

  it('keeps the answer of the install when the memories can not be read, and says so', async () => {
    const h = makeHarness({ onMemories: () => Promise.reject(new Error('no storage')) })
    for (const [name, args] of calls(h)) {
      const answer = await h.call(ABSENT, name, args)
      expect(answer).toMatchObject({ slug: 'demo', application: 'applied', memoriesSkipped: expect.stringContaining('widget_describe') as string })
      expect(answer).not.toHaveProperty('memories')
      expect(answer.nextStep).not.toContain('older copy')
    }
  })
})
