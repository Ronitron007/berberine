import { readFileSync } from 'node:fs'
import { readSkin } from '../../berberine/shell/src/skin/load.ts'

export const MORE = `import { useState } from 'react'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Card, CardContent } from '@berberine/shell/ui/card.tsx'
import { Dialog, DialogActions } from '@berberine/shell/ui/dialog.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'
import { Popover } from '@berberine/shell/ui/popover.tsx'
import { Slider } from '@berberine/shell/ui/slider.tsx'
import { SplitView } from '@berberine/shell/ui/split-view.tsx'
import { Switch } from '@berberine/shell/ui/switch.tsx'
import { Table, TableBody, TableCell, TableRow } from '@berberine/shell/ui/table.tsx'
import { Toolbar } from '@berberine/shell/ui/toolbar.tsx'
import { Tooltip } from '@berberine/shell/ui/tooltip.tsx'

export function More() {
  const [presses, setPresses] = useState({ card: 0, inner: 0, busy: 0 })
  const press = (name: keyof typeof presses) => () => { setPresses((all) => ({ ...all, [name]: all[name] + 1 })) }
  return (
    <div id="more" className="flex flex-col gap-4 pb-80" data-presses={JSON.stringify(presses)}>
      <Table><TableBody><TableRow id="table-row"><TableCell>Bread</TableCell></TableRow><TableRow id="table-chosen" data-state="selected"><TableCell>Milk</TableCell></TableRow></TableBody></Table>
      <Card id="card" className="overflow-hidden" onPress={press('card')} label="Open the plan"><CardContent><Button id="inner" onClick={press('inner')}>Add</Button> <Button id="off" disabled>Later</Button> <span id="words">A plan for the week</span><Slider label="Size" min={0} max={9} value={3} onValueCommit={() => undefined} /></CardContent></Card>
      <Button id="busy" busy onClick={press('busy')}>Send</Button>
      <Button id="ghost" variant="ghost">Skip</Button>
      <Toolbar label="Tools"><Button id="first" size="sm" variant="outline">One</Button><Button id="second" size="sm" variant="outline">Two</Button></Toolbar>
      <Switch id="held" aria-label="Held" />
      <List label="Picked"><ListRow title="One" /><ListRow title="Two" selected /><ListRow title="Three" /></List>
      <div className="flex gap-6 ps-24"><Tooltip text="Of a word"><a id="word" href="#more">a word</a></Tooltip><Tooltip text="Of a Button"><Button id="framed">Button</Button></Tooltip></div>
      <div className="ps-40"><Popover label="Details" className="w-32">A box</Popover></div>
      <Dialog label="Remove it" title="Remove the plan?"><DialogActions><Button id="no" variant="outline">No</Button><Button id="yes">Yes</Button></DialogActions></Dialog>
      <div style={{ width: 900, height: 120 }}><SplitView label="History" side="Old">New</SplitView></div>
    </div>
  )
}
`

const reaching = JSON.parse(readFileSync(new URL('../../berberine/shell/src/skin/skins/ink.json', import.meta.url), 'utf8'))
reaching.name = 'reaching'
reaching.title = 'Reaching'
Object.assign(reaching.surface.plate, { hover: { fill: 'hover' } })
Object.assign(reaching.surface.raised, { busy: { lineStyle: 'dashed' } })
Object.assign(reaching.surface.flat.chosen, { corner: 11 })
Object.assign(reaching.surface.bar, { inactive: { fill: 'fill' } })
Object.assign(reaching.surface, {
  row: { rest: { fill: 'none', ink: 'inherit' }, hover: { fill: 'successFill', ink: 'text' }, chosen: { fill: 'accent', ink: 'onAccent' } },
  link: { rest: { fill: 'none', ink: 'link' }, hover: { underline: true } },
  knob: { rest: { fill: 'text', ink: 'card', line: 'line', lineWidth: 2 }, chosen: { fill: 'onAccent', line: 'onAccent' }, pressed: { fill: 'link' } },
})
Object.assign(reaching.shape.sizes, {
  group: { gap: 0 }, divider: { thick: 3, inset: 0 }, page: { side: 24 }, focus: { width: 3, gap: 4 },
  popup: { width: 222, side: 12, ends: 10, bottom: 18, gap: 8 }, tip: { width: 224, gap: 9, bare: 15 }, dialog: { width: 320, side: 20, gap: 16, actions: 21 },
})
reaching.arrangement = { ...reaching.arrangement, popups: 'end' }
export const reach = readSkin(reaching)

