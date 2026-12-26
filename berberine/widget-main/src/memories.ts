import type { NoteChange, NoteErrorCode, WidgetNote, WidgetRecordsService, WidgetRowsService, WidgetStanding } from '@berberine/widgets'
import { z } from 'zod'

const text = z.string().trim()
export const addMemoryInput = z.object({ slug: z.string(), text })
export const editMemoryInput = z.object({ slug: z.string(), id: z.string(), text })
export const removeMemoryInput = z.object({ slug: z.string(), id: z.string() })

export type MemoryRefusal = NoteErrorCode | 'widget-off' | 'widget-failed' | 'data-held' | 'safe-mode'

export type MainMemories = { max: number, textMax: number } & ({ items: WidgetNote[] } | { unreadable: true })

export interface MemoryHost {
  records: Pick<WidgetRecordsService, 'memoryList' | 'changeMemories'>
  rows: Pick<WidgetRowsService, 'standings'>
  agentNames: () => Promise<ReadonlyMap<string, string>>
  asHost: <Result>(run: () => Result) => Result
  refuse: (code: MemoryRefusal, message: string) => never
  warn: (message: string) => void
}

export interface MemoryActions {
  list: (slug: string) => Promise<MainMemories>
  change: (slug: string, change: NoteChange) => Promise<{ slug: string, memories: MainMemories }>
}

const USER = 'you'
const ISSUED_END = /-[0-9a-f]{6}$/u

function authorName(by: string, names: ReadonlyMap<string, string>): string {
  if (by === USER) return by
  const agent = by.replace(ISSUED_END, '')
  return names.get(agent) ?? `${agent.charAt(0).toUpperCase()}${agent.slice(1).replaceAll('-', ' ')}`
}

function refusalOf(slug: string, standing: WidgetStanding | undefined): { code: MemoryRefusal, message: string } | undefined {
  if (standing === undefined) return { code: 'unknown-widget', message: `the Widgets tab lists no widget ${JSON.stringify(slug)}` }
  const { status } = standing
  switch (status.kind) {
    case 'live': return undefined
    case 'turned-off': return { code: 'widget-off', message: `${slug} is turned off` }
    case 'safe-mode': return { code: 'safe-mode', message: status.message }
    case 'failed': return { code: status.dataHeld === true ? 'data-held' : 'widget-failed', message: `${slug} failed: ${status.reason}` }
  }
}

function isNoteError(error: unknown): error is Error & { code: NoteErrorCode } {
  return error instanceof Error && error.name === 'NoteError' && 'code' in error
}

export function memoryActions({ records, rows, agentNames, asHost, refuse, warn }: MemoryHost): MemoryActions {
  const warned = new Map<string, string>()

  async function list(slug: string): Promise<MainMemories> {
    const [read, names] = await Promise.all([asHost(() => records.memoryList(slug)), agentNames()])
    const { max, textMax } = read
    if ('unreadable' in read) {
      if (warned.get(slug) !== read.unreadable) warn(`widget-main: the detail of ${slug} shows no personal memories: ${read.unreadable}`)
      warned.set(slug, read.unreadable)
      return { unreadable: true, max, textMax }
    }
    warned.delete(slug)
    return { items: read.items.map((item) => ({ ...item, by: authorName(item.by, names) })), max, textMax }
  }

  return {
    list,
    async change(slug, change) {
      const refusal = refusalOf(slug, (await asHost(() => rows.standings())).find((standing) => standing.slug === slug))
      if (refusal !== undefined) return refuse(refusal.code, refusal.message)
      try {
        await asHost(() => records.changeMemories(slug, change, USER))
      } catch (error) {
        if (isNoteError(error)) return refuse(error.code, error.message)
        throw error
      }
      return { slug, memories: await list(slug) }
    },
  }
}
