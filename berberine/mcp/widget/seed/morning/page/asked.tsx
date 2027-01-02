import { SlotFrame, type SlotData } from '@berberine/shell/slot'
import { Button } from '@berberine/shell/ui/button.tsx'
import type { DayData, Run } from './data.ts'
import { Lines } from './lines.tsx'
import { keepPress } from './linked.tsx'

export function questionsIn({ inside }: DayData, card: string): string[] {
  return Object.entries(inside).filter(([, id]) => id === card).map(([name]) => name)
}

export function Asked({ slot, name }: { slot: SlotData, name: string }) {
  const { main } = slot.slots
  const drawings = main?.drawings.filter((drawing) => drawing.name === name) ?? []
  if (main === undefined || drawings.length === 0) return null
  const only = { ...slot, slots: { ...slot.slots, main: { ...main, drawings, open: name } } }
  return <div className="asked" {...keepPress}><SlotFrame data={only} id="main" /></div>
}

export function LooseQuestion({ data, slot, opened }: { data: DayData, slot: SlotData, opened: string }) {
  const { drawings = [], open = '' } = slot.slots.main ?? {}
  const loose = drawings.findLast((drawing) => data.inside[drawing.name] === undefined)?.name
  const shown = [loose, ...questionsIn(data, data.order[0]?.id ?? ''), ...questionsIn(data, opened)]
  return (
    <>
      {loose !== undefined && (
        <div className="beside">
          <Asked key={loose} slot={slot} name={loose} />
          <Lines key={`own:${loose}`} about={`ask:${loose}`} label="Your own answer" lines={[]} open asked={loose} />
        </div>
      )}
      {open !== '' && !shown.includes(open) && <div hidden><SlotFrame data={slot} id="main" /></div>}
    </>
  )
}

export function NewIdea({ data, slot, run }: { data: DayData, slot: SlotData, run: Run }) {
  const { painted } = data
  if (painted === null || slot.slots.main?.drawings.some((drawing) => drawing.name === painted.name) === true) return null
  const judge = (kept: boolean) => () => { void run('judge', { name: painted.name, kept }) }
  return (
    <div className="painted">
      <p>That was new: {painted.what.replace(/\.$/, '')}.</p>
      <div className="choose">
        <Button size="sm" variant="outline" onClick={judge(true)}>More like this</Button>
        <Button size="sm" variant="ghost" onClick={judge(false)}>Not for me</Button>
      </div>
    </div>
  )
}

export function Agreed({ owed, run }: { owed: DayData['owed'], run: Run }) {
  if (owed.length === 0) return null
  return (
    <div className="owed">
      <h2>Agreed</h2>
      {owed.map(({ at, line, canChange }) => (
        <div key={at}>
          <p>{line}</p>
          {canChange && <Button size="sm" variant="ghost" aria-label={`Change: ${line}`} onClick={() => { void run('unanswer', { at }) }}>Change</Button>}
        </div>
      ))}
    </div>
  )
}
