import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { isSlotData, PortsContext, SlotFrame, useSlotPorts, type SlotData } from '@berberine/shell/slot'
import { Page } from '@berberine/shell/ui/page.tsx'
import type { Stroke } from './ink.tsx'
import { idlePorts, SceneFrame, type SceneView } from './scene-frame.tsx'

type Data = SlotData & { slots: { scene: SceneView }, inks?: Record<string, Stroke[]>, dropped?: { name: string, rev: number } }
const isData = (value: unknown): value is Data => isSlotData(value) && value.slots.scene !== undefined

function View({ data }: { data: Data }) {
  const ports = useSlotPorts(data)
  const idle = idlePorts(data.slots.scene, data.ports.map((port) => port.id))
  const { main, scene } = data.slots
  const drawing = scene.drawings.find((one) => one.name === scene.open)
  const useful = (text: string): boolean => {
    const moved = data.ports.filter((port) => new RegExp(`"${port.id}"|\\b${port.id}\\s*:`).test(text))
    return moved.length === 0 || drawing?.phase === 'partial' || moved.some((port) => !idle.includes(port.id))
  }
  const controls = drawing !== undefined && main?.drawings.some((one) => useful(one.text)) === true
  const open = main?.drawings.find((one) => one.name === main.open)
  const strip = <SlotFrame data={data} id="main" idle={idle} hint="Ask your agent for controls. They come here." />
  const shown = controls && drawing.bare !== true
  return (
    <PortsContext.Provider value={ports}>
      <Page flush bottom={shown && (
        <>
          {strip}
          {open !== undefined && !useful(open.text) && <p className="text-xs text-muted-foreground" role="status">“{open.name}” is for another drawing.</p>}
        </>
      )}>
        <div className="flex h-full flex-col"><SceneFrame view={scene} inks={data.inks ?? {}} dropped={data.dropped?.rev === scene.rev ? data.dropped.name : undefined} controls={controls} /></div>
        {!shown && <div hidden>{strip}</div>}
      </Page>
    </PortsContext.Provider>
  )
}

const Scene = defineComponent({
  name: 'Scene',
  description: 'The slot of the 3D scene, and the slot of its controls.',
  props: z.object({ data: z.any() }),
  component: function Scene({ props }) {
    return isData(props.data) ? <View data={props.data} /> : null
  },
})

export const library = widgetLibrary.extend({ components: { add: [{ component: Scene, slots: ['Card.children'] }] } })
