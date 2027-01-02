import { useEffect, useState } from 'react'
import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { Alert, AlertDescription, AlertTitle } from '@berberine/shell/ui/alert.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { CopyButton } from '@berberine/shell/ui/copy-button.tsx'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { Skeleton } from '@berberine/shell/ui/skeleton.tsx'
import { Stat } from '@berberine/shell/ui/stat.tsx'
import { StatusDot } from '@berberine/shell/ui/status-dot.tsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@berberine/shell/ui/table.tsx'
import { TimeText } from '@berberine/shell/ui/time-text.tsx'
import { useCall } from '@berberine/widget-kit'
import { type EveryoneReport, type Kind, type Numbers as NumbersByName, type Person, type SourceState, everyoneSource, isLate, macSource, sampleOf, valueOf } from './data.ts'

const SAVE_KEY = 'security add-generic-password -U -a berberine -s berberine-stats -w'
const NEEDS_KEY = new Set(['no-key', 'bad-key'])
const WHY: Record<string, string> = {
  'no-key': 'There is no key for the stats server on this Mac.',
  'bad-key': 'Cloudflare does not accept the key any more.',
  keychain: 'The keychain of this Mac did not give the key. Unlock the keychain, then press Refresh.',
  offline: 'Cloudflare did not answer. It tries again by itself.',
  server: 'The stats server has a problem. It tries again by itself.',
  failed: 'The report broke. Ask your agent to look at it.',
}
const ROWS: { part: string, rows: { label: string, everyone?: string, mac?: string, kind: Kind }[] }[] = [
  { part: 'Fast', rows: [
    { label: 'From the ask to a widget that exists', mac: 'fast.existing', kind: 'time' },
    { label: 'From the ask to a new widget', mac: 'fast.new', kind: 'time' },
    { label: 'From the first step of the agent to a new widget', everyone: 'fast.first_call', kind: 'time' },
  ] },
  { part: 'Right', rows: [
    { label: 'Asks that changed a new widget, first day', mac: 'right.asks', kind: 'number' },
    { label: 'Installs of a new widget, first hour', everyone: 'right.hour', mac: 'right.hour', kind: 'number' },
    { label: 'Opened by an agent, closed in a minute', everyone: 'right.closed_soon', mac: 'right.closed_soon', kind: 'share' },
  ] },
  { part: 'Kept', rows: [
    { label: 'New widgets', everyone: 'sticks.made', mac: 'sticks.made', kind: 'total' },
    { label: 'Used again in their second week', everyone: 'sticks.again', mac: 'sticks.again', kind: 'share' },
    { label: 'Changed in two weeks or more', everyone: 'sticks.weeks', mac: 'sticks.weeks', kind: 'share' },
  ] },
]

const dayName = (from: number): string => new Date(from).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
const plural = (count: number, one: string, many = `${one}s`): string => `${String(count)} ${count === 1 ? one : many}`

function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => { setNow(Date.now()) }, everyMs)
    return () => { clearInterval(timer) }
  }, [everyMs])
  return Math.max(now, Date.now())
}

function Freshness({ name, source, now }: { name: string, source: SourceState, now: number }) {
  const stopped = source.problem !== '' || isLate(source, now)
  const word = source.running ? 'Updating' : source.problem === 'no-key' ? 'Needs a key' : stopped ? 'Stopped' : source.at === '' ? 'Waiting' : 'Live'
  return (
    <span className="fresh">
      <StatusDot label={word} showLabel tone={source.running ? 'info' : stopped ? 'warning' : source.at === '' ? 'default' : 'success'} />
      <span>{name}{source.at === '' ? '' : ', updated '}{source.at === '' ? null : <TimeText value={source.at} />}</span>
    </span>
  )
}

function Stopped({ name, source, now }: { name: string, source: SourceState, now: number }) {
  if (source.problem === '' && !isLate(source, now)) return null
  const why = source.problem === '' ? 'The widget missed its last reads. Press Refresh.' : WHY[source.problem] ?? WHY.failed
  return (
    <Alert variant="warning">
      <AlertTitle>{source.at === '' ? `${name}: no numbers yet` : <>{name}: old numbers, from <TimeText value={source.at} kind="clock" /></>}</AlertTitle>
      <AlertDescription>{why}</AlertDescription>
    </Alert>
  )
}

