/**
 * The section Shortcuts of the Settings tab (`window_manager.shortcuts.change`, `switcher.settings`): one row for Bring
 * all to front, one for Minimise all, and one for Switch widgets, each with its key, its status, Change, Turn off, and
 * Reset. The row Switch widgets also tells how the operator uses its keys, because its back key has no row. Each control calls the action
 * `shortcut` of main with one change, and then runs `refresh`. Electron main checks each key, so the row shows its
 * refusal. The page talks only to the host (`widget.page_channel`).
 * @module @berberine/shell/main-widget/shortcuts
 */
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { useHotkeyRecorder } from '@tanstack/react-hotkeys'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { CallError, Loading, Section, SectionProblem, useSwitchCall } from './settings.tsx'

const ShortcutIdSchema = z.enum(['front', 'minimise', 'switcher'])
type ShortcutId = z.infer<typeof ShortcutIdSchema>

/** One row of the section. Same shape as `ShortcutRow` of `apps/desktop/src/berberine-shortcut-keys.ts`. */
const ShortcutRowSchema = z.object({
  id: ShortcutIdSchema,
  name: z.string(),
  accelerator: z.string().nullable(),
  keys: z.array(z.string()),
  status: z.enum(['on', 'off', 'refused']),
  isDefault: z.boolean(),
})
type ShortcutRow = z.infer<typeof ShortcutRowSchema>

/** The time limit of a recording, the same as `RECORD_LIMIT_MS` of `apps/desktop/src/berberine-shortcut-keys.ts`. */
const RECORD_LIMIT_MS = 30_000

/** The part `shortcuts` of the query `settings`: the state of Electron main, or a refusal. */
const ShortcutsAnswerSchema = z.union([
  z.object({
    ok: z.literal(true),
    available: z.literal(true),
    rows: z.array(ShortcutRowSchema),
    recording: ShortcutIdSchema.nullable(),
    file: z.string(),
    fileError: z.string().optional(),
  }),
  z.object({ ok: z.literal(true), available: z.literal(false), reason: z.literal('platform') }),
  z.object({ ok: z.literal(false), code: z.string(), message: z.string() }),
])

type SwitchCall = ReturnType<typeof useSwitchCall>

/**
 * The recording of a new key. Change asks Electron main to stop the keys first, and only then the page records the
 * next key by its physical code. Escape, Tab, Backspace, Delete, a loss of focus, or the time limit stops the
 * recording and keeps the old key. When Electron main ends its recording (its time limit, or a close of the panel),
 * the page ends its recording too.
 * @param mainRecording - the recording of Electron main from the query, or undefined when the query gives none.
 */
function useShortcutRecording(control: SwitchCall, refresh: () => void, mainRecording: ShortcutId | null | undefined) {
  const [recording, setRecording] = useState<ShortcutId | undefined>(undefined)
  const target = useRef<ShortcutId | undefined>(undefined)
  const limit = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  /** End the recording of the page. Gives the id that was recording, or undefined. */
  function endRecording(): ShortcutId | undefined {
    const id = target.current
    target.current = undefined
    clearTimeout(limit.current)
    limit.current = undefined
    setRecording(undefined)
    return id
  }
  function stopRecording(): void {
    if (endRecording() === undefined) return
    void control.run('shortcut', { op: 'stop-record' }).then(() => { refresh() })
  }
  const recorder = useHotkeyRecorder({
    recordBy: 'code',
    platform: 'mac',
    cancelOnBlur: true,
    onRecord: (_hotkey, { event }) => {
      const id = endRecording()
      if (id === undefined) return
      const key = { code: event.code, control: event.ctrlKey, alt: event.altKey, shift: event.shiftKey, meta: event.metaKey }
      void control.run('shortcut', { op: 'set', id, key }).then(() => { refresh() })
    },
    onCancel: stopRecording,
    // The recorder stops itself at Backspace or Delete with no modifier, and then calls only onClear.
    onClear: stopRecording,
  })
  useEffect(() => () => { clearTimeout(limit.current) }, [])
  const mainEnded = useEffectEvent(() => { if (endRecording() !== undefined) recorder.stopRecording() })
  useEffect(() => { if (mainRecording === null) mainEnded() }, [mainRecording])
  async function start(id: ShortcutId): Promise<void> {
    const result = await control.run('shortcut', { op: 'record', id })
    if (result === undefined) { refresh(); return }
    target.current = id
    setRecording(id)
    recorder.startRecording()
    // Electron main ends the recording after RECORD_LIMIT_MS and has no way to tell the page. The page ends it too.
    limit.current = setTimeout(() => { recorder.cancelRecording() }, RECORD_LIMIT_MS)
    refresh()
  }
  return { recording, start, cancel: () => { recorder.cancelRecording() } }
}

