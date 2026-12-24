import { open } from 'node:fs/promises'
import { z } from 'zod'

const TAIL_BYTES = 512 * 1024

const lineSchema = z.object({
  type: z.string().optional(),
  message: z.object({ id: z.string().optional(), content: z.unknown() }).optional(),
})
const partSchema = z.object({ type: z.literal('text'), text: z.string() })

export const jsonText = z.string().transform((text, context): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    context.addIssue('the text is no JSON')
    return z.NEVER
  }
})
const lineText = jsonText.pipe(lineSchema)

function textOf(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.flatMap((part) => partSchema.safeParse(part).data?.text ?? []).join('\n')
}

export function lastMessage(tail: string): string {
  let id: string | undefined
  const parts: string[] = []
  for (const line of tail.split('\n').reverse()) {
    const entry = lineText.safeParse(line).data
    if (entry === undefined) continue
    if (entry.type === 'user' && parts.length > 0) break
    if (entry.type !== 'assistant') continue
    const text = textOf(entry.message?.content)
    if (text === '') continue
    if (parts.length > 0 && (id === undefined || entry.message?.id !== id)) break
    id = entry.message?.id
    parts.unshift(text)
  }
  return parts.join('\n')
}

export async function tailOf(path: string): Promise<string> {
  try {
    const handle = await open(path, 'r')
    try {
      const { size } = await handle.stat()
      const buffer = new Uint8Array(Math.min(size, TAIL_BYTES))
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, size - buffer.length)
      return new TextDecoder().decode(buffer.subarray(0, bytesRead))
    } finally {
      await handle.close()
    }
  } catch {
    return ''
  }
}