const [NONE, GREEN, GOLD, YELLOW, SKY, BLUE] = ['rgba(0, 0, 0, 0)', 'rgb(201, 242, 199)', 'rgb(255, 208, 53)', 'rgb(255, 226, 122)', 'rgb(217, 238, 255)', 'rgb(27, 77, 255)']
const settled = (locator, names) => locator.evaluate((element, names) => {
  window.settle()
  const style = getComputedStyle(element)
  return names.map((name) => style.getPropertyValue(name))
}, names)

async function read(open, layers) {
  const page = await open(layers)
  const at = (selector) => page.locator(selector).first()
  const style = async (selector, ...names) => { const found = await settled(at(selector), names); return names.length === 1 ? found[0] : found }
  const box = (selector) => at(selector).evaluate((element) => { const { left, right, top, bottom } = element.getBoundingClientRect(); return { left, right, top, bottom } })
  const away = () => page.mouse.move(1, 1)
  const over = async (selector, seen, ...names) => { await away(); await at(selector).hover(); return style(seen, ...names) }
  const held = async (selector, seen, ...names) => {
    await over(selector, seen, ...names)
    await page.mouse.down()
    const found = await style(seen, ...names)
    await away()
    await page.mouse.up()
    return found
  }
  const pointTo = async (selector, part = 0.5) => { const { left, right, top, bottom } = await box(selector); await page.mouse.move(left + (right - left) * part, (top + bottom) / 2, { steps: 5 }) }
  const pressOn = async (selector) => { await pointTo(selector); await page.mouse.down(); await page.mouse.up() }
  const fill = 'background-color'
  const tip = async (selector) => {
    const shown = '[data-brne=tooltip]:not([hidden])'
    await over(selector, selector, fill)
    await at(shown).waitFor()
    await page.waitForTimeout(300)
    const [from, to] = [await box(selector), await box(shown)]
    await away()
    await at(shown).waitFor({ state: 'hidden' })
    return Math.round(Math.max(from.top - to.bottom, to.top - from.bottom))
  }
  const found = {
    ground: await style('.brne-surface', 'padding-left'),
    line: await style('[data-brne=split-view-handle]', 'width'),
    row: [await style('#table-row', fill), await over('#table-row', '#table-row', fill), await style('#table-chosen', fill)],
    link: [await style('#link', 'text-decoration-line'), await over('#link', '#link', 'text-decoration-line')],
    card: [await style('#card', fill, 'box-shadow'), await over('#words', '#card', fill, 'box-shadow'), await held('#words', '#card', fill, 'box-shadow')],
    busy: [await at('#busy').getAttribute('aria-busy'), await style('#busy', 'border-top-style')],
    ghost: [await over('#ghost', '#ghost', 'box-shadow'), await held('#ghost', '#ghost', 'box-shadow')],
    knob: await held('#held', '#held [data-slot=switch-thumb]', fill),
    corner: [await style('[aria-label=Picked] > li:nth-child(2)', 'border-top-left-radius'), await style('[aria-label=Picked] > li:nth-child(1)', 'border-bottom-left-radius')],
    tips: [await tip('#word'), await tip('#framed')],
  }
  await away()
  const alone = await style('#card', fill, 'box-shadow')
  await pointTo('#off')
  found.off = JSON.stringify(await style('#card', fill, 'box-shadow')) === JSON.stringify(alone)
  await pressOn('#off')
  await pressOn('#card [data-brne=slider] .brne-track')
  await pointTo('#words', 0.05)
  await page.mouse.down()
  await pointTo('#words', 0.9)
  await page.mouse.up()
  found.selected = await page.evaluate(() => getSelection().toString().length > 5)
  await at('#card > [data-covers]').evaluate((cover) => { cover.focus({ focusVisible: true }) })
  found.mark = await style('#card', 'outline-style', 'outline-width')
  await at('#words').click()
  await at('#inner').click()
  await at('#busy').click({ force: true })
  found.presses = await at('#more').getAttribute('data-presses')
  await page.evaluate(() => { document.documentElement.toggleAttribute('data-inactive', true) })
  found.quiet = await style('[data-brne=toolbar]', fill)
  await at('#first').evaluate((button) => { button.focus({ focusVisible: true }) })
  found.touching = [Math.round((await box('#second')).left - (await box('#first')).right), await style('#first', 'z-index'), await style('#second', 'z-index')]
  await at('#more [data-brne=popover-trigger]').click()
  await at('[data-brne=popover-content]').waitFor()
  await page.waitForTimeout(300)
  const [button, popup] = [await box('#more [data-brne=popover-trigger]'), await box('[data-brne=popover-content]')]
  found.popup = [await style('[data-brne=popover-content]', 'padding'), Math.round(popup.right - button.right)]
  await page.keyboard.press('Escape')
  await at('[data-brne=popover-content]').waitFor({ state: 'hidden' })
  await at('#more [data-brne=dialog-trigger]').click()
  await at('#yes').waitFor()
  await page.waitForTimeout(300)
  found.actions = Math.round((await box('#yes')).left - (await box('#no')).right)
  await page.close()
  return found
}

