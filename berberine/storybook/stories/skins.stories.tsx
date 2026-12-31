import { type SyntheticEvent, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor } from 'storybook/test'
import { isChosen, MATERIALS, type Material, MATERIAL_NAMES, type Moment, momentOf, type State, type Tone } from '../../shell/src/skin/contract.ts'
import { TEXT_NAMES, TEXTS, textClass } from '../../shell/src/skin/text.ts'
import { Collapsible } from '@berberine/shell/ui/collapsible.tsx'
import { Dialog } from '@berberine/shell/ui/dialog.tsx'
import { Popover } from '@berberine/shell/ui/popover.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { Select } from '@berberine/shell/ui/select.tsx'
import { Slider } from '@berberine/shell/ui/slider.tsx'
import { Switch } from '@berberine/shell/ui/switch.tsx'
import { Text } from '@berberine/shell/ui/text.tsx'
import { SKINS } from '../.storybook/skins.ts'
import { Bench } from './skins.bench.tsx'
import { type Fixture, FIXTURES } from './skins.fixtures.ts'

export default { title: 'Skins/Try a skin', component: Bench } satisfies Meta<typeof Bench>
type Story = StoryObj<typeof Bench>

export const Evening: Story = { args: { lights: FIXTURES.evening } }
export const Empty: Story = { args: { lights: FIXTURES.empty } }
export const Loading: Story = { args: { lights: FIXTURES.loading } }
export const Failed: Story = { args: { lights: FIXTURES.failed } }
export const ManyRows: Story = { args: { lights: FIXTURES.many } }
export const LongNames: Story = { args: { lights: FIXTURES.long } }

const STORY_OF: Record<Fixture, string> = { evening: 'evening', empty: 'empty', loading: 'loading', failed: 'failed', many: 'many-rows', long: 'long-names' }

function fit({ currentTarget: frame }: SyntheticEvent<HTMLIFrameElement>) {
  const root = frame.contentDocument?.querySelector<HTMLElement>('#storybook-root')
  if (root) new ResizeObserver(() => { frame.style.height = `${root.offsetHeight}px` }).observe(root)
}

function Wall({ mode, fixtures }: { mode: string, fixtures: Fixture[] }) {
  return (
    <div className="flex w-screen flex-col gap-6 overflow-x-auto p-6 text-foreground">
      {fixtures.map((fixture) => (
        <div key={fixture} className="flex gap-6">
          {SKINS.map(({ name, title }) => (
            <figure key={name} className="flex w-80 shrink-0 flex-col gap-2">
              <figcaption className="text-sm font-semibold">{title}</figcaption>
              <iframe loading="lazy" onLoad={fit} title={`${title}, ${fixture}`} className="h-[600px] w-80 border-0" src={`iframe.html?id=skins-try-a-skin--${STORY_OF[fixture]}&viewMode=story&globals=skin:${name};mode:${mode}`} />
            </figure>
          ))}
        </div>
      ))}
    </div>
  )
}

export const AllSkins: Story = { parameters: { bare: true }, render: (_args, { globals }) => <Wall mode={String(globals['mode'])} fixtures={['evening']} /> }
export const AllSkinsAllStates: Story = { parameters: { bare: true }, render: (_args, { globals }) => <Wall mode={String(globals['mode'])} fixtures={Object.keys(FIXTURES) as Fixture[]} /> }

const box = 'flex min-h-12 min-w-24 items-center justify-center rounded-lg px-3 text-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus'
const classOf = (material: Material) => [MATERIALS[material].of, material].flatMap((name) => name === undefined ? [] : [`brne-${name}`]).join(' ')
const tonesOf = (material: Material): readonly (Tone | undefined)[] => MATERIALS[material].tones.length > 1 ? MATERIALS[material].tones : [undefined]

const MARKS: Partial<Record<Moment, object>> = { open: { 'aria-expanded': true }, busy: { 'aria-busy': true }, dragged: { 'data-dragging': '' }, disabled: { 'data-disabled': '' } }
const markOf = (state: State) => { const moment = momentOf(state); return moment === undefined ? undefined : MARKS[moment] }
const marksOf = (state: State) => ({ ...(isChosen(state) ? { 'data-chosen': '' } : {}), ...markOf(state) })

