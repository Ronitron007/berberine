import { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CallProvider, ChangeProvider, changeCounter, followKeyboard, openChannel, useCall, useChangeCount, type WidgetChannel } from '@berberine/widget-kit'
import { z } from 'zod'
import { LookButton } from '../main-widget/look-popover.tsx'
import { WidgetSchema, type Widget } from '../main-widget/schema.ts'
import { DetailView, useDetail, useRowControl } from '../main-widget/widget-row.tsx'
import '../scroll-thumb.ts'
import '../styles.css'
import '../main-widget/main.css'
import './back.css'
import { closesOnEscape, followTurns } from './turn.ts'

const RowsSchema = z.array(z.looseObject({ slug: z.string() }))

type Read = { widget: Widget } | { problem: string }

function readWidget(rows: unknown, slug: string): Read {
  const list = RowsSchema.safeParse(rows)
  const row = list.success ? list.data.find((item) => item.slug === slug) : undefined
  if (row === undefined) return { problem: 'berberine does not list this widget now.' }
  const widget = WidgetSchema.safeParse(row)
  return widget.success ? { widget: widget.data } : { problem: z.prettifyError(widget.error) }
}

function useWidget(slug: string): { read: Read | undefined, again: () => void } {
  const call = useCall()
  const changes = useChangeCount()
  const [own, setOwn] = useState(0)
  const [read, setRead] = useState<Read | undefined>(undefined)
  const newest = useRef(0)
  useEffect(() => {
    const turn = ++newest.current
    void call('widgets').then((answer) => {
      if (turn !== newest.current) return
      const next = answer.ok ? readWidget(answer.result, slug) : { problem: answer.message }
      setRead((previous) => 'problem' in next && previous !== undefined && 'widget' in previous ? previous : next)
    })
  }, [call, slug, changes, own])
  return { read, again: () => { setOwn((value) => value + 1) } }
}

const ready = (): void => { window.berberineBack?.ready() }

function Settings({ widget, again }: { widget: Widget, again: () => void }) {
  const detail = useDetail(widget.slug)
  const control = useRowControl(widget.slug, () => { detail.invalidate(); again() })
  const answered = detail.read.good !== undefined || detail.read.error !== undefined
  useEffect(() => { if (answered) ready() }, [answered])
  return <DetailView widget={widget} detail={detail} control={control} onRenamed={again} icon={<LookButton widget={widget} open={false} onChanged={again} />} />
}

export function Back({ slug }: { slug: string }) {
  const { read, again } = useWidget(slug)
  const card = useRef<HTMLDivElement>(null)
  const front = useRef<HTMLImageElement>(null)
  const unreadable = read !== undefined && 'problem' in read
  useEffect(() => {
    const bridge = window.berberineBack
    if (bridge === undefined || card.current === null || front.current === null) return undefined
    const stop = followTurns(bridge, { card: card.current, front: front.current })
    const onKeyDown = (event: KeyboardEvent): void => { if (closesOnEscape(event)) bridge.done() }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      stop()
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])
  useEffect(() => { if (unreadable) ready() }, [unreadable])
  return (
    <div className="brnb-stage">
      <div ref={card} className="brnb-card">
        <img ref={front} className="brnb-front" alt="" />
        <main className="brnb-back" aria-label="Widget settings" data-brne="widget-back">
          {read === undefined ? null : 'widget' in read ? <Settings widget={read.widget} again={again} />
            : <div className="brne-state brne-state--error" role="alert"><strong>Could not read the settings</strong><span>{read.problem}</span></div>}
        </main>
      </div>
    </div>
  )
}

function Page({ channel, slug }: { channel: WidgetChannel, slug: string }) {
  const changes = useMemo(changeCounter, [])
  useEffect(() => {
    let greeted = false
    return channel.subscribe({
      hello: () => {
        if (greeted) changes.bump()
        greeted = true
      },
      data: () => { changes.bump() },
      program: () => {},
      removed: () => {},
      state: (_state, event) => { if (event === 'retry' || event === 'closed') greeted = true },
    })
  }, [channel, changes])
  return <CallProvider tools={channel.tools}><ChangeProvider value={changes}><Back slug={slug} /></ChangeProvider></CallProvider>
}

const root = document.getElementById('root')
const slug = new URLSearchParams(location.search).get('widget')
if (root !== null && slug !== null) {
  document.documentElement.dataset.side = 'front'
  followKeyboard()
  createRoot(root).render(<Page channel={openChannel('main')} slug={slug} />)
}
