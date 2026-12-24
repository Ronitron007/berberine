import { z } from 'zod'

const CallStateSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('running') }),
  z.object({ kind: z.literal('cut-off') }),
  z.object({ kind: z.literal('end-lost') }),
  z.object({ kind: z.literal('ended'), result: z.string(), durationMs: z.number() }),
])

export const CallRowSchema = z.object({
  id: z.string(),
  time: z.string(),
  agent: z.string(),
  tool: z.string(),
  widget: z.string().optional(),
  action: z.string().optional(),
  state: CallStateSchema,
  failed: z.boolean(),
})
export type CallRow = z.infer<typeof CallRowSchema>

const RecordingSchema = z.object({ on: z.boolean(), problem: z.object({ code: z.string(), message: z.string() }).optional() })
export type Recording = z.infer<typeof RecordingSchema>

export const ActivitySchema = z.object({
  calls: z.array(CallRowSchema),
  matching: z.number(),
  recorded: z.number(),
  agents: z.array(z.string()),
  widgets: z.array(z.string()),
  recording: RecordingSchema,
  eventsFolder: z.string(),
})
export type Activity = z.infer<typeof ActivitySchema>

const CallTextSchema = z.object({ text: z.string(), bytes: z.number(), cut: z.boolean().optional() })
export type CallText = z.infer<typeof CallTextSchema>

const AnswerItemSchema = z.union([
  CallTextSchema.extend({ type: z.literal('text') }),
  z.object({ type: z.literal('image'), mimeType: z.string(), width: z.number().optional(), height: z.number().optional(), bytes: z.number() }),
  z.object({ type: z.string(), bytes: z.number() }).transform(({ type, bytes }) => ({ type: 'other' as const, name: type, bytes })),
])
export type AnswerItem = z.infer<typeof AnswerItemSchema>

export const CallContentsSchema = z.object({
  call: CallRowSchema,
  version: z.string(),
  sent: CallTextSchema,
  received: z.array(AnswerItemSchema).optional(),
})
export type CallContents = z.infer<typeof CallContentsSchema>

export const RecordingAnswerSchema = z.object({ on: z.boolean() })

export interface CallFilter {
  agent?: string
  widget?: string
  failed?: true
}