export const Materials: Story = { parameters: { wide: true }, render: () => (
  <div className="flex flex-col gap-5">
    {MATERIAL_NAMES.map((material) => (
      <section key={material} className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">{material}</h2>
        <p className="text-xs text-muted-foreground">{MATERIALS[material].about}</p>
        <div className="flex flex-wrap gap-3">
          {tonesOf(material).map((tone) => <button key={tone ?? material} type="button" className={`${box} ${classOf(material)} ${tone === undefined ? '' : `brne-tone-${tone}`}`}>{tone ?? 'rest'}</button>)}
          {MATERIALS[material].states.some((state) => state === 'chosen') ? <button type="button" aria-pressed className={`${box} ${classOf(material)}`}>chosen</button> : null}
          {MATERIALS[material].may.filter((state) => markOf(state) !== undefined).map((state) => <button key={state} type="button" {...marksOf(state)} className={`${box} ${classOf(material)}`}>{state}</button>)}
          {MATERIALS[material].states.some((state) => state === 'scrolled') ? <div data-scrolled="" className={`${box} ${classOf(material)}`}>scrolled</div> : null}
        </div>
      </section>
    ))}
  </div>
) }

const isNumber = (name: string) => name.startsWith('number')

export const TextStyles: Story = { parameters: { wide: true }, render: () => (
  <dl className="flex flex-col gap-5">
    {TEXT_NAMES.map((name) => (
      <div key={name} className="flex flex-col gap-1">
        <dt className="text-xs text-muted-foreground">{name}: {TEXTS[name].about}</dt>
        <dd className={`${textClass(name)} m-0 truncate`}>{isNumber(name) ? '1,284' : 'Lights in the hall go off at eleven'}</dd>
      </div>
    ))}
  </dl>
) }

const ROOMS = [{ value: 'hall', label: 'Hall' }, { value: 'attic', label: 'Attic' }, { value: 'garden', label: 'Garden' }]

function Movements() {
  const [room, setRoom] = useState('hall')
  const [on, setOn] = useState(false)
  const [light, setLight] = useState(40)
  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl label="Room" options={ROOMS} value={room} onValueChange={setRoom} />
      <label className="flex items-center justify-between gap-2">Lights <Switch checked={on} onCheckedChange={setOn} /></label>
      <Slider label="Brightness" min={0} max={100} value={light} onValueCommit={setLight} />
      <Select label="Room, as a list" options={ROOMS} value={room} onValueChange={setRoom} />
      <div className="flex gap-2">
        <Popover label="Popover"><Text>A box beside its button.</Text></Popover>
        <Dialog label="Dialog" title="Turn off each light?"><Text>A box over the page.</Text></Dialog>
      </div>
      <Collapsible title="Schedule"><Text>The lights go off at eleven.</Text></Collapsible>
    </div>
  )
}

const SLOW = { timeout: 5_000 }
const milliseconds = (time: string) => Number.parseFloat(time) * (time.endsWith('ms') ? 1 : 1000)
const timeOf = (step: string, own: string) => milliseconds(getComputedStyle(document.body).getPropertyValue(`--brne-${step}-time`) || own)

export const Motion: Story = { render: () => <Movements />, play: async ({ canvas }) => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const knob = getComputedStyle(canvas.getByRole('switch').firstElementChild ?? document.body)
  await expect(milliseconds(knob.transitionDuration)).toBeCloseTo(timeOf('control', '150ms'))
  await expect(knob.transitionProperty.includes('transform')).toBe(!still)
  for (const [name, part] of [['Popover', 'popover-content'], ['Dialog', 'dialog-content']] as const) {
    await userEvent.click(canvas.getByRole('button', { name }))
    const box = await waitFor(() => { const found = document.querySelector(`[data-brne=${part}]`); if (found === null) throw new Error(`no ${part}`); return found }, SLOW)
    const look = getComputedStyle(box)
    if (still) await expect(look.transitionProperty).toBe('none')
    else await expect(milliseconds(look.transitionDuration)).toBeCloseTo(timeOf('panel', '100ms'))
    await waitFor(async () => { await expect([look.opacity, look.transform]).toEqual(['1', 'none']) }, SLOW)
    await userEvent.keyboard('{Escape}')
    await waitFor(async () => { await expect(document.querySelector(`[data-brne=${part}]`)).toBeNull() }, SLOW)
  }
} }
