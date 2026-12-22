/**
 * The tool `widget_memory` and the guide of the mode `memory` (`contract.notes`): its text and the parse of its input.
 * The runtime keeps the notes and refuses a change at the limit.
 * @module @berberine/mcp/memory-tool
 */
import type { NoteChange, NoteErrorCode } from '@berberine/widgets'
import { z } from 'zod'

const NOTE_CODES: readonly string[] = ['unknown-widget', 'bad-request', 'unknown-note', 'notes-full'] satisfies NoteErrorCode[]

/** The most characters of one note, `NOTE_TEXT_MAX` of `@berberine/widgets`. The runtime checks it again. */
const TEXT_MAX = 300

export const MEMORY_DESCRIPTION = 'Add, edit, or remove a note about how to use one widget, for the next agent. widget_describe shows the notes. Add a note after you learned something that the next agent needs and that widget_describe does not say, such as which of two similar actions to call, or a value that an action refuses. Do not note the state of the widget or your task. When a note is wrong, edit or remove it. op add takes text, edit takes id and text, and remove takes id. A note has 1 to 300 characters, and a widget has at most 20 notes. Each answer gives the note.'

export const MEMORY_INVALID_NEXT_STEP = 'Send slug, op, and only the fields of the op: add with text, edit with id and text, or remove with id. A text has 1 to 300 characters: make a longer note shorter. widget_describe gives the id of each note.'

/** The fields that each op takes. */
const FIELDS = { add: ['text'], edit: ['id', 'text'], remove: ['id'] } as const satisfies Record<NoteChange['op'], readonly ('id' | 'text')[]>

/** The input as one object, because a tool input schema can not be a union at its root. */
export const memoryInput = z.object({
  slug: z.string(),
  op: z.enum(['add', 'edit', 'remove']),
  text: z.string().trim().min(1).max(TEXT_MAX).optional(),
  id: z.string().min(1).optional(),
}).strict().superRefine((input, ctx) => {
  const takes: readonly string[] = FIELDS[input.op]
  for (const field of ['id', 'text'] as const) {
    if (takes.includes(field) === (input[field] !== undefined)) continue
    ctx.addIssue({ code: 'custom', path: [field], message: takes.includes(field) ? `op ${input.op} needs ${field}` : `op ${input.op} takes no ${field}` })
  }
})

/** The change of the notes that a checked input asks for. */
export function noteChange({ op, id = '', text = '' }: z.infer<typeof memoryInput>): NoteChange {
  if (op === 'add') return { op, text }
  return op === 'edit' ? { op, id, text } : { op, id }
}

/** True for a refusal of the notes in the runtime. The check is structural: the runtime class is not imported as a value. */
export function isNoteError(error: unknown): error is Error & { code: NoteErrorCode } {
  return error instanceof Error && error.name === 'NoteError' && 'code' in error && typeof error.code === 'string' && NOTE_CODES.includes(error.code)
}

/** The guide of the mode `memory`. */
export const MEMORY_GUIDE = `# Keeping notes about a widget

A note is one short text about how to use one widget. It tells the next agent what you learned.

1. Call widget_describe with the slug. notes gives each note: id, text, by (the agent that wrote it), and at (the time in ms).
2. Add a note when you learned something about how to use the widget that widget_describe does not say. Example: "To finish a to-do, call tick. setDone finishes the whole handoff."
3. Do not note the state of the widget, your task, or what a description or a schema already says.
4. When a note is wrong or old, call widget_memory with op edit or op remove and its id. A wrong note misleads each later agent.
5. A note has 1 to 300 characters. A widget has at most 20 notes. At the limit, an add gives notes-full: join two notes with edit, or remove one that no agent needs.
6. The notes stay when the widget is installed again, turned off, or removed by an agent. They go when the user removes the widget in the berberine panel.
`
