/** The page of the widget (`scene_slot`): the slot `scene` fills it, and the slot `main` with the controls is under it. */
import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { isSlotData, PortsContext, SlotFrame, useSlotPorts, type SlotData } from '@berberine/shell/slot'
import { Page } from '@berberine/shell/ui/page.tsx'
import { SceneFrame, type SceneView } from './scene-frame.tsx'

type Data = SlotData & { slots: { scene: SceneView } }
const isData = (value: unknown): value is Data => isSlotData(value) && value.slots.scene !== undefined

function View({ data }: { data: Data }) {
  const ports = useSlotPorts(data)
  return (
    <PortsContext.Provider value={ports}>
      <Page flush bottom={<SlotFrame data={data} id="main" hint="Ask the agent for controls. They come here." />}>
        <div className="flex h-full flex-col"><SceneFrame view={data.slots.scene} /></div>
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