function KeySteps({ title }: { title: string }) {
  const call = useCall()
  const [refusal, setRefusal] = useState('')
  const open = async () => {
    const answer = await call('openKeyPage', { page: 'key' })
    setRefusal(answer.ok ? '' : answer.message)
  }
  return (
    <section className="steps" aria-label="Connect the stats server">
      <h2>{title}</h2>
      <p>It takes a key from Cloudflare that can only read. The key stays in the keychain of this Mac.</p>
      <ol>
        <li>
          <span>Make the key. The page is filled in already. Check that it says D1 and Read, then copy the key.</span>
          <span className="do"><Button size="sm" onClick={() => { void open() }}>Open Cloudflare</Button>{refusal === '' ? null : <span role="alert" className="refusal">{refusal}</span>}</span>
        </li>
        <li>
          <span>Run this in Terminal and paste the key two times. Nothing shows while you paste.</span>
          <code>{SAVE_KEY}</code>
          <span className="do"><CopyButton text={SAVE_KEY} label="Copy command" /></span>
        </li>
        <li><span>Come back here. The numbers show within a minute.</span></li>
      </ol>
    </section>
  )
}

function Days({ days }: { days: EveryoneReport['people']['days'] }) {
  const most = Math.max(1, ...days.map(({ inUse }) => inUse))
  return (
    <figure className="days">
      <div className="bars" role="img" aria-label={`People on each of the last ${String(days.length)} days: ${days.map(({ from, inUse }) => `${dayName(from)} ${String(inUse)}`).join(', ')}`}>
        {days.map(({ from, inUse }, at) => (
          <span key={from} className="bar" title={`${dayName(from)}: ${plural(inUse, 'person', 'people')}`}>
            <span className="count">{inUse === 0 ? '' : inUse}</span>
            <span className={at === days.length - 1 ? 'fill now' : 'fill'} style={{ height: `${String(inUse / most * 56)}px` }} />
            <span className="day">{new Date(from).getDate()}</span>
          </span>
        ))}
      </div>
      <figcaption>People on each day, last {days.length} days</figcaption>
    </figure>
  )
}

function People({ people, each }: Pick<EveryoneReport, 'people' | 'each'>) {
  if (people.total === 0) return <Empty title="Nobody else has sent data yet" hint="A person shows here about an hour after they first use berberine." />
  return (
    <>
      <div className="stats">
        <Stat label="People" value={people.total} size="lg" note="ever, without you" />
        <Stat label="Today" value={people.today} size="lg" />
        <Stat label="Last 7 days" value={people.week} size="lg" />
        <Stat label="Came back" value={people.before === 0 ? '–' : `${String(people.back)} of ${String(people.before)}`} size="lg" note="from the week before" />
      </div>
      <Days days={people.days} />
      <Each each={each} />
    </>
  )
}

