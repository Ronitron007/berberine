import { randomBytes } from 'node:crypto'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'

export const NOTE_TEXT_MAX = 300
export const NOTES_MAX = 20

const noteSchema = z.object({ id: z.string(), text: z.string(), by: z.string(), at: z.number() }).strict()
export const notesSchema = z.object({ notes: z.array(noteSchema) }).strict()

export type WidgetNote = z.infer<typeof noteSchema>
type NotesRecord = z.infer<typeof notesSchema>

export type NoteChange =
  | { op: 'add', text: string }
  | { op: 'edit', id: string, text: string }
  | { op: 'remove', id: string }

export type NoteErrorCode = 'unknown-widget' | 'bad-request' | 'unknown-note' | 'notes-full'

export class NoteError extends Error {
  readonly code: NoteErrorCode

  constructor(code: NoteErrorCode, message: string) {
    super(message)
    this.name = 'NoteError'
    this.code = code
  }
}

export type NotesTable = Pick<KvTable<string, NotesRecord>, 'get' | 'put' | 'delete'>

export interface NotesRuntime {
  notes(slug: string): Promise<WidgetNote[]>
  changeNotes(slug: string, change: NoteChange, by: string): Promise<WidgetNote>
  forgetNotes(slug: string): Promise<void>
}

function checkText(text: string): string {
  if (text.trim() === '' || text.length > NOTE_TEXT_MAX) throw new NoteError('bad-request', `the text of a note has 1 to ${String(NOTE_TEXT_MAX)} characters; this text has ${String(text.length)}`)
  return text
}

function newId(notes: readonly WidgetNote[]): string {
  for (;;) {
    const id = randomBytes(4).toString('hex')
    if (!notes.some((note) => note.id === id)) return id
  }
}

function applied(slug: string, notes: readonly WidgetNote[], change: NoteChange, by: string): { notes: WidgetNote[], note: WidgetNote } {
  if (change.op === 'add') {
    const text = checkText(change.text)
    if (notes.length >= NOTES_MAX) throw new NoteError('notes-full', `${slug} has ${String(notes.length)} notes, and ${String(NOTES_MAX)} is the limit; this note was not added`)
    const note = { id: newId(notes), text, by, at: Date.now() }
    return { notes: [...notes, note], note }
  }
  const current = notes.find((note) => note.id === change.id)
  if (current === undefined) throw new NoteError('unknown-note', `${slug} has no note ${JSON.stringify(change.id)}`)
  if (change.op === 'remove') return { notes: notes.filter((note) => note !== current), note: current }
  const note = { id: current.id, text: checkText(change.text), by, at: Date.now() }
  return { notes: notes.map((one) => one === current ? note : one), note }
}

export function createNotes(open: () => Promise<NotesTable>, known: (slug: string) => boolean): NotesRuntime {
  let tail: Promise<unknown> = Promise.resolve()
  function inTurn<T>(change: (table: NotesTable) => Promise<T>): Promise<T> {
    const turn = async (): Promise<T> => change(await open())
    const job = tail.then(turn, turn)
    tail = job.catch(() => undefined) // ignore-error: the caller of the job gets the error
    return job
  }
  return {
    notes: async (slug) => structuredClone((await open()).get(slug)?.notes ?? []),
    changeNotes: (slug, change, by) => inTurn(async (table) => {
      if (!known(slug)) throw new NoteError('unknown-widget', `no widget ${JSON.stringify(slug)}`)
      const next = applied(slug, table.get(slug)?.notes ?? [], change, by)
      if (next.notes.length === 0) await table.delete(slug)
      else await table.put(slug, { notes: next.notes })
      return next.note
    }),
    forgetNotes: (slug) => inTurn(async (table) => { await table.delete(slug) }),
  }
}
