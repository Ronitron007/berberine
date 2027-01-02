import { Button } from '@berberine/shell/ui/button.tsx'
import type { DayData, Line, Run } from './data.ts'
import { Lines } from './lines.tsx'

export function Recap({ items, today, lines, run }: { items: NonNullable<DayData['recap']>['items'], today: string, lines: Line[], run: Run }) {
  return (
    <div className="row">
      <time />
      <div className="look recap">
        <h2>What I think you did today</h2>
        {items.map(({ text, proof, wrong = false }) => (
          <div key={text} className={wrong ? 'claim wrong' : 'claim'}>
            <p>{text}<small>{proof}</small></p>
            <Button size="sm" variant="ghost" aria-label={`${wrong ? 'Put back' : 'Not right'}: ${text}`} onClick={() => { void run('strike', { text }) }}>{wrong ? 'Put back' : 'Not right'}</Button>
          </div>
        ))}
        <p className="quiet">{items.length > 0 ? 'Tonight’s review leaves out what you mark as not right.' : 'I saw nothing for sure. Write below what you did, and tonight’s review has it.'}</p>
        <Lines about={`day:${today}`} label="Write what is missing" lines={lines} open />
      </div>
    </div>
  )
}
