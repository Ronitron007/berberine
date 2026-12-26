import { createHash } from 'node:crypto'
import { NOTE_KINDS, type NoteChange, type NotesRuntime, type WidgetNote } from './notes.ts'

export interface PersonalMemories {
  save: string
  mark: string
  items: WidgetNote[]
}

export interface MemoryChanged {
  memory: WidgetNote
  olderLost?: true
  memories: PersonalMemories
}

export type MemoryList = { max: number, textMax: number } & ({ items: WidgetNote[] } | { unreadable: string })

export interface MemoriesRuntime {
  memories(slug: string): Promise<PersonalMemories>
  memoryList(slug: string): Promise<MemoryList>
  changeMemories(slug: string, change: NoteChange, by: string): Promise<MemoryChanged>
}

export interface WidgetPurpose {
  readonly slug: string
  readonly title: string
  readonly about: string | null
}

const MARK_LENGTH = 6

const oneLine = (text: string): string => text.replace(/(?![\u200c\u200d])\p{Cf}/gu, '').replace(/[\s\p{Cc}\p{Cs}]+/gu, ' ').trim()

export function personalMemories({ slug, title, about }: WidgetPurpose, items: WidgetNote[]): PersonalMemories {
  const block = [
    `${slug} ("${oneLine(title.replaceAll('"', ''))}"), a berberine widget`,
    ...(about === null ? [] : [`What it is for: ${oneLine(about)}`]),
    ...(items.length === 0 ? [] : ['What the user wants:', ...items.map((item) => `- ${oneLine(item.text)}`)]),
  ].join('\n')
  const mark = createHash('sha256').update(block).digest('hex').slice(0, MARK_LENGTH)
  return { save: `${block}\nMark: ${mark}`, mark, items }
}

export function createMemories(store: Pick<NotesRuntime, 'notes' | 'changeNotes'>, purposeOf: (slug: string) => WidgetPurpose): MemoriesRuntime {
  async function memoryList(slug: string): Promise<MemoryList> {
    const { max, textMax } = NOTE_KINDS.when
    try {
      return { items: await store.notes(slug), max, textMax }
    } catch (error) {
      return { unreadable: error instanceof Error ? error.message : String(error), max, textMax }
    }
  }
  return {
    memories: async (slug) => personalMemories(purposeOf(slug), await store.notes(slug)),
    memoryList,
    async changeMemories(slug, change, by) {
      const purpose = purposeOf(slug)
      const isNewList = change.op === 'add' && 'unreadable' in await memoryList(slug)
      const memory = await store.changeNotes(slug, change, by)
      return { memory, ...(isNewList && { olderLost: true }), memories: personalMemories(purpose, await store.notes(slug)) }
    },
  }
}
