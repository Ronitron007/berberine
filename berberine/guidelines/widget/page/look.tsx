import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { ChipGroup } from '@berberine/shell/ui/chip-group.tsx'
import { MoveHorizontal } from '@berberine/shell/ui/icons.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'
import { Text } from '@berberine/shell/ui/text.tsx'
import { COUNTS } from './counts.ts'
import type { Show, Shown } from './model.ts'
import { Listen, Money, Settings, Talk, Today, Waiting } from './scenes.tsx'

interface Change { rule: string, title: string, note: string }
interface Scene { value: string, label: string, view: ReactNode, changes: Change[] }

const SCENES: Scene[] = [
  { value: 'settings', label: 'Settings', view: <Settings />, changes: [
    { rule: 'both.accent-for-main-action', title: 'Yellow means one thing', note: 'Only the main button, a switch that is on, and the chosen item' },
    { rule: 'm3.divider-around-groups', title: 'Rows are plates', note: 'A small gap parts them, with no line between them' },
    { rule: 'both.on-state-seen-at-once', title: 'On and off look different', note: 'Off is an empty outline, on is full yellow' },
    { rule: 'both.segments-equal-width', title: 'Segments share the width', note: 'They followed the length of their word' },
    { rule: 'both.tinted-secondary-controls', title: 'All other controls are grey', note: 'A fill says press, so Cancel needs no outline' },
  ] },
  { value: 'money', label: 'Money', view: <Money />, changes: [
    { rule: 'm3.key-number-large', title: 'One number leads', note: '44 points here, in the brand font' },
    { rule: 'both.weight-size-colour-hierarchy', title: 'Six sizes, three weights', note: 'Plain text, bold labels, one heavy number' },
    { rule: 'both.chart-data-strongest', title: 'The bars are the loudest part', note: 'The words under them stay quiet' },
    { rule: 'both.window-margin-sixteen', title: '16 points at each edge', note: 'It was 12' },
  ] },
  { value: 'today', label: 'To-do', view: <Today />, changes: [
    { rule: 'both.pointer-target-size', title: 'Easier to hit', note: 'Each checkbox takes a click in 28 points around it' },
    { rule: 'both.comfortable-density', title: 'Rows with room', note: 'At least 40 points high' },
    { rule: 'hig.type-mac-titles', title: 'Titles in the steps of the Mac', note: '26, 22, 17 and 15 points' },
    { rule: 'both.few-depth-effects', title: 'No bevel', note: 'Only a menu or a dialog has a shadow' },
  ] },
  { value: 'waiting', label: 'Waiting', view: <Waiting />, changes: [
    { rule: 'm3.color-outline-soft', title: 'Cards have no line', note: 'A lighter plate shows where a card ends' },
    { rule: 'm3.button-emphasis-order', title: 'Four steps of buttons', note: 'Yellow, dark grey, light grey, bare' },
    { rule: 'both.more-than-colour', title: 'Each state has a shape', note: 'So it does not need the colour' },
    { rule: 'both.nested-corners-concentric', title: 'Corners fit into each other', note: '8, 12 and 16 points, and 4 or 6 inside those' },
  ] },
  { value: 'listen', label: 'Listen', view: <Listen />, changes: [
    { rule: 'both.current-place-marked', title: 'You see what is chosen', note: 'The chosen row has a soft yellow plate' },
    { rule: 'm3.progress-line-size', title: 'A thin line for progress', note: '4 points, with no box around it' },
    { rule: 'both.hover-tint-not-motion', title: 'Nothing moves under the pointer', note: 'Only the tint changes' },
  ] },
  { value: 'talk', label: 'Chat', view: <Talk />, changes: [
    { rule: 'm3.color-outline-strong', title: 'A line says type here', note: 'A grey fill says press here' },
    { rule: 'both.line-height-long-text', title: 'More air between lines', note: '20 points for text of 13' },
    { rule: 'both.quiet-secondary-text', title: 'Names lead, times follow', note: 'The quiet grey passes in both skins' },
  ] },
]

const MIDDLE = 50
const STEP = 5
const clamp = (value: number): number => Math.min(100, Math.max(0, value))

function Wipe({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(MIDDLE)
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (at > 1) return undefined
    document.body.dataset['kit'] = 'next'
    return () => { delete document.body.dataset['kit'] }
  }, [at])
  const follow = (event: PointerEvent) => {
    const box = stage.current?.getBoundingClientRect()
    if (box !== undefined) setAt(clamp((event.clientX - box.left) / box.width * 100))
  }
  const keys = (event: KeyboardEvent) => {
    const next = { ArrowLeft: at - STEP, ArrowRight: at + STEP, Home: 0, End: 100 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setAt(clamp(next))
  }
  return (
    <div className="wipe" data-held={held} style={{ ['--at' as string]: `${String(at)}%` }}>
      <div className="wipe-names" data-kit="next">
        <button type="button" aria-pressed={at >= 99} onClick={() => { setAt(at >= 99 ? MIDDLE : 100) }}>Today</button>
        <button type="button" aria-pressed={at <= 1} onClick={() => { setAt(at <= 1 ? MIDDLE : 0) }}>New look</button>
      </div>
      <div className="frame">
        <div ref={stage} className="stage">
          <div className="pane" role="group" aria-label="Today" inert={at <= 1} data-kit="today">{children}</div>
          <div className="pane pane-next" role="group" aria-label="New look" inert={at >= 99} data-kit="next">{children}</div>
        </div>
        <div
          role="slider" tabIndex={0} aria-label="Drag to compare" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at)} aria-valuetext={`${String(Math.round(at))}% today, ${String(Math.round(100 - at))}% new look`} className="handle"
          onKeyDown={keys}
          onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); setHeld(true) }}
          onPointerMove={(event) => { if (held) follow(event) }}
          onPointerUp={() => { setHeld(false) }}
          onPointerCancel={() => { setHeld(false) }}
        ><span><MoveHorizontal aria-hidden="true" /></span></div>
      </div>
      <Text size="xs" muted className="text-center">Both sides are live parts: drag the handle, press things.</Text>
    </div>
  )
}

export function Look({ shown, show }: { shown: Shown, show: Show }) {
  const scene = SCENES.find(({ value }) => value === shown.scene) ?? SCENES[0]
  if (scene === undefined) return null
  return (
    <div className="look">
      <div className="picker" data-kit="next">
        <ChipGroup label="Example widget" multiple={false} options={SCENES.map(({ value, label }) => ({ value, label }))} value={[scene.value]} onValueChange={(values) => { const next = values.at(-1); if (next !== undefined) show({ scene: next }) }} />
      </div>
      <Wipe key={scene.value}>{scene.view}</Wipe>
      <div className="notes" data-kit="next">
        <section className="flex flex-col gap-2">
          <Text heading={2} size="base">What changed, and which rule asked for it</Text>
          <List label="What changed">
            {scene.changes.map(({ rule, title, note }) => <ListRow key={rule} title={title} note={note} wrap onPress={() => { show({ open: rule }) }} />)}
          </List>
        </section>
        <section className="flex flex-col gap-2">
          <Text heading={2} size="base">Faults the checker counts</Text>
          <table className="counts">
            <thead><tr><th scope="col">In {COUNTS.drawings} drawings</th><th scope="col">Today</th><th scope="col">New</th></tr></thead>
            <tbody>{COUNTS.rows.map(({ name, today, next }) => <tr key={name}><th scope="row">{name}</th><td>{today}</td><td>{next}</td></tr>)}</tbody>
          </table>
        </section>
      </div>
    </div>
  )
}
