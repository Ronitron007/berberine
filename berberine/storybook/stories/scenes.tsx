import type { ReactNode } from 'react'
import { Avatar } from '@berberine/shell/ui/avatar.tsx'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Checkbox } from '@berberine/shell/ui/checkbox.tsx'
import { ChipGroup } from '@berberine/shell/ui/chip-group.tsx'
import { Composer } from '@berberine/shell/ui/composer.tsx'
import { ConfirmButton } from '@berberine/shell/ui/confirm-button.tsx'
import { Bot, Check, FileText, MessageSquare } from '@berberine/shell/ui/icons.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'
import { Message } from '@berberine/shell/ui/message.tsx'
import { Page } from '@berberine/shell/ui/page.tsx'
import { PlayerBar } from '@berberine/shell/ui/player-bar.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { Select } from '@berberine/shell/ui/select.tsx'
import { Slider } from '@berberine/shell/ui/slider.tsx'
import { Stat } from '@berberine/shell/ui/stat.tsx'
import { StatusCard } from '@berberine/shell/ui/status-card.tsx'
import { Switch } from '@berberine/shell/ui/switch.tsx'
import { Text } from '@berberine/shell/ui/text.tsx'
import { useShared } from './shared.ts'

const WEEK = [['Mon', 38], ['Tue', 64], ['Wed', 21], ['Thu', 87], ['Fri', 46], ['Sat', 112], ['Sun', 59]] as const
const MOST = Math.max(...WEEK.map(([, spent]) => spent))

export function Money() {
  const [range, setRange] = useShared('money.range', 'week')
  return (
    <Page>
      <div className="flex flex-col gap-4">
        <Stat size="hero" label="Spent this month" value="$1,284" change="-12%" changeTone="success" note="against November" />
        <SegmentedControl label="Range" hideLabel value={range} onValueChange={setRange} options={[{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }]} />
        <ul aria-label="Spent each day" className="m-0 flex h-28 list-none items-stretch gap-2 p-0">
          {WEEK.map(([day, spent]) => (
            <li key={day} aria-label={`${day} $${String(spent)}`} className="flex min-w-0 flex-1 flex-col gap-1 text-center">
              <span className="flex min-h-0 flex-1 items-end"><span className="w-full rounded-xs" style={{ height: `${String(spent / MOST * 100)}%`, background: spent === MOST ? 'var(--chart-1)' : 'var(--muted)' }} /></span>
              <Text size="xs" muted>{day.slice(0, 1)}</Text>
            </li>
          ))}
        </ul>
        <List label="Where it went">
          <ListRow title="Groceries" note="14 payments" trailing="$412" />
          <ListRow title="Travel" note="3 payments" trailing="$368" />
          <ListRow title="Coffee" note="22 payments" trailing="$97" />
        </List>
      </div>
    </Page>
  )
}

const TASKS = [['Call the bank about the card', 'Before 4 pm'], ['Send the photos to Ada', 'She asked on Monday'], ['Book the train to Lisbon', '2 seats'], ['Water the plants', 'Every Tuesday']] as const

export function Today() {
  const [done, setDone] = useShared<readonly string[]>('today.done', [TASKS[3][0]])
  const [text, setText] = useShared('today.text', '')
  const left = TASKS.filter(([title]) => !done.includes(title)).length
  return (
    <Page
      top={<div className="flex items-center justify-between gap-2"><Text heading={2} size="xl">Today</Text><Badge variant="secondary">{left} left</Badge></div>}
      bottom={<Composer label="New task" hideLabel rows={1} placeholder="What else?" sendLabel="Add" value={text} onValueChange={setText} onSend={() => { setText(''); return { ok: true } }} />}
    >
      <List label="Tasks">
        {TASKS.map(([title, note]) => (
          <ListRow
            key={title}
            title={title}
            note={note}
            leading={<Checkbox aria-label={title} checked={done.includes(title)} onCheckedChange={(on) => { setDone(on === true ? [...done, title] : done.filter((one) => one !== title)) }} />}
          />
        ))}
      </List>
    </Page>
  )
}

const TOPICS = [{ value: 'kit', label: 'Design', count: 3 }, { value: 'voice', label: 'Travel', count: 1 }, { value: 'home', label: 'Home', count: 4 }]

