import { readFileSync } from 'node:fs'
import { readSkin } from '../../berberine/shell/src/skin/load.ts'

const load = (name) => JSON.parse(readFileSync(new URL(`../../berberine/shell/src/skin/skins/${name}.json`, import.meta.url), 'utf8'))

export const PARTS = `import { Alert, AlertTitle } from '@berberine/shell/ui/alert.tsx'
import { Avatar } from '@berberine/shell/ui/avatar.tsx'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { CardFooter, CardHeader, CardTitle } from '@berberine/shell/ui/card.tsx'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'
import { ChipGroup } from '@berberine/shell/ui/chip-group.tsx'
import { Dialog } from '@berberine/shell/ui/dialog.tsx'
import { Plus } from '@berberine/shell/ui/icons.tsx'
import { Input } from '@berberine/shell/ui/input.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'
import { NumberInput } from '@berberine/shell/ui/number-input.tsx'
import { Popover } from '@berberine/shell/ui/popover.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { Select } from '@berberine/shell/ui/select.tsx'
import { Switch } from '@berberine/shell/ui/switch.tsx'
import { Tabs, TabsList, TabsTrigger } from '@berberine/shell/ui/tabs.tsx'
import { Textarea } from '@berberine/shell/ui/textarea.tsx'
import { Later } from './later.tsx'
import { More } from './more.tsx'

export function Parts() {
  return (
    <div className="flex flex-col gap-2 p-4">
      <Button id="press">Save</Button>
      <Button id="tall" size="sm" variant="outline" className="h-10 min-w-20 self-start">On</Button>
      <div className="flex w-16"><Button id="shared" size="sm" variant="outline" className="flex-1">Show the whole list</Button><Button size="sm" className="flex-1">No</Button></div>
      <Button id="wide" size="icon-xs" variant="outline" aria-label="Add" className="size-9">+</Button>
      <Button id="danger" variant="destructive">Delete</Button>
      <Button id="plain" variant="outline">Later</Button>
      <Button id="large" className="text-lg font-normal">Large</Button>
      <Badge id="label" variant="outline">Draft</Badge>
      <Alert id="alert" variant="destructive"><AlertTitle>Not saved</AlertTitle></Alert>
      <CardTitle id="title">Notes</CardTitle>
      <Checkbox id="mark" aria-label="Done" />
      <Checkbox id="ticked" aria-label="Sent" defaultChecked />
      <Switch id="switch" aria-label="Lights" />
      <Input id="field" aria-label="Name" />
      <Input id="wrong" aria-label="Wrong" aria-invalid="true" className="border-border shadow-sm" />
      <div className="relative h-10"><Button id="placed" size="icon-xs" aria-label="Close" className="absolute top-1 right-2"><span id="inside">x</span></Button></div>
      <div id="own" className="brne-plate p-2">A box of the author</div>
      <Avatar name="Ada Lovelace" />
      <Button id="iconed" variant="outline"><svg id="icon" viewBox="0 0 16 16" /></Button>
      <Button size="icon-xs" aria-label="Close it"><svg id="small-icon" viewBox="0 0 16 16" /></Button>
      <Switch id="lit" aria-label="Fan" defaultChecked />
      <Plus id="usual-line" /><Plus id="own-line" strokeWidth={1} /><Plus id="classed-line" className="stroke-1" />
      <Button id="link" variant="link" className="self-start">Read more</Button>
      <List label="Days">
        <ListRow title="Monday" onPress={() => undefined} />
        <ListRow title="Tuesday" />
        <ListRow title="Wednesday" />
      </List>
      <List label="Own"><ListRow title="One" className="rounded-lg" /></List>
      <List label="Open"><ListRow title="Two" selected onPress={() => undefined} /></List>
      <SegmentedControl label="Range" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} value="a" onValueChange={() => undefined} />
      <SegmentedControl label="Wide range" className="max-w-none" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} value="a" onValueChange={() => undefined} />
      <Popover label="More">A box</Popover>
      <Select label="Size" options={[{ value: 's', label: 'Small' }]} value="s" onValueChange={() => undefined} className="w-24" />
      <div id="laid" className="flex w-80 flex-col gap-2">
        <CardHeader><CardTitle>Plan</CardTitle></CardHeader>
        <NumberInput label="Weight" value={70} onValueChange={() => undefined} unit="kg" help="In the morning" />
        <NumberInput label="Height" hideLabel value={180} onValueChange={() => undefined} />
        <Textarea label="Note" value="Two short lines" onValueChange={() => undefined} />
        <ChipGroup label="Days" options={[{ value: 'm', label: 'Mon' }, { value: 't', label: 'Tue' }]} value={['m']} onValueChange={() => undefined} />
        <Select label="Unit" options={[{ value: 'k', label: 'Kilogram' }, { value: 'p', label: 'Pound' }]} value="k" onValueChange={() => undefined} />
        <Tabs defaultValue="a"><TabsList><TabsTrigger value="a">Day</TabsTrigger><TabsTrigger value="b">Week</TabsTrigger></TabsList></Tabs>
        <List label="Meals"><ListRow title="Lunch" /><ListRow title="Dinner" /></List>
        <CardFooter className="gap-2"><Button variant="outline">Cancel</Button><Button>Store</Button></CardFooter>
        <Dialog label="Open plan" title="A plan">Text</Dialog>
      </div>
      <Later />
      <More />
    </div>
  )
}
`

