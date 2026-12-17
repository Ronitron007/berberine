/**
 * The icon of the detail as a button (spec `dock`, part `dock.look.panel`): the icon square of the widget at 40 points
 * opens one popover with the icon picker, the colour picker, and Reset. The popover part and the pickers load in lazy
 * chunks, so the start load of the panel holds neither UI SDK, nor the names of the icon set, nor `react-colorful`.
 * Each pick calls the action `setLook` of main with the slug and the changed field, and Reset calls `resetLook`, which
 * deletes both choices, so the look of the definition comes back. The answer shows at once, and the next answer of the
 * query `widgets` replaces it. A refusal of the runtime, such as `bad-look` for a glyph of three letters, shows in the
 * popover. The calls run one after the other. Reset first shows the icon picker, so a colour that waits in the colour
 * picker goes first, and Reset wins.
 * @module @berberine/shell/main-widget/look-popover
 */
import { lazy, Suspense, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { RotateCcw } from 'lucide-react'
import { z } from 'zod'
import { Button } from '../ui/button.tsx'
import { Tabs, TabsList, TabsTrigger } from '../ui/tabs.tsx'
import { useCall } from '@berberine/widget-kit'
import { defaultGlyph, LookIcon } from './look-icon.tsx'
import { LookSchema, type Look, type Widget } from './schema.ts'
import { CallError, Loading, useAnswerUntilRefresh } from './settings.tsx'

const Popover = lazy(() => import('../ui/popover.tsx').then((module) => ({ default: module.Popover })))
const IconPicker = lazy(() => import('./look-pickers.tsx').then((module) => ({ default: module.IconPicker })))
const ColorPicker = lazy(() => import('./look-pickers.tsx').then((module) => ({ default: module.ColorPicker })))

/** The answer of `setLook` and `resetLook` of main: the look after the write. */
const LookAnswerSchema = z.object({ slug: z.string(), look: LookSchema })

/** The size of the icon square of the detail (`dock.look.panel`). */
const DETAIL_ICON = 40

/** The pickers, the switch between them, Reset, and the refusal of the last call. */
function LookPanel({ name, look, busy, error, onPick, onReset }: {
  name: string
  look: Look
  busy: boolean
  error: string | undefined
  onPick: (change: { icon: Look['icon'] } | { color: string }) => void
  onReset: () => void
}) {
  const [kind, setKind] = useState<'icon' | 'color'>('icon')
  return (
    <Tabs value={kind} onValueChange={(value) => { setKind(value === 'color' ? 'color' : 'icon') }} className="brnem-look-pop" data-brne="look-panel" data-busy={busy ? 'true' : 'false'}>
      <TabsList className="w-full" aria-label={`The look of ${name}`}>
        <TabsTrigger value="icon" data-brne="look-open" data-picker="icon">Icon</TabsTrigger>
        <TabsTrigger value="color" data-brne="look-open" data-picker="color">Colour</TabsTrigger>
      </TabsList>
      <Suspense fallback={<Loading />}>
        {kind === 'icon'
          ? <IconPicker name={name} current={look.icon} onPick={(icon) => { onPick({ icon }) }} />
          : <ColorPicker name={name} color={look.color} onPick={(color) => { onPick({ color }) }} />}
      </Suspense>
      <span className="flex items-center justify-between gap-2">
        <CallError message={error} />
        <Button variant="ghost" size="xs" className="ml-auto" disabled={busy} onClick={() => { flushSync(() => { setKind('icon') }); onReset() }}
          aria-label={`Reset the icon and the colour of ${name}`} data-brne="look-reset">
          <RotateCcw />Reset
        </Button>
      </span>
    </Tabs>
  )
}

/**
 * The icon button of the detail and its popover. `open` opens the popover when the detail opens, for Change look of
 * the menu of a row. `onChanged` runs the refresh of the tab after each call that worked.
 */
export function LookButton({ widget, open, onChanged }: { widget: Widget, open: boolean, onChanged: () => void }) {
  const call = useCall()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [kept, keep] = useAnswerUntilRefresh<Look>(widget.look)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const name = widget.title ?? widget.slug
  const look = kept ?? widget.look
  if (look === undefined) return null
  const icon = <LookIcon look={look} size={DETAIL_ICON} fallback={defaultGlyph(name, widget.slug)} />

  async function change(action: 'setLook' | 'resetLook', args: Record<string, unknown>): Promise<void> {
    setBusy(true)
    setError(undefined)
    const answer = await call(action, { slug: widget.slug, ...args })
    setBusy(false)
    if (!answer.ok) { setError(answer.message); return }
    const parsed = LookAnswerSchema.safeParse(answer.result)
    if (parsed.success) keep(parsed.data.look)
    onChanged()
  }
  function run(action: 'setLook' | 'resetLook', args: Record<string, unknown>): void {
    const next = (): Promise<void> => change(action, args)
    queue.current = queue.current.then(next, next)
  }
  return (
    <Suspense fallback={<span className="brnem-look-button" data-brne="look-button">{icon}</span>}>
      <Popover label={`Change the look of ${name}`} trigger={icon} triggerClassName="brnem-look-button" defaultOpen={open} width="w-72">
        <LookPanel name={name} look={look} busy={busy} error={error} onPick={(pick) => { run('setLook', pick) }} onReset={() => { run('resetLook', {}) }} />
      </Popover>
    </Suspense>
  )
}
