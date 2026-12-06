/**
 * The component set `deepwidgets-tracker@1` (`tracker.page`): one component, `Tracker`, with the tree, the chats rail,
 * and the card.
 * @module @deepwidgets/shell/tracker/library
 */
import { z } from 'zod'
import { action, createLibrary, defineComponent, useTriggerAction } from '@openuidev/react-lang'
import { TrackerPage } from './view.tsx'

/** The id of this component set. The shared shell mounts it only for the slug `tracker`. */
export const TRACKER_CATALOG = 'deepwidgets-tracker@1'

type TriggerPlan = Parameters<ReturnType<typeof useTriggerAction>>[2]

function TrackerPart({ view, refresh }: { view: unknown, refresh: TriggerPlan | undefined }) {
  const trigger = useTriggerAction()
  const rerun = (): void => { if (refresh !== undefined) void trigger('', undefined, refresh) }
  return <TrackerPage view={view} rerun={rerun} />
}

const Tracker = defineComponent({
  name: 'Tracker',
  description: 'The tracker: the tree of the work on the left, the chats rail on the right, and the card under the tree. view is null while the query loads. refresh runs the query again.',
  props: z.object({ view: z.unknown(), refresh: action().optional() }),
  component: ({ props }) => <TrackerPart view={props.view} refresh={props.refresh as TriggerPlan | undefined} />,
})

/** The library of `deepwidgets-tracker@1`. The root is `Tracker`. */
export const trackerLibrary = createLibrary({ root: 'Tracker', components: [Tracker] })
