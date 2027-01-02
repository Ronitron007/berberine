import { createLibrary, defineComponent } from '@openuidev/react-lang'
import { useState } from 'react'
import { z } from 'zod'
import { isSlotData, PortsContext, useSlotPorts, type SlotData } from '@berberine/shell/slot'
import { Beside } from './beside.tsx'
import { dayData, type DayData } from './data.ts'
import { modelOf, type Pulled } from './day-model.ts'
import { Ruler } from './ruler.tsx'
import { Sky } from './sky.tsx'
import { useMoves, useNow, useOpenedCard } from './use-day.ts'
import { skyPlaces, useRuler } from './use-ruler.ts'

function Day({ data, slot }: { data: DayData, slot: SlotData }) {
  const ports = useSlotPorts(slot)
  const { now, refresh } = useNow()
  const [pulled, setPulled] = useState<Pulled | null>(null)
  const { run, error, said } = useMoves(data, now, refresh)
  const model = modelOf(data, now, pulled)
  const hands = useRuler(data, model, run)
  const { held, over, point } = hands
  const card = useOpenedCard()
  const places = held === null ? [] : skyPlaces(held, model.running?.id)
  return (
    <PortsContext.Provider value={ports}>
      <main className={held === null ? 'dawn' : 'dawn carrying'}>
        <Sky rise={model.rise} set={model.set} now={now}>
          {places.length > 0 && (
            <div className="places">
              {places.map(([id, label]) => <div key={id} data-drop={`sky:${id}`} className={over?.drop === `sky:${id}` ? 'on' : ''}>{label}</div>)}
            </div>
          )}
        </Sky>
        <div className="board">
          <Ruler data={data} slot={slot} card={card} model={model} now={now} hands={hands} run={run} onStretch={setPulled} />
          <Beside data={data} slot={slot} opened={card.opened} model={model} now={now} hands={hands} run={run} status={{ error, said }} />
        </div>
      </main>
      {held !== null && <div className="ghost" style={{ left: point.x, top: point.y }} aria-hidden="true">{held.label}</div>}
    </PortsContext.Provider>
  )
}

const Morning = defineComponent({
  name: 'Morning',
  description: 'The day as a ruler: one loud thing now, the rest quiet, all of it draggable',
  props: z.object({ data: z.unknown().nullable() }),
  component: function Morning({ props }) {
    const { data } = dayData.safeParse(props.data)
    if (data === undefined || !isSlotData(props.data)) return <div role="status">Gathering your day…</div>
    return <Day data={data} slot={props.data} />
  },
})

export const library = createLibrary({ root: 'Morning', components: [Morning] })
