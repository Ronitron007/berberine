import { randomUUID } from 'node:crypto'
import type { CallToolRequest, CallToolResult } from '@modelcontextprotocol/server'

export const TEXT_LIMIT_BYTES = 64 * 1024
const NAME_LIMIT_BYTES = 256
const PNG_HEADER_BASE64_LENGTH = 32
const IMAGE_DATA_URL = /data:(image\/[\w.+-]+);base64,([A-Za-z0-9+/=]+)/gu

export interface TextRecord {
  text: string
  bytes: number
  cut?: true
}

export interface ImageRecord {
  type: 'image'
  mimeType: string
  width?: number
  height?: number
  bytes: number
}

export type ContentRecord = ({ type: 'text' } & TextRecord) | ImageRecord | { type: string, bytes: number }

export interface Caller {
  agent: string
  agentId: string
}

export type ActionType = 'mutate' | 'fetch'

export interface HostIdentity {
  version: string
  pid: number
  started: number
}

export interface StartRecord {
  id: string
  event: 'start'
  time: string
  agent: string
  agentId: string
  tool: string
  type?: ActionType
  widget?: string
  action?: string
  version: string
  host: { pid: number, started: number }
  numbers: { inputBytes: number }
  contents: { input: TextRecord }
}

export interface EndRecord {
  id: string
  event: 'end'
  result: string
  widget?: string
  numbers: { durationMs: number, answerBytes: number }
  contents: { answer: ContentRecord[] }
}

export type CallOutcome = { answer: CallToolResult } | { thrown: unknown }

export function headOfText(text: string, limitBytes: number): string {
  const { read } = new TextEncoder().encodeInto(text, new Uint8Array(limitBytes))
  return text.slice(0, read)
}

export function textRecord(text: string): TextRecord {
  const withoutImages = text.replace(IMAGE_DATA_URL, (_url, mimeType: string, data: string) => `data:${mimeType};${String(Buffer.byteLength(data, 'base64'))} bytes`)
  const head = headOfText(withoutImages, TEXT_LIMIT_BYTES)
  return { text: head, bytes: Buffer.byteLength(text), ...(head.length < withoutImages.length && { cut: true }) }
}

function imageRecord(mimeType: string, data: string): ImageRecord {
  const header = Buffer.from(data.slice(0, PNG_HEADER_BASE64_LENGTH), 'base64')
  const isPng = header.length >= 24 && header.toString('latin1', 12, 16) === 'IHDR'
  return { type: 'image', mimeType, ...(isPng && { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }), bytes: Buffer.byteLength(data, 'base64') }
}

function contentRecord(item: CallToolResult['content'][number]): ContentRecord {
  if (item.type === 'text') return { type: 'text', ...textRecord(item.text) }
  if (item.type === 'image') return imageRecord(item.mimeType, item.data)
  return { type: item.type, bytes: Buffer.byteLength(JSON.stringify(item)) }
}

function fieldOf(value: unknown, name: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined
}

function nameField<Field extends string>(field: Field, value: unknown): { [Key in Field]?: string } {
  return typeof value === 'string' ? { [field]: headOfText(value, NAME_LIMIT_BYTES) } as { [Key in Field]?: string } : {}
}

export function startRecord({ name, arguments: input }: CallToolRequest['params'], { agent, agentId }: Caller, { version, pid, started }: HostIdentity, time: Date, typeOf: (widget: string, action: string) => ActionType | undefined): StartRecord {
  const text = textRecord(input === undefined ? '' : JSON.stringify(input))
  const [widget, action] = [fieldOf(input, 'slug'), fieldOf(input, 'action')]
  const type = name === 'widget_call' && typeof widget === 'string' && typeof action === 'string' ? typeOf(widget, action) : undefined
  return {
    id: randomUUID(),
    event: 'start',
    time: time.toISOString(),
    agent,
    agentId,
    tool: headOfText(name, NAME_LIMIT_BYTES),
    ...(type !== undefined && { type }),
    ...nameField('widget', widget),
    ...nameField('action', action),
    version,
    host: { pid, started },
    numbers: { inputBytes: text.bytes },
    contents: { input: text },
  }
}

function answerResult(answer: CallToolResult): string {
  const code = fieldOf(fieldOf(answer.structuredContent, 'error'), 'code')
  if (typeof code === 'string') return code
  return answer.isError === true ? 'internal-error' : 'ok'
}

function thrownResult(thrown: unknown): string {
  const code = fieldOf(thrown, 'code')
  return typeof code === 'string' || typeof code === 'number' ? String(code) : 'internal-error'
}

export function endRecord({ id, widget }: StartRecord, outcome: CallOutcome, cancelled: boolean, durationMs: number): EndRecord {
  const answered = 'answer' in outcome
  const answer = answered
    ? outcome.answer.content.map(contentRecord)
    : [{ type: 'text' as const, ...textRecord(outcome.thrown instanceof Error ? outcome.thrown.message : String(outcome.thrown)) }]
  const result = answered ? answerResult(outcome.answer) : thrownResult(outcome.thrown)
  return {
    id,
    event: 'end',
    result: cancelled ? 'cancelled' : result,
    ...(widget === undefined && answered && nameField('widget', fieldOf(outcome.answer.structuredContent, 'slug'))),
    numbers: { durationMs: Math.round(durationMs * 100) / 100, answerBytes: answer.reduce((sum, item) => sum + item.bytes, 0) },
    contents: { answer },
  }
}
