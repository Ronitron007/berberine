import { useState } from 'react'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Check, ChevronLeft, ExternalLink, TriangleAlert, X } from '@berberine/shell/ui/icons.tsx'
import { KeyValue } from '@berberine/shell/ui/key-value.tsx'
import { Text } from '@berberine/shell/ui/text.tsx'
import { useCall } from '@berberine/widget-kit'
import { guideName, pictureName, stateName, topicName, VERDICTS, type Figure, type Full, type Show } from './model.ts'
import { Picture } from './picture.tsx'

const MARKS: Record<string, { tone: string, icon: typeof Check }> = {
  do: { tone: 'text-success', icon: Check }, dont: { tone: 'text-destructive-text', icon: X }, caution: { tone: 'text-warning', icon: TriangleAlert },
}

function Verdict({ figure }: { figure: Figure }) {
  const mark = MARKS[figure.verdict ?? '']
  if (mark === undefined) return <Text size="xs" muted>{guideName(figure.guide)}</Text>
  const Icon = mark.icon
  return <span className={`verdict ${mark.tone}`}><Icon aria-hidden="true" />{VERDICTS[figure.verdict ?? '']}<span className="text-muted-foreground">{guideName(figure.guide)}</span></span>
}

function Pictures({ figures }: { figures: readonly Figure[] }) {
  const [at, setAt] = useState(0)
  const main = figures[at] ?? figures[0]
  if (main === undefined) return null
  const pair = figures.length === 2 && figures.every(({ verdict }) => verdict !== undefined)
  if (pair) return <div className="pair">{figures.map((figure) => <figure key={figure.url}><Picture figure={figure} size="large" told /><figcaption><Verdict figure={figure} /></figcaption></figure>)}</div>
  return (
    <div className="gallery">
      <figure><Picture figure={main} size="large" told /><figcaption><Verdict figure={main} /></figcaption></figure>
      {figures.length < 2 ? null : (
        <div className="strip" role="group" aria-label="Pictures">
          {figures.map((figure, index) => <button key={figure.url} type="button" aria-label={`${String(index + 1)} of ${String(figures.length)}: ${pictureName(figure)}`} aria-pressed={index === at} onClick={() => { setAt(index) }}><Picture figure={figure} size="small" /></button>)}
        </div>
      )}
    </div>
  )
}

const BOUNDS: Record<string, string> = { min: 'at least ', max: 'at most ' }

export function Rule({ rule, show, back }: { rule: Full, show: Show, back: string }) {
  const call = useCall()
  const [refusal, setRefusal] = useState('')
  const state = stateName(rule.state)
  const visit = (url: string) => { void call('visit', { url }).then((answer) => { setRefusal(answer.ok ? '' : answer.message) }) }
  const says = [{ guide: 'Apple', text: rule.appleSays }, { guide: 'Material', text: rule.materialSays }].filter(({ text }) => text !== '')
  return (
    <article className="rule">
      <div className="rule-top"><Button size="sm" variant="ghost" onClick={() => { show({ open: '' }) }}><ChevronLeft />{back}</Button></div>
      <header className="rule-head">
        <Text size="xs" muted>{guideName(rule.from)} · {topicName(rule.category)}</Text>
        <Text heading={2} size="xl">{rule.rule}</Text>
        {rule.why === '' ? null : <Text muted>{rule.why}</Text>}
      </header>
      <div className="rule-body" data-pictures={rule.figures.length > 0}>
        <Pictures key={rule.id} figures={rule.figures} />
        <div className="rule-words">
          {state === undefined && rule.pick === '' ? null : (
            <section className="ours">
              <div className="flex flex-wrap items-center gap-2"><Text heading={3} size="sm">For our parts</Text>{state === undefined ? null : <Badge variant={state.tone}>{state.label}</Badge>}</div>
              <Text>{rule.change === '' ? rule.pick : rule.change}</Text>
              {rule.pickWhy === '' ? null : <Text size="xs" muted>{rule.pickWhy}</Text>}
            </section>
          )}
          {says.length === 0 ? null : (
            <section className="says">
              {rule.contradicts ? <Text size="xs" className="says-clash text-warning">The two guides disagree here</Text> : null}
              {says.map(({ guide, text }) => <div key={guide}><Text heading={3} size="sm">{guide}</Text><Text muted>{text}</Text></div>)}
            </section>
          )}
          {rule.numbers.length === 0 ? null : <KeyValue items={rule.numbers.map(({ guide, what, value, unit, bound }) => ({ label: `${guideName(guide)}: ${what}`, value: `${BOUNDS[bound ?? ''] ?? ''}${String(value)} ${unit ?? ''}` }))} />}
          <div className="flex flex-wrap gap-2">
            {rule.sources.map(({ guide, page, url }) => <Button key={url} size="sm" variant="outline" onClick={() => { visit(url) }}>{guideName(guide)}: {page}<ExternalLink /></Button>)}
          </div>
          {refusal === '' ? null : <Text size="xs" className="text-destructive-text">{refusal}</Text>}
        </div>
      </div>
    </article>
  )
}
