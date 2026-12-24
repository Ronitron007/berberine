import type { CallRow } from './activity-schema.ts'
import { formatMs } from './parts.tsx'

const KB = 1024
const DAY_MS = 24 * 60 * 60 * 1000
const INDENT = '  '
const JSON_START = /^\s*(?:\{\s*["}]|\[\s*["[{\]\d-])/u
const CLOSED_BY: Record<string, string> = { '{': '}', '[': ']' }

export function sizeText(bytes: number): string {
  if (bytes < KB) return `${String(bytes)} ${bytes === 1 ? 'byte' : 'bytes'}`
  const [amount, unit] = bytes < KB * KB ? [bytes / KB, 'KB'] : [bytes / (KB * KB), 'MB']
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 1 })} ${unit}`
}

export function durationText(ms: number): string {
  return ms < 1 ? '<1 ms' : formatMs(Math.round(ms))
}

export function clockTime(time: string): string {
  return new Date(time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
}

export function dayName(time: string, now: number): string {
  const day = new Date(time)
  if (day.toDateString() === new Date(now).toDateString()) return 'Today'
  if (day.toDateString() === new Date(now - DAY_MS).toDateString()) return 'Yesterday'
  return day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
}

export function callName({ tool, widget, action }: Pick<CallRow, 'tool' | 'widget' | 'action'>): string {
  return [tool, widget, action].filter((part) => part !== undefined).join(' · ')
}

const UNENDED_TEXT = { running: 'running', 'cut-off': 'cut off', 'end-lost': 'result not recorded' }

export function resultText({ state }: Pick<CallRow, 'state'>): string {
  return state.kind === 'ended' ? state.result : UNENDED_TEXT[state.kind]
}

export function timeTaken({ state, time }: Pick<CallRow, 'state' | 'time'>, now: number): string | undefined {
  if (state.kind === 'ended') return durationText(state.durationMs)
  if (state.kind !== 'running') return undefined
  return formatMs(Math.max(1, Math.floor((now - Date.parse(time)) / 1000)) * 1000)
}

function isWholeJson(text: string): boolean {
  try {
    JSON.parse(text)
    return true
  } catch {
    return false
  }
}

function stringEnd(text: string, quoteAt: number): number {
  let at = quoteAt + 1
  while (at < text.length && text[at] !== '"') at += text[at] === '\\' ? 2 : 1
  return Math.min(at + 1, text.length)
}

function spreadString(text: string, newline: string): string {
  return text.replace(/\\(.)/gu, (escape, letter: string) => letter === 'n' ? newline : letter === 't' ? INDENT : escape)
}

function spreadJson(text: string): string {
  const out: string[] = []
  let depth = 0
  const newline = (): string => `\n${INDENT.repeat(depth)}`
  for (let at = 0; at < text.length; at += 1) {
    const letter = text[at] ?? ''
    if (letter === '"') {
      const end = stringEnd(text, at)
      out.push(spreadString(text.slice(at, end), `${newline()}${INDENT}`))
      at = end - 1
    } else if (letter in CLOSED_BY) {
      const next = /\S/u.exec(text.slice(at + 1, at + 32))
      if (next !== null && next[0] === CLOSED_BY[letter]) {
        out.push(letter, next[0])
        at += next.index + 1
      } else {
        depth += 1
        out.push(letter, newline())
      }
    } else if (letter === '}' || letter === ']') {
      depth = Math.max(0, depth - 1)
      out.push(newline(), letter)
    } else if (letter === ',') out.push(letter, newline())
    else if (letter === ':') out.push(': ')
    else if (!/\s/u.test(letter)) out.push(letter)
  }
  return out.join('')
}

export function readableText(text: string, isCut: boolean): string {
  return JSON_START.test(text) && (isCut || isWholeJson(text)) ? spreadJson(text) : text
}
