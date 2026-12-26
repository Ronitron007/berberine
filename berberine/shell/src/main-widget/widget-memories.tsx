import { lazy, Suspense, useRef } from 'react'
import { useCall, type CallResult } from '@berberine/widget-kit'
import { z } from 'zod'
import type { MemoryChange } from './agent-memories.tsx'
import { MemoriesSchema, type Memories, type Widget } from './schema.ts'
import { Loading, useAnswerUntilRefresh } from './settings.tsx'

const AgentMemories = lazy(() => import('./agent-memories.tsx').then((module) => ({ default: module.AgentMemories })))

const AnswerSchema = z.object({ memories: MemoriesSchema })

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
  'memories-unreadable': 'berberine cannot read what was saved here, so nothing was changed.',
  'unknown-memory': 'This one was deleted a moment ago. Save again to add it.',
  'widget-off': 'This widget is off. Turn it on, then try again.',
  'safe-mode': 'Safe mode keeps this widget off, so nothing was changed.',
  'widget-failed': 'This widget stopped working, so nothing was changed.',
  'data-held': 'This widget stopped working, so nothing was changed.',
  'unknown-widget': 'This widget is gone, so nothing was changed.',
}

const NOT_DONE = {
  add: 'It was not saved. Try again.',
  edit: 'It was not saved. Try again.',
  remove: 'It was not deleted. Try again.',
} as const satisfies Record<MemoryChange['op'], string>

const NOT_KNOWN = {
  add: 'Something went wrong, so it is not known if this was saved. Look at the list before you save again.',
  edit: 'Something went wrong, so it is not known if this was saved. You can save it again.',
  remove: 'Something went wrong, so it is not known if this was deleted. If you still see it, delete it again.',
} as const satisfies Record<MemoryChange['op'], string>

const notKnown = (op: MemoryChange['op'], answer: CallResult): string =>
  answer.ok ? NOT_KNOWN[op] : `${NOT_KNOWN[op]} Reason: ${answer.message}`

export function WidgetMemories({ widget, memories, onChanged }: { widget: Widget, memories: Memories | undefined, onChanged: () => void }) {
  const call = useCall()
  const [kept, keep] = useAnswerUntilRefresh<Memories>(memories)
  const shown = kept ?? memories
  const unsure = useRef(false)

  function show(answer: CallResult): Memories | undefined {
    const read = answer.ok ? AnswerSchema.safeParse(answer.result) : undefined
    if (read?.success !== true) return undefined
    keep(read.data.memories)
    return read.data.memories
  }

  async function change(wanted: MemoryChange): Promise<string | undefined> {
    const { op, ...fields } = wanted
    if (unsure.current) {
      const read = await call('widget', { slug: widget.slug })
      const now = show(read)
      if (now === undefined) return notKnown(op, read)
      unsure.current = false
      if (wanted.op === 'add' && 'items' in now && now.items.some(({ text }) => text === wanted.text)) return undefined
    }
    const answer = await call(ACTION[op], { slug: widget.slug, ...fields })
    onChanged()
    if (answer.ok) {
      show(answer)
      return undefined
    }
    if (answer.code === undefined) {
      unsure.current = true
      return notKnown(op, answer)
    }
    if (op === 'remove' && answer.code === 'unknown-memory') return undefined
    return REFUSED[answer.code] ?? NOT_DONE[op]
  }

  if (shown === undefined) return <Loading />
  return <Suspense fallback={<Loading />}><AgentMemories {...shown} locked={lockedText(widget)} onChange={change} /></Suspense>
}
