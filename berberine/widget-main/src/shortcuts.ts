/**
 * The section Shortcuts of the Settings tab of `main` (`window_manager.shortcuts.change`). Electron main owns the keys
 * (`apps/desktop/src/berberine-shortcuts.ts`), so the host passes each request to it with the IPC message
 * `berberine-shortcuts` and parses the answer at this boundary.
 * @module shortcuts
 */
import { z } from 'zod'
import { askMain } from './ask-main.ts'

const shortcutId = z.enum(['front', 'minimise', 'switcher'])

/**
 * The argument of the action `shortcut`: one change of the section. It is the request of Electron main, with no
 * `get`, which the query `settings` sends.
 */
export const shortcutOpInput = z.union([
  z.object({ op: z.literal('stop-record') }),
  z.object({ op: z.enum(['record', 'off', 'reset']), id: shortcutId }),
  z.object({
    op: z.literal('set'),
    id: shortcutId,
    key: z.object({ code: z.string().min(1).max(32), control: z.boolean(), alt: z.boolean(), shift: z.boolean(), meta: z.boolean() }),
  }),
])

/** One request of the section Shortcuts to Electron main. */
export type ShortcutsOp = z.infer<typeof shortcutOpInput> | { op: 'get' }

/** One row of the section. Same shape as `ShortcutRow` of `apps/desktop/src/berberine-shortcut-keys.ts`. */
const shortcutRowSchema = z.object({
  id: shortcutId,
  name: z.string(),
  accelerator: z.string().nullable(),
  keys: z.array(z.string()),
  status: z.enum(['on', 'off', 'refused']),
  isDefault: z.boolean(),
})

/** The state of the shortcuts that Electron main gives. Same shape as `ShortcutsState` of `apps/desktop/src/berberine-shortcut-keys.ts`. */
const shortcutsStateSchema = z.union([
  z.object({
    available: z.literal(true),
    rows: z.array(shortcutRowSchema),
    recording: shortcutId.nullable(),
    file: z.string(),
    fileError: z.string().optional(),
  }),
  z.object({ available: z.literal(false), reason: z.literal('platform') }),
])
export type ShortcutsState = z.infer<typeof shortcutsStateSchema>

/** The code of a refusal of Electron main for a shortcut (`window_manager.errors`, `switcher.errors`), or `unavailable` with no answer. */
const SHORTCUT_REFUSALS = [
  'needs-modifier', 'needs-right-arrow', 'bad-key', 'same-key', 'refused', 'bad-file', 'platform', 'write-failed', 'unavailable',
] as const
export type ShortcutRefusal = typeof SHORTCUT_REFUSALS[number]

/** The answer of Electron main. A refusal carries the state that stays. */
const shortcutsAnswerSchema = z.union([
  z.object({ ok: z.literal(true), state: shortcutsStateSchema }),
  z.object({ ok: z.literal(false), code: z.enum(SHORTCUT_REFUSALS), message: z.string(), state: shortcutsStateSchema.optional() }),
])
export type ShortcutsAnswer = z.infer<typeof shortcutsAnswerSchema>

/**
 * Electron main answers after at most one write of the shortcut file. The wait ends well before the time limit of the
 * action, as the wait of the login item does.
 */
const SHORTCUTS_LIMIT_MS = 2_000

/**
 * Ask Electron main for the shortcuts: read them, or change one and read them back.
 * @param next - the id counter of the shortcut requests.
 */
export function askShortcuts(next: { id: number }, request: ShortcutsOp): Promise<ShortcutsAnswer> {
  const failed = (message: string): ShortcutsAnswer => ({ ok: false, code: 'unavailable', message })
  return askMain(next, { type: 'berberine-shortcuts', ...request }, SHORTCUTS_LIMIT_MS, {
    unavailable: failed('this host has no Electron main, so it has no shortcuts'),
    failed: message => failed(`${message}; the shortcuts are unknown`),
    read: (reply) => {
      const parsed = shortcutsAnswerSchema.safeParse(reply.answer)
      return parsed.success ? parsed.data : failed(`Electron main gave an answer in a shape that the host can not read: ${z.prettifyError(parsed.error)}`)
    },
  })
}