export async function reached(open, check) {
  const [plain, worn] = [await read(open), await read(open, ['colours', 'surface', 'shape', 'motion', 'arrangement'].map((layer) => `${layer}:${reach.name}`))]
  const both = (name, of, today, given) => { check(name, JSON.stringify(of(plain)) === JSON.stringify(today) && JSON.stringify(of(worn)) === JSON.stringify(given), JSON.stringify([of(plain), of(worn)])) }
  both('a skin sets the ground of a widget with no Page, and the line of a SplitView', ({ ground, line }) => [ground, line], ['12px', '1px'], ['24px', '3px'])
  check('a row of a Table has a look of its own at rest, under the pointer, and chosen', JSON.stringify(worn.row) === JSON.stringify([NONE, GREEN, GOLD]) && new Set(plain.row).size === 3, JSON.stringify([plain.row, worn.row]))
  both('a link has a line below it under the pointer', ({ link }) => link, ['none', 'underline'], ['none', 'underline'])
  check('a Card that a person can press shows the pointer, and a press that the skin left out', worn.card[1][0] === YELLOW && [plain, worn].every(({ card }) => new Set(card.map(String)).size === 3), JSON.stringify([plain.card, worn.card]))
  both('a press on the Card runs it, a press on its Button runs only that Button, and a busy Button does not run', ({ presses }) => presses, '{"card":1,"inner":1,"busy":0}', '{"card":1,"inner":1,"busy":0}')
  both('a disabled Button in a Card, a Slider in it, and a selection of its words do not press the Card', ({ off, selected }) => [off, selected], [true, true], [true, true])
  both('the focus mark of a Card lies outside it, also when the Card cuts its content', ({ mark }) => mark, ['solid', '2px'], ['solid', '3px'])
  check('a busy Button says so, and has the look of the skin', plain.busy[0] === 'true' && worn.busy[0] === 'true' && worn.busy[1] === 'dashed', JSON.stringify([plain.busy, worn.busy]))
  check('a quiet Button shows a press that the skin left out', worn.ghost[0] === 'none' && worn.ghost[1].includes('inset') && plain.ghost.every((shadow) => shadow === 'none'), JSON.stringify([plain.ghost, worn.ghost]))
  check('a knob shows that a person holds it, and a bar shows that its window does not have the keyboard', worn.knob === BLUE && worn.quiet === SKY, JSON.stringify([worn.knob, worn.quiet]))
  both('a chosen row of a List has a corner of its own, and the row before it keeps its corner', ({ corner }) => corner, ['0px', '0px'], ['11px', '0px'])
  both('a Tooltip has one distance from a word and another one from a Button', ({ tips }) => tips, [6, 6], [15, 9])
  check('two Buttons can touch, and the focus mark of the first one lies over the second one', worn.touching[0] === 0 && Number(worn.touching[1]) > 0 && worn.touching[2] === 'auto' && plain.touching[0] > 0, JSON.stringify([plain.touching, worn.touching]))
  check('a popup has a space of its own at its end, and lines up with the end of its button', plain.popup[0] === '12px' && worn.popup[0] === '10px 12px 18px' && worn.popup[1] === 0 && plain.popup[1] !== 0, JSON.stringify([plain.popup, worn.popup]))
  both('a skin sets the space between the Buttons of a Dialog', ({ actions }) => actions, 8, 21)
}
