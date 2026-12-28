import { useEffect, useEffectEvent } from 'react'
import { ArrowRight } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { Checkbox } from '../ui/checkbox.tsx'
import { defaultGlyph, LookIcon } from '../main-widget/look-icon.tsx'
import { CopyButton } from '../main-widget/settings.tsx'
import { WidgetPreview } from './previews.tsx'
import { StepBody } from './step-body.tsx'
import { isStarter, shortAbout, type TeachWidget } from './teach-widgets.ts'

export type WidgetList = { state: 'loading' } | { state: 'failed' } | { state: 'ready', widgets: readonly TeachWidget[] }

function TeachChoice({ widget, picked, onToggle }: { widget: TeachWidget, picked: boolean, onToggle: () => void }) {
  const { slug, name, about, look } = widget
  const starter = isStarter(slug)
  const line = shortAbout(widget)
  return (
    <li>
      <label className="brnes-widget" data-picked={picked} data-brne="setup-widget" data-widget={slug}>
        {starter ? <WidgetPreview id={slug} /> : null}
        <span className="brnes-widget-name">
          <Checkbox checked={picked} onCheckedChange={onToggle} aria-label={name} />
          {starter || look === undefined ? null : <LookIcon look={look} size={20} fallback={defaultGlyph(name, slug)} />}
          <span className="truncate" title={name}>{name}</span>
        </span>
        {line === undefined ? null : <span className="brnes-widget-about" title={about}>{line}</span>}
      </label>
    </li>
  )
}

function TeachList({ list, unpicked, onToggle }: { list: WidgetList, unpicked: ReadonlySet<string>, onToggle: (slug: string) => void }) {
  if (list.state === 'loading') return <div className="brnes-widgets" aria-busy="true" data-brne="setup-widgets-loading">{[0, 1, 2, 3].map((at) => <div key={at} className="brne-skeleton" />)}</div>
  if (list.state === 'failed') {
    return (
      <div className="brnes-note" role="alert" data-brne="setup-widgets-failed">
        <p><strong>berberine cannot read your widgets now.</strong> It tries again by itself. You can also go on, and open this guide again later.</p>
      </div>
    )
  }
  if (list.widgets.length === 0) {
    return <p className="brnes-note" data-brne="setup-widgets-none"><strong>You have no widget yet.</strong> A new widget shows here by itself. You can also go on now.</p>
  }
  return (
    <ul className="brnes-widgets" aria-label="Your widgets">
      {list.widgets.map((widget) => <TeachChoice key={widget.slug} widget={widget} picked={!unpicked.has(widget.slug)} onToggle={() => { onToggle(widget.slug) }} />)}
    </ul>
  )
}

function pickedText(list: WidgetList, picked: number): string {
  if (list.state === 'loading') return 'Reading your widgets…'
  if (list.state === 'failed' || list.widgets.length === 0) return ''
  return picked === 0 ? 'None picked' : `${String(picked)} of ${String(list.widgets.length)} picked`
}

export function TeachStep({ name, list, picks, unpicked, onToggle, onNext }: {
  name: string, list: WidgetList, picks: readonly TeachWidget[], unpicked: ReadonlySet<string>, onToggle: (slug: string) => void, onNext: () => void
}) {
  return (
    <StepBody title="Teach my agent to use these widgets" lead={`${name} learns when to use each one. Untick what it does not need.`} dw="widgets" actions={(
      <div className="brnes-actions">
        <span className="brnes-lead" role="status" data-brne="setup-picked">{pickedText(list, picks.length)}</span>
        <Button onClick={onNext} disabled={list.state === 'loading'} data-brne="setup-widgets-next">{list.state === 'failed' ? 'Continue without widgets' : 'Continue'}<ArrowRight /></Button>
      </div>
    )}>
      <TeachList list={list} unpicked={unpicked} onToggle={onToggle} />
    </StepBody>
  )
}

export interface MessageCopy { ok: boolean, text: string }

const plain = (text: string): string => text.replace(/\s+/gu, ' ').trim()

function useCopyByHand(text: string, onCopied: () => void): void {
  const check = useEffectEvent(() => { if (plain(String(window.getSelection() ?? '')).includes(plain(text))) onCopied() })
  useEffect(() => {
    const listen = (): void => { check() }
    document.addEventListener('copy', listen)
    return () => { document.removeEventListener('copy', listen) }
  }, [])
}

function copyNote(copy: MessageCopy | undefined, text: string, name: string): string {
  if (copy === undefined) return 'Copy the message first.'
  if (!copy.ok) return 'Copy did not work. Select the message and press ⌘C.'
  return copy.text === text ? `Copied. Paste it into a new chat in ${name}.` : 'The message changed. Copy it again.'
}

export function AskStep({ name, text, copy, onCopy, unlisted, unheard, hint, tip, closed, onNext }: {
  name: string, text: string, copy: MessageCopy | undefined, onCopy: (copy: MessageCopy) => void, unlisted: boolean, unheard: boolean, hint: string, tip: string | undefined, closed: boolean, onNext: () => void
}) {
  const pressed = copy?.text === text
  useCopyByHand(text, () => { onCopy({ ok: true, text }) })
  return (
    <StepBody title={`Paste this into a new chat in ${name}`} lead={`${closed ? `Open ${name} first. ` : ''}Copy the message, start a new chat in ${name}, and send it.`} dw="ask"
      head={(
        <>
          {unheard ? <p className="brnes-warning" role="status" data-brne="setup-unheard"><strong>berberine still has not heard from {name}, so this might not work.</strong> {hint}</p> : null}
          {unlisted ? <p className="brnes-warning" role="status" data-brne="setup-unlisted"><strong>This message names no widgets, because berberine cannot read them now.</strong> They come into the message when it can.</p> : null}
        </>
      )}
      actions={(
        <div className="brnes-actions">
          <span className="brnes-lead" role="status" id="setup-copy-note" data-brne="setup-copy-note">{copyNote(copy, text, name)}</span>
          <span className="brnes-actions">
            <CopyButton text={text} label="the message" dw="setup-request-copy" variant={pressed ? 'outline' : 'default'} size="default" onCopy={() => { onCopy({ ok: true, text }) }} onFail={() => { onCopy({ ok: false, text }) }} />
            <Button variant={pressed ? 'default' : 'outline'} onClick={onNext} disabled={copy === undefined} aria-describedby="setup-copy-note" data-brne="setup-asked">Done<ArrowRight /></Button>
          </span>
        </div>
      )}>
      <div className="brnes-request" data-brne="setup-request-text">{text}</div>
      {tip === undefined ? null : <p className="brnes-tip" data-brne="setup-tip">{tip}</p>}
    </StepBody>
  )
}