export function Waiting() {
  const [topics, setTopics] = useShared<string[]>('waiting.topics', ['kit'])
  const comments = (count: number) => <Button size="sm" variant="ghost"><MessageSquare />{count}</Button>
  return (
    <Page top={<ChipGroup label="Topics" hideLabel options={TOPICS} value={topics} onValueChange={setTopics} />}>
      <div className="flex flex-col gap-2">
        <StatusCard status={{ label: 'Waits for you', tone: 'warning' }} top={<Text size="xs" muted>9 min ago</Text>} title="Pick the cover for the photo book" actions={<>{comments(2)}<Button size="sm" className="ml-auto">Open</Button></>}>
          <Text size="sm" muted>Three covers are ready. The print shop closes at six, so choose one today.</Text>
        </StatusCard>
        <StatusCard status={{ label: 'Working', tone: 'default' }} top={<Text size="xs" muted>1 h ago</Text>} title="Sort the holiday pictures" actions={<>{comments(5)}<Button size="sm" variant="outline" className="ml-auto"><Check />Done</Button></>}>
          <Text size="sm" muted>412 of 560 pictures are in an album.</Text>
        </StatusCard>
        <StatusCard status={{ label: 'Failed', tone: 'destructive' }} top={<Text size="xs" muted>Yesterday</Text>} title="Copy the album to the shared drive" actions={<>{comments(1)}<Button size="sm" variant="outline" className="ml-auto">Try again</Button></>}>
          <Text size="sm" muted>The drive is full. 2 GB must go first.</Text>
        </StatusCard>
      </div>
    </Page>
  )
}

const TALKS = [['The solar system', '12 min'], ['How a bridge stands', '9 min'], ['Inside a watch', '17 min'], ['Why bread rises', '6 min']] as const

export function Listen() {
  const [playing, setPlaying] = useShared('listen.playing', false)
  const [position, setPosition] = useShared('listen.position', 312)
  const [open, setOpen] = useShared<string>('listen.open', TALKS[0][0])
  return (
    <Page bottom={<PlayerBar label={open} playing={playing} onPlayingChange={setPlaying} position={position} duration={720} onSeek={setPosition} speed={1} onSpeedChange={() => {}} />}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <Text size="xs" muted>Now</Text>
          <Text heading={2} size="xl">{open}</Text>
          <Text size="sm" muted>Eight planets, one star, and the space between them.</Text>
        </div>
        <List label="Talks">
          {TALKS.map(([title, length]) => <ListRow key={title} leading={<FileText />} title={title} trailing={length} selected={title === open} onPress={() => { setOpen(title); setPosition(0) }} />)}
        </List>
      </div>
    </Page>
  )
}

function Setting({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <ListRow title={title} note={note} trailing={children} />
}

function SharedSwitch({ label, on = false }: { label: string; on?: boolean }) {
  const [checked, setChecked] = useShared(`settings.${label}`, on)
  return <Switch aria-label={label} checked={checked} onCheckedChange={setChecked} />
}

export function Settings() {
  const [look, setLook] = useShared('settings.look', 'system')
  const [voice, setVoice] = useShared<string | null>('settings.voice', 'ada')
  const [size, setSize] = useShared('settings.size', 60)
  return (
    <Page>
      <div className="flex flex-col gap-5">
        <SegmentedControl label="Look" value={look} onValueChange={setLook} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
        <List label="Windows">
          <Setting title="Keep on top" note="Over every other window"><SharedSwitch label="Keep on top" on /></Setting>
          <Setting title="Show on all desktops"><SharedSwitch label="Show on all desktops" /></Setting>
          <Setting title="Start with the computer"><SharedSwitch label="Start with the computer" on /></Setting>
        </List>
        <Slider label="Text size" min={0} max={100} value={size} onValueCommit={setSize} />
        <Select label="Voice" value={voice} onValueChange={setVoice} options={[{ value: 'ada', label: 'Ada' }, { value: 'grace', label: 'Grace' }]} />
        <div className="flex gap-2"><Button>Save</Button><Button variant="outline">Cancel</Button><ConfirmButton className="ml-auto" variant="ghost" label="Reset" confirmLabel="Reset all?" onConfirm={() => {}} /></div>
      </div>
    </Page>
  )
}

const TIME = '2026-12-29T09:12:00Z'

export function Talk() {
  const [text, setText] = useShared('talk.text', '')
  return (
    <Page bottom={<Composer label="Message" hideLabel placeholder="Write to the group" note="Everyone here sees it" value={text} onValueChange={setText} onSend={() => { setText(''); return { ok: true } }} />}>
      <ul aria-label="Messages" className="m-0 flex list-none flex-col gap-4 p-0">
        <li><Message author="Ada Lovelace" time={TIME}>Is Lisbon still on for the second weekend?</Message></li>
        <li><Message author="Helper" avatar={{ mark: <Bot /> }} time={TIME} quote={{ author: 'Ada Lovelace', text: 'Is Lisbon still on for the second weekend?' }}>Yes. The train leaves at 8:40 and two seats are free.</Message></li>
        <li><Message author="Grace Hopper" time={TIME}>Take them. I bring the maps.</Message></li>
      </ul>
      <div className="mt-4 flex items-center gap-2"><Avatar size="sm" name="Kay" /><Text size="xs" muted>Kay writes</Text></div>
    </Page>
  )
}
