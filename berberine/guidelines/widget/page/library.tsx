import { useState } from 'react'
import { defineComponent } from '@openuidev/react-lang'
import { widgetLibrary } from '@berberine/shell/library'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { Skeleton } from '@berberine/shell/ui/skeleton.tsx'
import { Text } from '@berberine/shell/ui/text.tsx'
import { useCall } from '@berberine/widget-kit'
import { Look } from './look.tsx'
import { guidelinesProps, type Show } from './model.ts'
import { Rule } from './rule.tsx'
import { Rules } from './rules.tsx'

const VIEWS = [{ value: 'look' as const, label: 'New look' }, { value: 'rules' as const, label: 'Rules' }]

const Guidelines = defineComponent({
  name: 'Guidelines',
  description: 'The parts of today beside the new look, and the searchable design rules with their pictures.',
  props: guidelinesProps,
  component: function Guidelines({ props }) {
    const call = useCall()
    const [refusal, setRefusal] = useState('')
    const { shown, rule } = props
    const show: Show = (change) => { void call('show', change).then((answer) => { setRefusal(answer.ok ? '' : answer.message) }) }
    return (
      <div className="app">
        <header className="top" data-kit="next">
          <SegmentedControl className="top-views" label="View" hideLabel options={VIEWS} value={shown?.view ?? 'look'} onValueChange={(view) => { show({ view, open: '' }) }} />
          {refusal === '' ? null : <Text size="xs" className="text-destructive-text">{refusal}</Text>}
        </header>
        <main className="middle" data-view={shown?.view ?? 'look'}>
          {shown === null ? <div data-kit="next"><Skeleton label="The rules load" /></div> : (
            <>
              {rule === null ? null : <div data-kit="next"><Rule key={rule.id} rule={rule} show={show} back={shown.view === 'look' ? 'New look' : 'All rules'} /></div>}
              <div hidden={rule !== null}>
                {shown.view === 'look' ? <Look shown={shown} show={show} /> : <div data-kit="next"><Rules data={props} shown={shown} show={show} /></div>}
              </div>
            </>
          )}
        </main>
      </div>
    )
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Guidelines, slots: ['Card.children', 'List.children'] }] },
})
