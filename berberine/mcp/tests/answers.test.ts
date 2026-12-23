// agent_fixes.answers: the fields that the answers for an agent add or leave out, and the wait that can not end.
// Run: corepack pnpm exec vitest run --root berberine/mcp tests/answers.test.ts
import type { WidgetActionDescription } from '@berberine/widgets'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { agentAction, argsError, ignoredInput, withIgnored } from '../src/answers.ts'
import { missingMutation } from '../src/await-filter.ts'
import { AWAIT_DESCRIPTION, BY_RULE, FRONT_RULE, INTERACT_GUIDE, SERVER_INSTRUCTIONS } from '../src/interact-guide.ts'
import { ReachError } from '../src/reach.ts'

const action = (name: string, kind: 'query' | 'mutation', description = `Do ${name}.`): WidgetActionDescription => ({ name, kind, description, args: { type: 'object' }, returns: { type: 'number' } })

describe('agent_fixes.ignored: the answer names the fields that the tool dropped', () => {
  const schema = z.object({ slug: z.string() })

  it('names each unknown top-level field, and nothing for a strict, a loose, or a missing input', () => {
    expect(ignoredInput(schema, { slug: 'a', slugs: ['b'], kind: 1 })).toEqual(['slugs', 'kind'])
    expect(ignoredInput(schema, { slug: 'a' })).toEqual([])
    expect(ignoredInput(schema, undefined)).toEqual([])
    expect(ignoredInput(schema.strict(), { slugs: 1 })).toEqual([])
    expect(ignoredInput(schema.loose(), { slugs: 1 })).toEqual([])
  })

  it('adds the names to the text and to the structured content, and changes no answer with nothing dropped', () => {
    const answer = { content: [{ type: 'text' as const, text: '{"rev":1}' }], structuredContent: { rev: 1 } }
    expect(withIgnored(answer, [])).toBe(answer)
    const named = withIgnored(answer, ['slugs'])
    expect(named.structuredContent).toEqual({ rev: 1, ignored: ['slugs'] })
    expect(named.content).toEqual([{ type: 'text', text: JSON.stringify(named.structuredContent) }])
  })

  it('gives at most 20 names, and then the number of the others', () => {
    const names = Array.from({ length: 2000 }, (_, index) => `field${String(index)}`)
    const ignored = (count: number) => withIgnored({ content: [], structuredContent: {} }, names.slice(0, count)).structuredContent?.ignored
    expect(ignored(20)).toEqual(names.slice(0, 20))
    expect(ignored(2000)).toEqual([...names.slice(0, 20), 'and 1980 more'])
  })

  it('keeps the image of an answer with no structured content', () => {
    const image = { type: 'image' as const, data: '', mimeType: 'image/png' }
    expect(withIgnored({ content: [image] }, ['slugs']).content).toEqual([image, { type: 'text', text: '{"ignored":["slugs"]}' }])
  })
})

describe('agent_fixes.describe: an action that only the page calls', () => {
  it('keeps its name, kind, and description, and any other action keeps each field', () => {
    const page = action('sync', 'mutation', 'Only for the page: save an edit.')
    expect(agentAction(page)).toEqual({ name: 'sync', kind: 'mutation', description: page.description })
    const own = action('add', 'mutation')
    expect(agentAction(own)).toBe(own)
  })
})

describe('agent_fixes.errors: invalid-args of an action', () => {
  const refused = Object.assign(new Error('text: expected string'), { name: 'WidgetError', code: 'invalid-args' })

  it('gives the args schema', () => {
    const schema = { type: 'object', properties: { text: { type: 'string' } } }
    expect(argsError(refused, () => schema)).toMatchObject({ code: 'invalid-args', message: refused.message, detail: { args: schema } })
  })

  it('leaves out a schema over 4,000 characters, and one that does not read, and names widget_describe', () => {
    for (const read of [() => ({ description: 'x'.repeat(4_000) }), () => { throw new Error('no schema') }]) {
      const error = argsError(refused, read)
      expect(error).toBeInstanceOf(ReachError)
      expect(error).toMatchObject({ detail: {}, nextStep: expect.stringContaining('widget_describe') })
    }
  })

  it('gives any other error back', () => {
    const other = Object.assign(new Error('gone'), { name: 'WidgetError', code: 'unknown-widget' })
    expect(argsError(other, () => ({}))).toBe(other)
  })
})

describe('agent_fixes.await: a wait for an action that no widget has', () => {
  const widgets: Record<string, Parameters<typeof missingMutation>[1] extends (slug: string) => infer R ? R : never> = {
    a: { actions: [action('get', 'query'), action('add', 'mutation')] },
    b: { actions: [action('get', 'query')] },
    safe: { off: { reason: 'safe-mode', message: 'off' }, actions: [] },
  }
  const find = (slug: string) => {
    const widget = widgets[slug]
    if (widget === undefined) throw new Error(`unknown widget ${slug}`)
    return widget
  }

  it('names the mutations of each widget, also when the name is a query', () => {
    expect(missingMutation({ slugs: ['a'], actions: ['ad'], kinds: ['state', 'call'] }, find)).toMatch(/"ad"; the mutations of a are add$/)
    expect(missingMutation({ slugs: ['a', 'b'], actions: ['get'], kinds: ['call'] }, find)).toMatch(/a are add; the mutations of b are none$/)
  })

  it('says nothing when one widget has one of the names, with no slugs, with no actions, with a kind that has no action, with each kind, and in safe mode', () => {
    for (const filters of [
      { slugs: ['b', 'a'], actions: ['nope', 'add'], kinds: ['call'] },
      { actions: ['nope'], kinds: ['call'] },
      { slugs: ['a'], kinds: ['call'] },
      { slugs: [], actions: ['nope'], kinds: ['call'] },
      { slugs: ['a'], actions: [], kinds: ['call'] },
      { slugs: ['a'], actions: ['nope'], kinds: ['removed'] },
      { slugs: ['a'], actions: ['nope'], kinds: ['added', 'call'] },
      { slugs: ['a'], actions: ['nope'] },
      { slugs: ['a', 'safe'], actions: ['nope'], kinds: ['call'] },
    ]) expect(missingMutation(filters, find)).toBeUndefined()
  })
})

describe('agent_fixes.first_text, agent_fixes.by: the texts', () => {
  it('starts with the three calls together, names one load of the tools, keeps modes first for a later choice, and is no longer than before', () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/^To use Berberine, call berberine_modes, widget_guide with mode interact, and widget_list together\./)
    expect(SERVER_INSTRUCTIONS).toContain('in one request')
    expect(SERVER_INSTRUCTIONS).toContain('Before another mode, call berberine_modes first')
    expect(SERVER_INSTRUCTIONS.length).toBeLessThanOrEqual(1036)
  })

  it('says what page, a subscription, seen, and measured mean, and that minimised false brings a window to the front', () => {
    for (const text of ['page is the window of the widget', 'subscription:<slug>', 'seen and measured']) expect(BY_RULE).toContain(text)
    expect(INTERACT_GUIDE).toContain(BY_RULE)
    expect(INTERACT_GUIDE).toContain(FRONT_RULE)
    expect(AWAIT_DESCRIPTION).toContain('unknown-action')
  })
})
