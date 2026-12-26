import { lazy, Suspense } from 'react'
import { useCall, type CallResult } from '@berberine/widget-kit'
import { z } from 'zod'
import type { MemoryChange } from './agent-memories.tsx'
import { MemoriesSchema, type Memories, type Widget } from './schema.ts'
import { Loading, useAnswerUntilRefresh } from './settings.tsx'

const AgentMemories = lazy(() => import('./agent-memories.tsx').then((module) => ({ default: module.AgentMemories })))

const ChangedSchema = z.object({ memories: MemoriesSchema })

const ACTION = { add: 'addMemory', edit: 'editMemory', remove: 'removeMemory' } as const satisfies Record<MemoryChange['op'], string>

function lockedText({ status }: Widget): string | undefined {
  switch (status.kind) {
    case 'live': return undefined
    case 'turned-off': return 'This widget is off. Turn it on to change this.'
    case 'safe-mode': return 'Safe mode keeps this widget off, so you cannot change this now.'
    case 'failed': return 'This widget does not work now, so you cannot change this.'
  }
}

const REFUSED: Partial<Record<string, string>> = {
  'memories-full': 'Not saved, because each place is in use. Change or delete one, then save again.',
  'unknown-memory': 'This one was deleted a moment ago. Save again to add it.',
  'widget-off': 'This widget is off. Turn it on, then try again.',
  'safe-mode': 'Safe mode keeps this widget off, so nothing was changed.',
  'widget-failed': 'This widget stopped working, so nothing was changed.',
  'data-held': 'This widget stopped working, so nothing was changed.',
  'unknown-widget': 'This widget is gone, so nothing was changed.',
}

function problemOf(answer: CallResult & { ok: false }, op: MemoryChange['op']): string {
  const known = answer.code === undefined ? undefined : REFUSED[answer.code]
  return known ?? `${op === 'remove' ? 'It was not deleted.' : 'It was not saved.'} Try again.`
}

export function WidgetMemories({ widget, memories, onChanged }: { widget: Widget, memories: Memories | undefined, onChanged: () => void }) {
  const call = useCall()
  const [kept, keep] = useAnswerUntilRefresh<Memories>(memories)
  const shown = kept ?? memories

  async function change({ op, ...fields }: MemoryChange): Promise<string | undefined> {
    const answer = await call(ACTION[op], { slug: widget.slug, ...fields })
    onChanged()
    if (!answer.ok) return op === 'remove' && answer.code === 'unknown-memory' ? undefined : problemOf(answer, op)
    const changed = ChangedSchema.safeParse(answer.result)
    if (changed.success) keep(changed.data.memories)
    return undefined
  }

  if (shown === undefined) return <Loading />
  return <Suspense fallback={<Loading />}><AgentMemories {...shown} locked={lockedText(widget)} onChange={change} /></Suspense>
}
