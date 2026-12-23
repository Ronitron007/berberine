import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import type { AnswerItem, CallContents, CallRow, CallText } from './activity-schema.ts'
import { callName, clockTime, dayName, durationText, readableText, resultText, sizeText } from './activity-text.ts'
import { CopyButton, Loading, SectionProblem } from './settings.tsx'
import { useCallContents } from './use-activity.ts'

function toneOf({ state, failed }: CallRow): string {
  if (failed) return 'failed'
  if (state.kind === 'running') return 'safe-mode'
  return state.kind === 'ended' && state.result === 'ok' ? 'live' : 'turned-off'
}

function keptBytes(text: string): number {
  return new TextEncoder().encode(text).length
}

function TextBlock({ item }: { item: CallText }) {
  const isCut = item.cut === true
  const shown = useMemo(() => readableText(item.text, isCut), [item.text, isCut])
  return (
    <>
      {isCut ? <p className="brnem-call-cut" data-brne="call-cut">Cut. The whole text has {sizeText(item.bytes)}, and the first {sizeText(keptBytes(item.text))} are here.</p> : null}
      <pre className="brnem-call-text" data-brne="call-text">{shown}</pre>
    </>
  )
}

function AnswerBlock({ item }: { item: AnswerItem }) {
  if (item.type === 'text') return <TextBlock item={item} />
  const size = sizeText(item.bytes)
  if (item.type === 'other') return <p className="brnem-call-aside" data-brne="call-other">{item.name}, {size}. Only its size is recorded.</p>
  const area = item.width === undefined || item.height === undefined ? '' : `${String(item.width)} × ${String(item.height)}, `
  return <p className="brnem-call-aside" data-brne="call-image">Image, {area}{size}. The picture itself is not recorded.</p>
}

function Part({ title, dw, items, children }: { title: string, dw: string, items: readonly AnswerItem[], children?: ReactNode }) {
  const texts = items.flatMap((item) => item.type === 'text' ? [item.text] : []).filter((text) => text !== '')
  const bytes = items.reduce((sum, item) => sum + item.bytes, 0)
  return (
    <section className="brnem-call-side" aria-label={title} data-brne={dw}>
      <div className="brnem-call-side-head">
        <h4>{title}</h4>
        {bytes === 0 ? null : <span className="brnem-call-size">{sizeText(bytes)}</span>}
        {texts.length === 0 ? null : <CopyButton text={texts.join('\n\n')} label={title.toLowerCase()} dw={`${dw}-copy`} />}
      </div>
      <div className="brnem-call-box" tabIndex={0} role="region" aria-label={`${title}, contents`}>
        {children ?? items.map((item, index) => <AnswerBlock key={index} item={item} />)}
      </div>
    </section>
  )
}

function missingAnswer({ state }: CallRow): string {
  if (state.kind === 'running') return 'The call still runs. Its answer shows here when it ends.'
  if (state.kind === 'cut-off') return 'No answer. berberine stopped before the call ended.'
  if (state.kind === 'end-lost') return 'Not recorded. The call ended, but berberine could not write its answer.'
  return 'Not recorded, because recording was off when the call ended.'
}

function Contents({ contents }: { contents: CallContents }) {
  const { call, sent, received } = contents
  const hasInput = sent.text !== ''
  return (
    <div className="brnem-call-sides">
      <Part title="Agent sent" dw="call-sent" items={hasInput ? [{ type: 'text', ...sent }] : []}>
        {hasInput ? undefined : <p className="brnem-call-aside">No arguments.</p>}
      </Part>
      <Part title="berberine answered" dw="call-received" items={received ?? []}>
        {received === undefined ? <p className="brnem-call-aside" data-brne="call-no-answer">{missingAnswer(call)}</p>
          : received.length === 0 ? <p className="brnem-call-aside">An empty answer.</p> : undefined}
      </Part>
    </div>
  )
}

function factsOf(call: CallRow, version: string | undefined, now: number): string {
  const taken = call.state.kind === 'ended' ? durationText(call.state.durationMs) : undefined
  return [`${dayName(call.time, now)} ${clockTime(call.time)}`, taken, version === undefined ? undefined : `berberine ${version}`].filter((fact) => fact !== undefined).join(' · ')
}

export function CallDetail({ row, shown, now, onBack }: { row: CallRow, shown: boolean, now: number, onBack: () => void }) {
  const { value, error } = useCallContents(row.id, shown)
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => { back.current?.focus() }, [])
  const call = value?.call ?? row
  return (
    <div className="brnem-detail brnem-call-detail" data-brne="call-detail" data-id={row.id}>
      <button ref={back} type="button" className="brnem-back" onClick={onBack} data-brne="call-back">‹ Activity</button>
      <div className="brnem-call-title">
        <h3>{callName(call)}</h3>
        <span className="brnem-status" data-kind={toneOf(call)} title={resultText(call)} data-brne="call-status">
          <span className="brnem-status-dot" aria-hidden="true" />
          <span className="brnem-call-code">{resultText(call)}</span>
        </span>
        <p className="brnem-call-who">{call.agent}</p>
        <p className="brnem-call-facts">{factsOf(call, value?.version, now)}</p>
      </div>
      {error === undefined ? null : <SectionProblem text={error} />}
      {value !== undefined ? <Contents contents={value} /> : error === undefined ? <Loading /> : null}
    </div>
  )
}
