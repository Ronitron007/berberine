/**
 * The notes of each widget (`contract.notes`): what one agent learned about how to use a widget, for the next agent. The
 * table `notes` of the storage domain `widgets` keeps one record for each slug. An agent `widget_remove` keeps the
 * record, as it keeps the window data. Only the Remove of the main widget deletes it.
 * @module @berberine/widgets/notes
 */
import { randomBytes } from 'node:crypto'
import type { KvTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'

/** The most characters of one note. */
export const NOTE_TEXT_MAX = 300
/** The most notes of one widget. */
export const NOTES_MAX = 20

/** One note. After an edit, `by` and `at` are the agent and the time of the edit. */
const noteSchema = z.object({ id: z.string(), text: z.string(), by: z.string(), at: z.number() }).strict()
/** The record of one slug in the table `notes`, in the order of the adds. */
export const notesSchema = z.object({ notes: z.array(noteSchema) }).strict()

/** One note about how to use a widget. */
export type WidgetNote = z.infer<typeof noteSchema>
type NotesRecord = z.infer<typeof notesSchema>

/** One change of the notes of a widget. */
export type NoteChange =
  | { op: 'add', text: string }
  | { op: 'edit', id: string, text: string }
  | { op: 'remove', id: string }

/** The code of a refused change of the notes. */
export type NoteErrorCode = 'unknown-widget' | 'bad-request' | 'unknown-note' | 'notes-full'

/** A refusal of a change of the notes. It changed nothing. */
export class NoteError extends Error {
  readonly code: NoteErrorCode

  constructor(code: NoteErrorCode, message: string) {
    super(message)
    this.name = 'NoteError'
    this.code = code
  }
}

/** The part of the table `notes` that the runtime uses. */
export type NotesTable = Pick<KvTable<string, NotesRecord>, 'get' | 'put' | 'delete'>

/** The notes part of the runtime. */
export interface NotesRuntime {
  /** The notes of `slug`, the oldest first. An empty list for a slug with none. */
  notes(slug: string): Promise<WidgetNote[]>
  /**
   * Add, edit, or remove one note of `slug`. `by` is the agent of the change.
   * @returns the note that the change added, edited, or removed.
   * @throws {NoteError} `unknown-widget` for the main widget and for a slug with no widget, `bad-request` for a text that
   *   is empty or too long, `unknown-note` for an id with no note, and `notes-full` for an add at the limit.
   */
  changeNotes(slug: string, change: NoteChange, by: string): Promise<WidgetNote>
  /** Delete each note of `slug`. */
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

/** The notes after `change`, and the note that it added, edited, or removed. */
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

/**
 * Make the notes part of the runtime.
 * @param open - gives the table `notes` after the storage domain opens.
 * @param known - true for a slug that `widget_list` can name now.
 */
export function createNotes(open: () => Promise<NotesTable>, known: (slug: string) => boolean): NotesRuntime {
  // The changes run one after another, so each one reads the record that the one before it wrote, and two adds at the
  // same time can not pass the limit.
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