/** One row of the section: the name, the keys or the prompt of a recording, and the controls. */
function ShortcutRowView({ row, here, locked, error, onChange, onCancel, onOff, onReset }: {
  row: ShortcutRow, here: boolean, locked: boolean, error: string | undefined | null,
  onChange: () => void, onCancel: () => void, onOff: () => void, onReset: () => void,
}) {
  return (
    <li className="brnem-setting-row flex-wrap" data-brne="shortcut" data-id={row.id} data-status={row.status} data-accelerator={row.accelerator ?? ''}>
      <span className="flex min-w-0 flex-col">
        <span className="font-medium text-foreground">{row.name}</span>
        <span className="text-[11px] text-muted-foreground" data-brne="shortcut-keys">
          {here
            ? row.id === 'switcher' ? 'Press the new modifiers with →. Esc cancels.' : 'Press the new key. Esc cancels.'
            : row.keys.length === 0 ? 'Off' : row.keys.map((key, index) => <kbd key={index} className="brnem-kind font-mono">{key}</kbd>)}
          {row.status === 'refused' && !here ? <span className="text-destructive-text" data-brne="shortcut-refused"> macOS refused this key</span> : null}
        </span>
        {row.id === 'switcher' && row.status === 'on' && !here
          ? <span className="text-[11px] text-muted-foreground" data-brne="shortcut-hint">Hold, then press → or ← to choose. Let go to open.</span>
          : null}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        {here
          ? <Button variant="ghost" size="xs" data-brne="shortcut-cancel" onClick={onCancel}>Cancel</Button>
          : <Button variant="ghost" size="xs" data-brne="shortcut-change" disabled={locked} onClick={onChange}>Change</Button>}
        <Button variant="ghost" size="xs" data-brne="shortcut-off" disabled={locked || row.status === 'off'} onClick={onOff}>Turn off</Button>
        <Button variant="ghost" size="xs" data-brne="shortcut-reset" disabled={locked || (row.isDefault && row.status === 'on')} onClick={onReset}>Reset</Button>
      </span>
      {error === null ? null : <span className="basis-full"><CallError message={error} /></span>}
    </li>
  )
}

/** The section Shortcuts. `shortcuts` is the part `shortcuts` of the query `settings`, or null while it loads. */
export function ShortcutsView({ shortcuts, refresh }: { shortcuts: unknown, refresh: () => void }) {
  const control = useSwitchCall()
  // The row of the last call: its refusal shows in that row (window_manager.shortcuts.keys).
  const [errorRow, setErrorRow] = useState<ShortcutId | undefined>(undefined)
  const parsed = shortcuts === null || shortcuts === undefined ? undefined : ShortcutsAnswerSchema.safeParse(shortcuts)
  const state = parsed?.success === true && parsed.data.ok && parsed.data.available ? parsed.data : undefined
  const { recording, start, cancel } = useShortcutRecording(control, refresh, state?.recording)
  const extra = { 'data-done': String(control.done), 'data-busy': control.busy ? 'true' : 'false', 'data-recording': recording ?? '' }
  const section = (body: ReactNode) => <Section title="Shortcuts" dw="settings-shortcuts" extra={extra}>{body}</Section>
  if (parsed === undefined) return section(<Loading />)
  if (!parsed.success) return section(<SectionProblem text={`The host gave the shortcuts in a shape that the page can not read: ${z.prettifyError(parsed.error)}`} />)
  if (state === undefined) {
    return section(<p className="brnem-section-note" data-brne="shortcuts-note">{parsed.data.ok ? 'The shortcuts need macOS.' : parsed.data.message}</p>)
  }
  async function change(id: ShortcutId, op: 'off' | 'reset'): Promise<void> {
    setErrorRow(id)
    await control.run('shortcut', { op, id })
    refresh()
  }
  const locked = control.busy || recording !== undefined || state.fileError !== undefined
  return section(<>
    <p className="brnem-section-note">These keys work in any app. A key needs ⌘ or ⌃.</p>
    {/* window_manager.shortcuts.keys: macOS gives a key that two apps use to both apps, and berberine can not see it (#321). */}
    <p className="brnem-section-note" data-brne="shortcuts-clash-note">If another app uses the same key, both react.</p>
    {state.fileError === undefined ? null : (
      <div className="brnem-callout" data-tone="error" role="alert" data-brne="shortcuts-file-error">
        <strong>The shortcut file does not parse.</strong> {state.fileError} The default keys work. Fix or delete <code className="font-mono">{state.file}</code>, then restart berberine.
      </div>
    )}
    <ul className="brnem-settings-list">
      {state.rows.map(row => (
        <ShortcutRowView key={row.id} row={row} here={recording === row.id} locked={locked} error={errorRow === row.id ? control.error : null}
          onChange={() => { setErrorRow(row.id); void start(row.id) }} onCancel={cancel}
          onOff={() => { void change(row.id, 'off') }} onReset={() => { void change(row.id, 'reset') }} />
      ))}
    </ul>
  </>)
}
