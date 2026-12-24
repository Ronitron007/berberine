import type { WidgetContext } from 'berberine:widget'
import { chatActions } from './chat-actions'
import { chatReader, type Chat } from './chats'
import { EMPTY, later, merge, settle, SLUG, sweepTodos, TITLE, type State } from './entries'
import { todoActions } from './todo-actions'

const READ_MS = 15_000
const SWEEP_MS = 3_600_000
const UNREADABLE = 'Could not read the chats of the Claude app, so this may be out of date.'

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

function chatSync(ctx: WidgetContext): () => Promise<void> {
  const read = chatReader()
  let last = ''
  let busy = false

  async function found(): Promise<{ chats?: Chat[], problem?: string }> {
    try {
      return { chats: await read(Date.now()) }
    } catch (error) {
      ctx.logger.warn('widget-handoff: the chats of the Claude app are not readable', error)
      return { problem: UNREADABLE }
    }
  }

  return async () => {
    if (busy) return
    busy = true
    try {
      const { chats, problem } = await found()
      const seen = JSON.stringify([chats, problem])
      if (seen === last) return
      await ctx.widgets.update<State>(SLUG, (state) => settle(chats === undefined ? state.entries : merge(state.entries, chats), later(state), problem), { by: SLUG })
      last = seen
    } finally {
      busy = false
    }
  }
}

function repeat(ctx: WidgetContext, what: string, everyMs: number, work: () => Promise<unknown>): void {
  ctx.effect(() => {
    const go = () => {
      work().catch((error: unknown) => { ctx.logger.warn(`widget-handoff: ${what} failed`, error) })
    }
    const stop = ctx.interval(go, everyMs)
    go()
    return stop
  }, `widget-handoff: ${what}`)
}

export function apply(ctx: WidgetContext): void {
  ctx.widgets.register({
    slug: SLUG,
    title: TITLE,
    catalog: 'handoff@1',
    about: 'A list of your chats with AI agents and what you asked each one to do. Use it to see where you left off and what still waits for you.',
    program: 'root = Handoff(s)\ns = Query("get", {}, null)',
    window: { chip: 'waiting', width: 396, height: 490, layer: 'normal', resizable: true, icon: { lucide: 'messages-square' }, color: '#297D75' },
    initialState: EMPTY,
    actions: [...chatActions, ...todoActions],
  })
  repeat(ctx, 'the delete of done to-dos after a day', SWEEP_MS, () => ctx.widgets.update<State>(SLUG, (state) => sweepTodos(state, Date.now()), { by: SLUG }))
  repeat(ctx, 'the read of the chats of the Claude app', READ_MS, chatSync(ctx))
}
