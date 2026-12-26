import { describe, expect, it } from 'vitest'
import { createNotes, NOTE_KINDS, type NotesTable, type WidgetNote } from '../src/notes.ts'

const NOTES_MAX = NOTE_KINDS.how.max

function fakeTable(): NotesTable {
  const records = new Map<string, { notes: WidgetNote[] }>()
  const later = (work: () => void): Promise<void> => new Promise((resolve) => { setImmediate(() => { work(); resolve() }) })
  return {
    get: (slug) => records.get(slug),
    put: (slug, value) => later(() => { records.set(slug, value) }),
    delete: (slug) => later(() => { records.delete(slug) }).then(() => true),
  }
}

const make = () => {
  const table = fakeTable()
  return createNotes(NOTE_KINDS.how, () => Promise.resolve(table), (slug) => slug !== 'ghost')
}

describe('contract.notes', () => {
  it('keeps the limit when many adds run together', async () => {
    const notes = make()
    const adds = await Promise.allSettled(Array.from({ length: NOTES_MAX + 5 }, (_, i) => notes.changeNotes('a', { op: 'add', text: `n${String(i)}` }, 'x')))
    expect(adds.filter((add) => add.status === 'rejected').map((add) => (add.reason as { code: string }).code)).toEqual(Array(5).fill('notes-full'))
    const kept = await notes.notes('a')
    expect(kept.map((note) => note.text)).toEqual(Array.from({ length: NOTES_MAX }, (_, i) => `n${String(i)}`))
    expect(new Set(kept.map((note) => note.id)).size).toBe(NOTES_MAX)
  })

  it('an edit takes the agent of the edit and keeps the id and the place', async () => {
    const notes = make()
    const { note: first } = await notes.changeNotes('a', { op: 'add', text: 'one' }, 'x')
    await notes.changeNotes('a', { op: 'add', text: 'two' }, 'x')
    await notes.changeNotes('a', { op: 'edit', id: first.id, text: 'ONE' }, 'y')
    expect((await notes.notes('a')).map(({ id, text, by }) => [id === first.id, text, by])).toEqual([[true, 'ONE', 'y'], [false, 'two', 'x']])
  })

  it('refuses a bad text, an unknown id, and an unknown slug, and changes nothing', async () => {
    const notes = make()
    const { note } = await notes.changeNotes('a', { op: 'add', text: 'x'.repeat(300) }, 'x')
    await expect(notes.changeNotes('a', { op: 'add', text: 'x'.repeat(301) }, 'x')).rejects.toMatchObject({ code: 'bad-request' })
    for (const text of ['', ' ', '\u200b', '\u2060 \n', '\ud800']) await expect(notes.changeNotes('a', { op: 'edit', id: note.id, text }, 'x')).rejects.toMatchObject({ code: 'bad-request' })
    await expect(notes.changeNotes('a', { op: 'remove', id: 'no' }, 'x')).rejects.toMatchObject({ code: 'unknown-note' })
    await expect(notes.changeNotes('ghost', { op: 'add', text: 'a' }, 'x')).rejects.toMatchObject({ code: 'unknown-widget' })
    expect(await notes.notes('a')).toEqual([note])
  })

  it('a forget deletes the notes of only its slug', async () => {
    const notes = make()
    await notes.changeNotes('a', { op: 'add', text: 'a' }, 'x')
    await notes.changeNotes('b', { op: 'add', text: 'b' }, 'x')
    await notes.forgetNotes('a')
    expect([(await notes.notes('a')).length, (await notes.notes('b')).length]).toEqual([0, 1])
  })
})
