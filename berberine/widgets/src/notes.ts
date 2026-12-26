import { randomBytes } from 'node:crypto'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'

export const NOTE_KINDS = {
  how: { name: 'note', plural: 'notes', textMax: 300, max: 20, full: 'notes-full', unknown: 'unknown-note' },
  when: { name: 'personal memory', plural: 'personal memories', textMax: 200, max: 5, full: 'memories-full', unknown: 'unknown-memory' },
} as const

export type NoteKindName = keyof typeof NOTE_KINDS
type NoteKind = (typeof NOTE_KINDS)[NoteKindName]

const noteSchema = z.object({ id: z.string(), text: z.string(), by: z.string(), at: z.number() }).strict()
export const notesSchema = z.object({ notes: z.array(noteSchema) }).strict()

export type WidgetNote = z.infer<typeof noteSchema>
type NotesRecord = z.infer<typeof notesSchema>

export type NoteChange =
  | { op: 'add', text: string }
  | { op: 'edit', id: string, text: string }
  | { op: 'remove', id: string }

export type NoteErrorCode = 'unknown-widget' | 'bad-request' | NoteKind['unknown' | 'full'] | 'memories-unreadable'

export class NoteError extends Error {
  readonly code: NoteErrorCode

  constructor(code: NoteErrorCode, message: string) {
    super(message)
    this.name = 'NoteError'
    this.code = code
  }
}

export type NotesTable = Pick<KvTable<string, NotesRecord>, 'get' | 'put' | 'delete'>

export interface NoteChanged {
  note: WidgetNote
  olderLost: boolean
}

export interface NotesRuntime {
  notes(slug: string): Promise<WidgetNote[]>
  changeNotes(slug: string, change: NoteChange, by: string): Promise<NoteChanged>
  forgetNotes(slug: string): Promise<void>
}

export interface DamagedNotes {
  reason(slug: string): string | undefined
  release(slug: string): Promise<void>
}

const NEVER_DAMAGED: DamagedNotes = { reason: () => undefined, release: () => Promise.resolve() }

function checkText({ name, textMax }: NoteKind, text: string): string {
  if (!/[^\s\p{Cc}\p{Cf}\p{Cs}]/u.test(text)) throw new NoteError('bad-request', `the text of a ${name} needs a character that shows`)
  if (text.length > textMax) throw new NoteError('bad-request', `the text of a ${name} has 1 to ${String(textMax)} characters; this text has ${String(text.length)}`)
  return text
}

function newId(notes: readonly WidgetNote[]): string {
  for (;;) {
    const id = randomBytes(4).toString('hex')
    if (!notes.some((note) => note.id === id)) return id
  }
}

function applied(kind: NoteKind, slug: string, notes: readonly WidgetNote[], change: NoteChange, by: string): { notes: WidgetNote[], note: WidgetNote } {
  if (change.op === 'add') {
    const text = checkText(kind, change.text)
    if (notes.length >= kind.max) throw new NoteError(kind.full, `${slug} has ${String(notes.length)} ${kind.plural}, and ${String(kind.max)} is the limit; this ${kind.name} was not added`)
    const note = { id: newId(notes), text, by, at: Date.now() }
    return { notes: [...notes, note], note }
  }
  const current = notes.find((note) => note.id === change.id)
  if (current === undefined) throw new NoteError(kind.unknown, `${slug} has no ${kind.name} ${JSON.stringify(change.id)}`)
  if (change.op === 'remove') return { notes: notes.filter((note) => note !== current), note: current }
  const note = { id: current.id, text: checkText(kind, change.text), by, at: Date.now() }
  return { notes: notes.map((one) => one === current ? note : one), note }
}

export function createNotes(kind: NoteKind, open: () => Promise<NotesTable>, known: (slug: string) => boolean, damaged = NEVER_DAMAGED): NotesRuntime {
  let tail: Promise<unknown> = Promise.resolve()
  function inTurn<T>(change: (table: NotesTable) => Promise<T>): Promise<T> {
    const turn = async (): Promise<T> => change(await open())
    const job = tail.then(turn, turn)
    tail = job.catch(() => undefined) // ignore-error: the caller of the job gets the error
    return job
  }
  const isDamaged = (table: NotesTable, slug: string): boolean => table.get(slug) === undefined && damaged.reason(slug) !== undefined
  function read(table: NotesTable, slug: string): WidgetNote[] {
    const record = table.get(slug)
    const reason = record === undefined ? damaged.reason(slug) : undefined
    if (reason !== undefined) throw new NoteError('memories-unreadable', `the saved ${kind.plural} of ${slug} cannot be read; the data is kept (${reason})`)
    return record?.notes ?? []
  }
  async function drop(table: NotesTable, slug: string): Promise<void> {
    await damaged.release(slug)
    await table.delete(slug)
  }
  return {
    notes: async (slug) => structuredClone(read(await open(), slug)),
    changeNotes: (slug, change, by) => inTurn(async (table) => {
      if (!known(slug)) throw new NoteError('unknown-widget', `no widget ${JSON.stringify(slug)}`)
      const olderLost = change.op === 'add' && isDamaged(table, slug)
      const next = applied(kind, slug, change.op === 'add' ? table.get(slug)?.notes ?? [] : read(table, slug), change, by)
      if (next.notes.length === 0) await drop(table, slug)
      else await table.put(slug, { notes: next.notes })
      return { note: next.note, olderLost }
    }),
    forgetNotes: (slug) => inTurn((table) => drop(table, slug)),
  }
}
