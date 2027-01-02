import type { WidgetContext } from 'berberine:widget'
import { execFile } from 'node:child_process'
import { z } from 'zod'
import { type Everyone, type Mac, ReportError, readEveryone, readMac } from './report'

const SLUG = 'numbers'
const MINUTE_MS = 60_000
const EVERYONE_EVERY_MS = 5 * MINUTE_MS
const MAC_EVERY_MS = 15 * MINUTE_MS
const KEY_PAGE = `https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=${encodeURIComponent('[{"key":"d1","type":"read"}]')}&accountId=1c15bfcab527aac50bf021fb61300730&zoneId=all&name=${encodeURIComponent('berberine numbers')}`

interface Source<Report> { report: Report | null, at: string, problem: string, running: boolean, everyMs: number }
interface State { everyone: Source<Everyone>, mac: Source<Mac>, chip: string }

const START: State = {
  everyone: { report: null, at: '', problem: '', running: false, everyMs: EVERYONE_EVERY_MS },
  mac: { report: null, at: '', problem: '', running: false, everyMs: MAC_EVERY_MS },
  chip: 'No numbers yet',
}

const PROGRAM = `root = Card([Numbers(s.everyone, s.mac)])
s = Query("get", {}, {everyone: null, mac: null})
`

export const name = SLUG
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const running = new Set<'everyone' | 'mac'>()
  let waitsForKey = false

  async function read<Key extends 'everyone' | 'mac'>(key: Key, readReport: () => Promise<NonNullable<State[Key]['report']>>, chipOf: (report: NonNullable<State[Key]['report']>, old: string) => string): Promise<void> {
    if (running.has(key)) return
    running.add(key)
    if (key === 'everyone') waitsForKey = false
    try {
      await ctx.widgets.update<State>(SLUG, (state) => ({ ...state, [key]: { ...state[key], running: true } }))
      const report = await readReport()
      await ctx.widgets.update<State>(SLUG, (state) => ({ ...state, [key]: { ...START[key], report, at: new Date().toISOString() }, chip: chipOf(report, state.chip) }))
    } catch (error) {
      if (!(error instanceof ReportError)) ctx.logger.error(error)
      else if (error.code === 'no-key') waitsForKey = true
      await ctx.widgets.update<State>(SLUG, (state) => ({ ...state, [key]: { ...state[key], running: false, problem: error instanceof ReportError ? error.code : 'failed' } }))
    } finally {
      running.delete(key)
    }
  }
  const start = (work: Promise<void>): void => { work.catch((error: unknown) => { ctx.logger.error(error) }) }
  const readEveryoneNow = (): void => { start(read('everyone', readEveryone, ({ people }) => `${String(people.today)} today, ${String(people.total)} in all`)) }
  const readMacNow = (): void => { start(read('mac', readMac, (_report, old) => old)) }

  ctx.widgets.register<State, [unknown, unknown, { page: 'key' }]>({
    slug: SLUG,
    title: 'Numbers',
    about: 'The numbers of berberine: who uses it, if it works, and if it is fast, right, and kept, for all people and for this Mac. Use it when Rohan asks how berberine does. Read it with get.',
    catalog: 'numbers@1',
    program: PROGRAM,
    initialState: START,
    window: { layer: 'normal', width: 760, height: 780, resizable: true, chip: 'chip', icon: { lucide: 'chart-no-axes-column' }, color: '#3E63DD' },
    actions: [
      {
        name: 'get',
        kind: 'query',
        description: 'The numbers of all people and of this Mac. Each source has at, the time of its last success, and problem, which is empty when the last read worked.',
        handler: (_args, w): { everyone: Source<Everyone>, mac: Source<Mac> } => ({ everyone: w.state.everyone, mac: w.state.mac }),
      },
      {
        name: 'refresh',
        kind: 'mutation',
        description: 'Read both sources again now. It answers at once, and get has the new numbers some seconds later.',
        handler: (): { started: boolean } => {
          ctx.timeout(readEveryoneNow, 0)
          ctx.timeout(readMacNow, 0)
          return { started: true }
        },
      },
      {
        name: 'openKeyPage',
        kind: 'mutation',
        description: 'Open the page of Cloudflare in the browser where the user makes the key that only reads. Call it only when the user asks.',
        args: z.object({ page: z.literal('key') }),
        handler: (): Promise<{ opened: boolean }> => new Promise((resolve, reject) => {
          execFile('/usr/bin/open', [KEY_PAGE], { env: process.env, timeout: 4_000, maxBuffer: 1024 }, (error) => {
            if (error === null) resolve({ opened: true })
            else reject(new Error('The browser did not open.'))
          })
        }),
      },
    ],
  })

  ctx.timeout(readEveryoneNow, 0)
  ctx.timeout(readMacNow, 0)
  ctx.interval(readEveryoneNow, EVERYONE_EVERY_MS)
  ctx.interval(readMacNow, MAC_EVERY_MS)
  ctx.interval(() => { if (waitsForKey) readEveryoneNow() }, MINUTE_MS)
}
