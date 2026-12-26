import { z } from 'zod'
import type { WindowRecord } from './index.ts'

export interface WidgetTitles {
  title: string
  codeTitle?: string
}

export const NAME_RECORD_FIELDS = { name: z.string().optional() }

const NAME_MAX = 60
const STORED_MAX = 1200
const GRAPHEMES = new Intl.Segmenter('en', { granularity: 'grapheme' })
const LINE_BREAK = /[\p{Cc}\u2028\u2029]/u
const VISIBLE = /[^\p{C}\p{Z}\p{M}]/u

export function parseName(value: unknown, refuse: (message: string) => never): string {
  if (typeof value !== 'string') return refuse('A name is a text.')
  const name = value.trim()
  if (!VISIBLE.test(name)) return refuse('A name needs at least one character.')
  if (LINE_BREAK.test(name)) return refuse('A name is one line of text.')
  const count = [...GRAPHEMES.segment(name)].length
  if (count > NAME_MAX) return refuse(`This name has ${String(count)} characters. Use ${String(NAME_MAX)} at most.`)
  if (name.length > STORED_MAX) return refuse('This name is too long. Use a shorter one.')
  return name
}

export function widgetTitles(record: WindowRecord | undefined, codeTitle: string): WidgetTitles {
  const title = record?.name ?? codeTitle
  return title === codeTitle ? { title } : { title, codeTitle }
}

export function nameRecord(current: WindowRecord | undefined, name: string): WindowRecord {
  return { ...current, updatedAt: Date.now(), name }
}

export function resetNameRecord(current: WindowRecord | undefined): WindowRecord | undefined {
  if (current?.name === undefined) return undefined
  const { name: _name, ...rest } = current
  return { ...rest, updatedAt: Date.now() }
}
