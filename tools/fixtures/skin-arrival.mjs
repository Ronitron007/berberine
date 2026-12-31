import { readSkin } from '../../berberine/shell/src/skin/load.ts'

const calm = { time: 120, curve: [0.2, 0, 0, 1] }
export const moving = readSkin({ version: 1, name: 'moving', title: 'Moving', motion: { control: calm, panel: { ...calm, entry: { kind: 'fade' } }, leave: calm, arrive: { time: 400, curve: [0.3, 0, 0.3, 1], entry: { kind: 'slide', by: 8 } } } })

export const LATER = `import { useState } from 'react'
import { Alert, AlertTitle } from '@berberine/shell/ui/alert.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'
import { Table, TableBody, TableCell, TableRow } from '@berberine/shell/ui/table.tsx'

function Rows({ names }: { names: string[] }) {
  return (
    <>
      <List label="Rows that come">{names.map((name) => <ListRow key={name} title={name} />)}</List>
      <Table><TableBody>{names.map((name) => <TableRow key={name}><TableCell>{name}</TableCell></TableRow>)}</TableBody></Table>
    </>
  )
}

export function Later() {
  const [names, setNames] = useState(['old'])
  const [open, setOpen] = useState(false)
  return (
    <div id="later">
      <button id="one-more" onClick={() => { setNames(['new', ...names]) }}>One more</button>
      <button id="whole" onClick={() => { setOpen(true) }}>A whole List</button>
      {names.length > 1 && <Alert className="came"><AlertTitle>One came</AlertTitle></Alert>}
      <Rows names={names} />
      {open && <div id="opened"><Rows names={['a', 'b']} /></div>}
    </div>
  )
}
`

const READY = 700
const WATCH = 600
const ARRIVING = ':is([data-brne=list-row], [data-slot=table-row], [data-slot=alert])'

const watch = (page, press) => page.evaluate(async ([press, watched, arriving]) => {
  const old = new Set(document.querySelectorAll(arriving))
  document.querySelector(press)?.click()
  const lowest = { new: [], old: [] }
  const last = []
  for (const end = performance.now() + watched; performance.now() < end; await new Promise(requestAnimationFrame)) {
    last.length = 0
    for (const thing of document.querySelectorAll(arriving)) {
      const { opacity, transform } = getComputedStyle(thing)
      const look = [Number(opacity), transform === 'none' ? 0 : new DOMMatrix(transform).m42]
      last.push(look)
      const kind = old.has(thing) ? 'old' : 'new'
      if (look[0] < 0.9 && look[1] < -1) lowest[kind].push(thing.dataset.slot ?? thing.dataset.brne)
    }
  }
  return { moved: [...new Set(lowest.new)].sort(), old: lowest.old.length, rest: last.every(([opacity, down]) => opacity === 1 && down === 0) }
}, [press, WATCH, ARRIVING])

export async function arrivals(open, layers, media) {
  const page = await open(layers, media)
  const first = await watch(page, 'none')
  await page.waitForTimeout(READY)
  const added = await watch(page, '#one-more')
  const opened = await watch(page, '#whole')
  const show = (display) => page.evaluate((display) => { document.getElementById('later').style.display = display }, display)
  await show('none')
  await page.waitForTimeout(100)
  await show('')
  const shown = await watch(page, 'none')
  await page.close()
  return { first, added, opened, shown }
}
export const STILL = { moved: [], old: 0, rest: true }
