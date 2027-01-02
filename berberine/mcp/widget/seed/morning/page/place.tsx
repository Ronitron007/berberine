import { Button } from '@berberine/shell/ui/button.tsx'
import type { Idea, Run } from './data.ts'
import { keepPress } from './linked.tsx'

export function Place({ idea, run }: { idea: Idea, run: Run }) {
  const { open, from } = idea
  if (!open && !from) return null
  const go = (url: string) => () => { void run('go', { url, id: idea.id }) }
  return (
    <div className="place" {...keepPress}>
      {open && <Button size="sm" variant="outline" title={open.url} onClick={go(open.url)}>Open {open.name}</Button>}
      {from && <small>From {from.url === undefined ? from.name : <button type="button" onClick={go(from.url)}>{from.name}</button>}</small>}
    </div>
  )
}