function Each({ each }: { each: Person[] }) {
  return (
    <div className="scroll">
      <Table>
        <TableHeader><TableRow><TableHead>Person</TableHead><TableHead>Last used</TableHead><TableHead className="num">Minutes</TableHead><TableHead className="num">Days</TableHead><TableHead className="num">Widgets</TableHead><TableHead className="num">Failed</TableHead><TableHead>Version</TableHead></TableRow></TableHeader>
        <TableBody>
          {each.map(({ install, lastUse, minutes, daysInUse, widgets, calls, failedCalls, failedBuilds, failures, version, agents }) => (
            <TableRow key={install}>
              <TableCell title={`Install ${install}${agents.length === 0 ? '' : `, with ${agents.join(', ')}`}`}>{install.slice(0, 4)}</TableCell>
              <TableCell>{lastUse === null ? 'Only opened it' : <TimeText value={lastUse} />}</TableCell>
              <TableCell className="num">{minutes}</TableCell>
              <TableCell className="num">{daysInUse}</TableCell>
              <TableCell className="num">{widgets}</TableCell>
              <TableCell className="num" title={`${String(failedCalls)} of ${plural(calls, 'agent call')}, ${plural(failedBuilds, 'widget build')} among them, and ${plural(failures, 'problem')} in the app`}>{failedCalls + failures}</TableCell>
              <TableCell>{version}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function Working({ numbers, failedCalls, failures }: Omit<EveryoneReport, 'people' | 'each'>) {
  const why = [...(failures?.why ?? []), ...(failedCalls?.why ?? [])]
  return (
    <section aria-label="Does it work?">
      <h2>Does it work?</h2>
      <div className="stats">
        <Stat label="Crashes" value={failures === null || failures.starts === 0 ? '–' : failures.ended} note={failures === null ? '' : `in ${plural(failures.starts, 'start')}`} />
        <Stat label="Problems in the app" value={failures?.count ?? '–'} />
        <Stat label="Failed agent calls" value={valueOf(failedCalls ?? undefined, 'share')} note={sampleOf(failedCalls ?? undefined, 'share')} />
        <Stat label="Start to all windows" value={valueOf(numbers['fast.start'], 'time')} note={sampleOf(numbers['fast.start'], 'time')} />
      </div>
      {why.length === 0 ? null : <p className="why">What failed: {why.map(({ name, count }) => `${name} ${String(count)}`).join(', ')}</p>}
    </section>
  )
}

function Cell({ numbers, name, kind }: { numbers: NumbersByName | undefined, name: string | undefined, kind: Kind }) {
  if (name === undefined) return <TableCell className="num none" title="This source cannot know it">–</TableCell>
  return <TableCell className="num">{valueOf(numbers?.[name], kind)} <small>{sampleOf(numbers?.[name], kind)}</small></TableCell>
}

function Judge({ everyone, mac }: { everyone: NumbersByName | undefined, mac: NumbersByName | undefined }) {
  return (
    <section aria-label="Is it fast, right, and kept?">
      <h2>Is it fast, right, and kept?</h2>
      <Table>
        <TableHeader><TableRow><TableHead>The usual value</TableHead><TableHead className="num">Others</TableHead><TableHead className="num">This Mac</TableHead></TableRow></TableHeader>
        {ROWS.map(({ part, rows }) => (
          <TableBody key={part}>
            <TableRow><TableHead colSpan={3} scope="rowgroup" className="part">{part}</TableHead></TableRow>
            {rows.map(({ label, kind, ...names }) => (
              <TableRow key={label}>
                <TableCell className="label">{label}</TableCell>
                <Cell numbers={everyone} name={names.everyone} kind={kind} />
                <Cell numbers={mac} name={names.mac} kind={kind} />
              </TableRow>
            ))}
          </TableBody>
        ))}
      </Table>
    </section>
  )
}

const Numbers = defineComponent({
  name: 'Numbers',
  description: 'The numbers of berberine for all people and for this Mac, with the time of the last read of each source.',
  props: z.object({ everyone: everyoneSource.nullable(), mac: macSource.nullable() }),
  component: function Numbers({ props: { everyone, mac } }) {
    const call = useCall()
    const now = useNow(30_000)
    const [refusal, setRefusal] = useState('')
    if (everyone === null || mac === null) return <Skeleton label="Loading the numbers" />
    const refresh = async () => {
      const answer = await call('refresh', {})
      setRefusal(answer.ok ? '' : answer.message)
    }
    const busy = everyone.running || mac.running
    const needsKey = NEEDS_KEY.has(everyone.problem)
    return (
      <div className="numbers">
        <header>
          <div className="sources">
            <Freshness name="Other people" source={everyone} now={now} />
            <Freshness name="This Mac" source={mac} now={now} />
          </div>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => { void refresh() }}>{busy ? 'Updating…' : 'Refresh'}</Button>
        </header>
        {refusal === '' ? null : <p role="alert" className="refusal">{refusal}</p>}
        {everyone.problem === 'no-key' && everyone.report === null ? null : <Stopped name="Other people" source={everyone} now={now} />}
        <Stopped name="This Mac" source={mac} now={now} />
        {needsKey ? <KeySteps title={everyone.problem === 'bad-key' ? 'Make a new key' : 'See everyone who uses berberine'} /> : null}
        {everyone.report === null
          ? needsKey || everyone.problem !== '' ? null : <Skeleton label="Loading the people" />
          : <><section aria-label="Who uses it?"><h2>Who uses it?</h2><People {...everyone.report} /></section>{everyone.report.people.total === 0 ? null : <Working {...everyone.report} />}</>}
        <Judge everyone={everyone.report?.numbers} mac={mac.report?.numbers} />
      </div>
    )
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Numbers, slots: ['Card.children', 'List.children'] }] },
})
