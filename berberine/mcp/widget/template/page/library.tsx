/**
 * The components of the widget page (`agent_library.guide.one_way`): the component set of the shell, with the
 * components of this widget added. A component has a name, a description for the program, its props as a zod
 * schema, and a React component. `slots` puts it in the children of a parent, such as "Card.children".
 */
import { useState } from 'react'
import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Stat } from '@berberine/shell/ui/stat.tsx'
import { useCall } from '@berberine/widget-kit'

/** The count of the widget, and the buttons that add 1 and reset it. Use it in the program as Counter(s.count). */
const Counter = defineComponent({
  name: 'Counter',
  description: 'The count, a button that adds 1, and a button that resets it.',
  props: z.object({ count: z.number().nullable() }),
  component: function Counter({ props }) {
    const call = useCall()
    const [refusal, setRefusal] = useState('')
    const run = async (action: string, args: Record<string, unknown>) => {
      const answer = await call(action, args)
      setRefusal(answer.ok ? '' : answer.message)
    }
    return (
      <div className="flex flex-col items-start gap-2">
        <Stat label="Count" value={props.count?.toLocaleString() ?? '–'} note={refusal} />
        <div className="flex gap-2">
          <Button size="sm" onClick={() => { void run('add', { by: 1 }) }}>Add 1</Button>
          <Button size="sm" variant="outline" onClick={() => { void run('reset', {}) }}>Reset</Button>
        </div>
      </div>
    )
  },
})

/** The library of the child: the shell set, and Counter in the body of Card and in List. */
export const library = widgetLibrary.extend({
  components: { add: [{ component: Counter, slots: ['Card.children', 'List.children'] }] },
})