const later = load('ink')
later.name = 'made-later'
later.title = 'Made later'
later.shape.corners.md = 13
later.type.text = ['Courier New']
later.surface.raised.rest.lineWidth = 3
later.surface.plate.rest.lineStyle = 'dashed'
later.colours.light.accent = '#8A1C7C'
later.colours.light.accentPressed = '#6E1463'
later.colours.light.onAccent = '#FFFFFF'
later.colours.light.control = '#F1E3EF'
later.shape.sizes.field = { height: 47, side: 21 }
later.surface.check.rest.lineStyle = 'dotted'
later.colours.light.errorNote = '#FBE0E4'
later.colours.light.clearFill = '#E9F7E0'
later.type.styles = { title: { size: 19, line: 24 }, control: { size: 15, line: 20, weight: 500 } }
later.motion.control.time = 210
export const skin = readSkin(later)
export const other = readSkin(load('frost'))
export const still = readSkin(load('terminal'))

export const titled = readSkin(load('plain'))
const stately = load('ink')
stately.name = 'stately'
const sign = (x) => ({ shadow: [{ x, y: 0, colour: 'text' }], shift: [0, 0] })
export const SIGNS = { inactive: 1, hover: 2, focus: 3, open: 4, pressed: 5, busy: 6, disabled: 7, chosen: 8, 'chosen.inactive': -1, 'chosen.hover': -2, 'chosen.focus': -3, 'chosen.open': -4, 'chosen.pressed': -5, 'chosen.busy': -6, 'chosen.disabled': -7 }
for (const [state, x] of Object.entries(SIGNS)) stately.surface.raised[state] = { ...stately.surface.raised[state], ...sign(x) }
stately.surface.raised.rest.shadow = []
for (const state of ['inactive', 'hover', 'focus', 'pressed', 'chosen', 'chosen.inactive', 'chosen.focus', 'chosen.pressed']) stately.surface.flat[state] = { ...stately.surface.flat[state], shadow: sign(SIGNS[state]).shadow }
export const IN_A_CHOSEN_ROW = [[[], ['chosen', undefined]], [['inactive'], ['chosen.inactive', undefined]], [['hover'], ['chosen', 'chosen']], [['focus'], ['chosen', 'chosen.focus']], [['hover', 'pressed'], ['chosen', 'chosen.pressed']]]
stately.surface.raised.pressed.corner = 2
stately.surface.fade = 60
Object.assign(stately.shape.sizes, {
  focus: { width: 4, gap: 5 }, avatar: { corner: 16 }, badge: { height: 26, side: 13 }, divider: { thick: 2, inset: 30 },
  button: { xs: { height: 24, side: 8, icon: 14 }, sm: { height: 28, side: 10 }, md: { height: 36, side: 12, icon: 22 }, lg: { height: 40, side: 16 } },
  switch: { width: 52, height: 32, gap: 2, knob: { off: 12, on: 20, pressed: 28 } },
  row: { height: 44, side: 10, start: 18, end: 6, corner: 3, outer: 15 }, tabs: { height: 36, side: 8, gap: 7, most: 200, segment: 9 },
  popup: { width: 222, side: 21, ends: 17, gap: 13 }, menu: { least: 190, most: 300, side: 6 }, bar: { side: 14, ends: 12 },
})
export const states = readSkin(stately)
const laidOut = (name, arrangement) => readSkin({ version: 1, name, title: name, arrangement })
export const laid = laidOut('laid', { actions: 'end', labels: 'beside', rows: 'apart', tabs: 'fill', titles: 'center', tick: 'start' })
export const spread = laidOut('spread', { actions: 'fill' })
export const COMBINED = [
  [[], undefined], [['inactive'], 'inactive'], [['inactive', 'hover'], 'hover'], [['hover', 'focus'], 'focus'], [['focus', 'open'], 'open'], [['open', 'hover', 'pressed'], 'pressed'],
  [['busy', 'hover'], 'busy'], [['busy', 'disabled'], 'disabled'], [['chosen'], 'chosen'], [['chosen', 'inactive'], 'chosen.inactive'], [['chosen', 'hover'], 'chosen.hover'],
  [['chosen', 'hover', 'pressed'], 'chosen.pressed'], [['chosen', 'focus'], 'chosen.focus'], [['chosen', 'disabled', 'inactive'], 'chosen.disabled'],
]
