/** Two independent Cordis registrations in the real widget runtime. */
import { expect, it, vi } from 'vitest'
import { z } from 'zod'
import { ctx } from './runtime-fixture.ts'

const base = (slug: string) => ({ slug, title: slug, program: 'root = Card([])', initialState: { hue: 5 } })
const link = (source: string) => ({ source, query: 'palette', mutation: 'paint' })
const palette = z.object({ value: z.number() })

function mount(slug: string, source?: string, shared = true, read = async (hue: number) => hue) {
  return ctx.widgets.register({
    ...base(slug),
    subscriptions: source ? [link(source)] : [],
    actions: [
      { name: 'palette', kind: 'query', shared, handler: (_, w) => read(w.state.hue) },
      { name: 'paint', kind: 'mutation', args: palette, handler: ({ value }, w) => w.update(() => ({ hue: value })) },
    ],
  })
}

const set = (hue: number) => ctx.widgets.update('brand', () => ({ hue }))
const current = (slug: string) => ctx.widgets.get(slug)
const painted = (slug: string, hue: number) => vi.waitFor(() => expect(current(slug).data).toEqual({ hue }))

it('syncs on late registration, propagates a chain and reconnects after replacement', async () => {
  mount('poster', 'pack')
  mount('pack', 'brand')
  const stop = mount('brand')
  await set(47)
  await painted('poster', 47)
  expect(ctx.widgets.describe('brand').actions[0]).toMatchObject({ shared: true })
  expect(ctx.widgets.describe('pack').subscriptions).toEqual([link('brand')])
  await stop()
  mount('brand', undefined, true, async (hue) => hue + 1)
  await painted('poster', 48)
})

it('syncs immediately, skips unchanged answers and stops on disposal', async () => {
  mount('brand')
  await set(24)
  const stop = mount('pack', 'brand')
  await painted('pack', 24)
  const rev = current('pack').rev
  await set(24)
  await set(66)
  await painted('pack', 66)
  expect(current('pack').rev).toBe(rev + 1)
  await stop()
  mount('pack')
  await set(76)
  await painted('brand', 76)
  expect(current('pack').rev).toBe(rev + 1)
})

it('rejects cycles, duplicate links, invalid local actions and shared mutations', () => {
  mount('pack', 'brand')
  mount('poster', 'pack')
  expect(() => mount('brand', 'poster')).toThrow(/cycle/)
  expect(() => mount('self', 'self')).toThrow(/itself/)
  const paint = { name: 'paint', kind: 'mutation' as const, handler: () => null }
  expect(() => ctx.widgets.register({ ...base('bad'), subscriptions: [link('brand'), link('brand')], actions: [paint] })).toThrow(/repeat/)
  expect(() => ctx.widgets.register({ ...base('bad'), subscriptions: [link('brand')], actions: [] })).toThrow(/mutation/)
  expect(() => ctx.widgets.register({ ...base('bad'), actions: [{ ...paint, shared: true }] })).toThrow(/query/)
})

it('never invokes an unshared query and recovers when the source opts in', async () => {
  const read = vi.fn(async (n: number) => n)
  const stop = mount('brand', undefined, false, read)
  mount('pack', 'brand')
  await set(71)
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(read).not.toHaveBeenCalled()
  await stop()
  mount('brand')
  await painted('pack', 71)
})

it('coalesces changes during a pending read without blocking the source', async () => {
  const gate = Promise.withResolvers<void>()
  const read = vi.fn(async (n: number) => { await gate.promise; return n })
  mount('brand', undefined, true, read)
  mount('pack', 'brand')
  await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
  await Promise.all([set(11), set(22), set(33)])
  gate.resolve()
  await painted('pack', 33)
  expect(read).toHaveBeenCalledTimes(2)
})

it('discards late answers from a replaced source', async () => {
  const gate = Promise.withResolvers<number>()
  const read = vi.fn(() => gate.promise)
  const stop = mount('brand', undefined, true, read)
  mount('pack', 'brand')
  await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
  await stop()
  mount('brand', undefined, true, async () => 46)
  gate.resolve(84)
  await painted('pack', 46)
  expect(current('pack').rev).toBe(1)
})

it('keeps the source independent of a failed delivery and retries the same value on the next commit', async () => {
  const attempts = vi.fn()
  mount('brand')
  ctx.widgets.register({
    ...base('poster'),
    subscriptions: [link('brand')],
    actions: [{
      name: 'paint', kind: 'mutation', args: palette,
      async handler({ value }, w) {
        attempts(value)
        await w.update(() => ({ hue: value }))
        if (attempts.mock.calls.length === 1) throw new Error('delivery failed')
      },
    }],
  })
  await vi.waitFor(() => expect(attempts).toHaveBeenCalledOnce())
  expect(current('poster').rev).toBe(0)
  await set(5)
  await vi.waitFor(() => expect(current('poster').rev).toBe(1))
  expect(attempts).toHaveBeenCalledTimes(2)
})

it('removes a pending subscription when its target goes away', async () => {
  const gate = Promise.withResolvers<number>()
  const read = vi.fn(() => gate.promise)
  mount('brand', undefined, true, read)
  const before = ctx.widgets.listening()
  const stop = mount('pack', 'brand')
  await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
  await stop()
  expect(ctx.widgets.listening()).toBe(before)
  mount('pack')
  gate.resolve(30)
  await new Promise<void>((resolve) => setImmediate(resolve))
  expect(current('pack').rev).toBe(0)
})

it('refreshes both subscribers without delivering an unchanged projection twice', async () => {
  const read = vi.fn(async (hue: number) => Math.floor(hue / 10))
  mount('brand', undefined, true, read)
  mount('pack', 'brand')
  mount('poster', 'brand')
  await Promise.all([painted('pack', 0), painted('poster', 0)])
  await set(9)
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(4))
  await set(17)
  await Promise.all([painted('pack', 1), painted('poster', 1)])
  expect(current('pack').rev).toBe(2)
  expect(current('poster').rev).toBe(2)
})
