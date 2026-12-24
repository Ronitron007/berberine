import { useCall } from '@berberine/widget-kit'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { Block, PX_PER_MINUTE } from './block.tsx'
import type { DayData, Idea, Run } from './data.ts'
import type { Model, Pulled, Row } from './day-model.ts'
import { FirstTouches } from './first-touches.tsx'
import { Lines } from './lines.tsx'
import { Past } from './past.tsx'
import { clock, length, MINUTE } from './time.ts'
import { useOpenedCard } from './use-day.ts'
import type { RulerHands } from './use-ruler.ts'
import { Words } from './words.tsx'

interface RulerProps { data: DayData, model: Model, now: number, hands: RulerHands, run: Run, onStretch: (pulled: Pulled | null) => void }

function footOf({ top, running, started, spent, ends }: Model): string {
  const about = length(top?.minutes ?? 0)
  if (running !== null) return `${length(Math.floor(spent))} in, of about ${about}. Drag it to the sky when it’s done.`
  if (started !== null) return `You started this at ${clock(started.at)}. If it’s done, drag it to Already done. If not, start it again or leave it.`
  return `About ${about}, done by ${clock(ends)}. Drag it to the sky to start.`
}

function useRewrite() {
  const call = useCall()
  return (id: string, part: 'title' | 'step') => async (text: string) => {
    const reply = await call('rewrite', { id, [part]: text })
    return reply.ok ? '' : reply.message
  }
}

function useBlock({ model, hands, run, onStretch }: RulerProps) {
  const { held, over, grab, keysOf } = hands
  return (idea: Idea, look: string) => ({
    idea,
    run,
    onStretch,
    isRunning: model.running?.id === idea.id,
    over: held !== null && held.id !== idea.id && held.kind !== 'area' ? over : null,
    grip: grab({ kind: 'idea', id: idea.id, label: idea.title }),
    onKeyDown: keysOf(idea.id),
    className: [look, held?.id === idea.id && 'held', held?.kind === 'note' && 'takes'].filter(Boolean).join(' '),
  })
}

function NowCard({ idea, ...props }: RulerProps & { idea: Idea }) {
  const { data, model } = props
  const rewrite = useRewrite()
  const blockOf = useBlock(props)
  const { guess } = data.core
  const style = { 'minHeight': Math.max(210, idea.minutes * PX_PER_MINUTE), '--spent': `${String(Math.min(100, model.spent / idea.minutes * 100))}%` }
  return (
    <Block {...blockOf(idea, model.running === null ? 'top' : 'top running')} style={style}>
      <Words key={`title:${idea.id}`} text={idea.title} label="Title" className="title" single save={rewrite(idea.id, 'title')} />
      {idea.step !== '' && <Words key={`step:${idea.id}`} text={idea.step} label="First step" save={rewrite(idea.id, 'step')} />}
      {model.running === null && guess?.id === idea.id && guess.day === data.today && <p>My guess, because {guess.because.replace(/\.$/, '')}.</p>}
      <Lines key={idea.id} about={idea.id} label={`Write on ${idea.title}`} lines={data.talk.filter((line) => line.about === idea.id)} open />
      <p className="foot">{footOf(model)}</p>
    </Block>
  )
}

function LaterCard({ idea, isOpen, onOpen, ...props }: RulerProps & { idea: Idea, isOpen: boolean, onOpen: () => void }) {
  const rewrite = useRewrite()
  const blockOf = useBlock(props)
  return (
    <Block {...blockOf(idea, isOpen ? 'later opened' : 'later')} style={{ minHeight: Math.max(44, idea.minutes * PX_PER_MINUTE) }} onClick={onOpen}>
      <small>{length(idea.minutes)}</small>
      {isOpen ? <Words text={idea.title} label="Title" single save={rewrite(idea.id, 'title')} /> : <span>{idea.title}</span>}
      {isOpen && idea.step !== '' && <Words text={idea.step} label="First step" save={rewrite(idea.id, 'step')} />}
      <Lines about={idea.id} label={`Write on ${idea.title}`} lines={props.data.talk.filter((line) => line.about === idea.id)} open={isOpen} focus={isOpen} />
    </Block>
  )
}

function Nothing({ isNew }: { isNew: boolean }) {
  return isNew
    ? <Empty className="nothing" title="Your day is not planned yet" hint="Ask your agent to plan your day in Morning. It asks what matters most to you, and then puts one thing to do now here." />
    : <Empty className="nothing" title="Nothing left on the ruler" hint="Ask your agent to plan more, or leave the day open." />
}

export function Ruler(props: RulerProps) {
  const { data, model, now, hands } = props
  const { opened, open } = useOpenedCard()
  const [yesterday] = data.days
  const review = data.reviews[data.today]
  const linesOf = (day: string) => data.talk.filter((line) => line.about === `day:${day}`)
  const labelAt = (row: Row, index: number) => (model.rows[index - 1]?.when === row.when ? '' : row.when)
  return (
    <section className="ruler">
      {yesterday !== undefined && <Past {...yesterday} lines={linesOf(yesterday.day)} carryDone={hands.carryDone} />}
      <FirstTouches touches={data.firstTouches} today={data.today} />
      {data.done.map((done) => (
        <div className={hands.held?.id === String(done.at) ? 'row done held' : 'row done'} key={done.at}>
          <time>{clock(done.at - (done.minutes ?? 0) * MINUTE)}</time>
          <p {...hands.carryDone(done)}>{done.title}{done.minutes !== undefined && <small>{length(done.minutes)}</small>}</p>
        </div>
      ))}
      {model.top === undefined
        ? <Nothing isNew={model.isNew} />
        : <div className="row now"><time>{clock(model.running?.at ?? now)}</time><NowCard {...props} idea={model.top} /></div>}
      {model.rows.map((row, index) => (
        <div className="row" key={row.idea?.id ?? `booked:${String(index)}`}>
          <time>{labelAt(row, index)}</time>
          {row.idea === null
            ? <div className="booked">{row.title}</div>
            : <LaterCard {...props} idea={row.idea} isOpen={opened === row.idea.id} onOpen={() => { open(row.idea?.id ?? '') }} />}
        </div>
      ))}
      {review !== undefined && (
        <div className="row">
          <time>{clock(model.set)}</time>
          <div className="look">
            <h2>How today went</h2>
            <p>{review}</p>
            <Lines about={`day:${data.today}`} label="Write about today" lines={linesOf(data.today)} open />
          </div>
        </div>
      )}
    </section>
  )
}
