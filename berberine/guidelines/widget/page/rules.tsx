import { useEffect, useRef, useState } from 'react'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ChipGroup } from '@berberine/shell/ui/chip-group.tsx'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { Search, X } from '@berberine/shell/ui/icons.tsx'
import { Input } from '@berberine/shell/ui/input.tsx'
import { Text } from '@berberine/shell/ui/text.tsx'
import { guideName, stateName, topicName, type Card, type GuidelinesData, type Show, type Shown } from './model.ts'
import { Picture } from './picture.tsx'

const TYPING_PAUSE_MS = 220
const MORE = 24

interface Draft { text: string, seen: string, sent: string[] }

function follow(draft: Draft, stored: string): Draft {
  const at = draft.sent.indexOf(stored)
  return at === -1 ? { text: stored, seen: stored, sent: [] } : { ...draft, seen: stored, sent: draft.sent.slice(at + 1) }
}

function useTyped(stored: string, show: Show): { text: string, type: (text: string) => void, clear: () => void, settle: Show } {
  const [draft, setDraft] = useState<Draft>({ text: stored, seen: stored, sent: [] })
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined)
  if (draft.seen !== stored) setDraft(follow(draft, stored))
  useEffect(() => () => { clearTimeout(pause.current) }, [])
  const send = (text: string, change: Partial<Shown>) => {
    clearTimeout(pause.current)
    setDraft((old) => ({ ...old, text, sent: text === stored ? old.sent : [...old.sent, text] }))
    show({ ...change, query: text })
  }
  const type = (text: string) => {
    clearTimeout(pause.current)
    setDraft((old) => ({ ...old, text }))
    pause.current = setTimeout(() => { send(text, {}) }, TYPING_PAUSE_MS)
  }
  const settle: Show = (change) => {
    clearTimeout(pause.current)
    if (draft.text === stored) show(change)
    else send(draft.text, change)
  }
  return { text: draft.text, type, clear: () => { send('', { topic: '', from: '', level: '' }) }, settle }
}

function RuleTile({ card, show }: { card: Card, show: Show }) {
  const state = stateName(card.state)
  return (
    <li className="tile">
      <button type="button" className="tile-press" onClick={() => { show({ open: card.id }) }}>
        {card.picture === null ? null : <Picture figure={card.picture} size="small" />}
        <span className="tile-words" data-alone={card.picture === null}>
          <span className="tile-rule">{card.rule}</span>
          <span className="tile-note">{guideName(card.from)} · {topicName(card.category)}</span>
          {state === undefined ? null : <span className="tile-state" data-tone={state.tone}>{state.label}</span>}
        </span>
      </button>
    </li>
  )
}

const FROM = [{ value: 'both', label: 'In both guides' }, { value: 'apple', label: 'Only Apple' }, { value: 'material', label: 'Only Material' }]
const LEVELS = [{ value: 'first', label: 'Do first' }, { value: 'next', label: 'Next' }, { value: 'later', label: 'Later' }]

const one = (values: readonly string[]): string => values.at(-1) ?? ''

export function Rules({ data, shown, show }: { data: GuidelinesData, shown: Shown, show: Show }) {
  const { text, type, clear, settle } = useTyped(shown.query, show)
  const isAsking = shown.query.trim() !== ''
  const rules = data.rules ?? []
  const total = data.total ?? 0
  const narrowed = shown.query !== '' || shown.topic !== '' || shown.from !== '' || shown.level !== ''
  const counted = rules.length === 0 ? 'No rule fits' : isAsking ? `The closest ${String(rules.length)} rules` : `${String(total)} rules, the most useful first`
  return (
    <div className="rules">
      <div className="rules-search">
        <label className="search">
          <Search aria-hidden="true" />
          <Input type="search" aria-label="Search the rules" placeholder={data.byMeaning === false ? 'Search for words in the rules' : 'Ask in your own words: the corners look off'} value={text} onChange={(event) => { type(event.target.value) }} />
        </label>
        <div className="rules-chips">
          <ChipGroup label="How soon" hideLabel multiple={false} options={LEVELS} value={shown.level === '' ? [] : [shown.level]} onValueChange={(values) => { settle({ level: one(values) }) }} />
          <ChipGroup label="Which guide" hideLabel multiple={false} options={FROM} value={shown.from === '' ? [] : [shown.from]} onValueChange={(values) => { settle({ from: one(values) }) }} />
        </div>
      </div>
      <nav aria-label="Topics" className="topics">
        <button type="button" aria-pressed={shown.topic === ''} onClick={() => { settle({ topic: '' }) }}>Every topic</button>
        {(data.topics ?? []).toSorted((left, right) => (right.count ?? 0) - (left.count ?? 0)).map(({ name, count }) => (
          <button key={name} type="button" aria-pressed={shown.topic === name} onClick={() => { settle({ topic: name }) }}>{topicName(name)}{count === null ? null : <span>{count}</span>}</button>
        ))}
      </nav>
      <div className="rules-found">
        <span role="status" className="sr-only">{counted}</span>
        <div className="rules-count" hidden={rules.length === 0}>
          <Text size="xs" muted>{counted}</Text>
          {narrowed ? <Button size="xs" variant="ghost" onClick={clear}><X />Show all</Button> : null}
        </div>
        {rules.length === 0
          ? <Empty className="h-60" title="No rule fits" hint="Try other words, or show all." action={<Button size="sm" variant="outline" onClick={clear}>Show all</Button>} />
          : <ul aria-label="Rules" className="tiles">{rules.map((card) => <RuleTile key={card.id} card={card} show={settle} />)}</ul>}
        {rules.length < total ? <Button className="more" variant="outline" onClick={() => { show({ count: rules.length + MORE }) }}>Show more</Button> : null}
      </div>
    </div>
  )
}
