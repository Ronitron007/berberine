import { useState } from 'react'
import type { Stage, Todo } from './data.ts'
import { MarkedGoal, useHitInView } from './find.tsx'

export type Run = (action: string, args: Record<string, unknown>) => void

function Stages({ stages }: { stages: Stage[] }) {
  const now = stages.findIndex((stage) => !stage.done)
  return (
    <ol className="stages">
      {stages.map((stage, index) => (
        <li key={index} className={stage.done ? 'past' : index === now ? 'now' : ''} aria-current={index === now ? 'step' : undefined} aria-label={stage.done ? `${stage.name}, done` : stage.name}>
          {stage.name}
        </li>
      ))}
    </ol>
  )
}

export function TodoList({ todos, words, isPicked, busy, run }: { todos: Todo[], words: string[], isPicked: boolean, busy: boolean, run: Run }) {
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const list = useHitInView(words, isPicked)
  const drop = (on: string) => {
    if (dragged === null || dragged === on) return
    const ids = todos.map((todo) => todo.id).filter((id) => id !== dragged)
    ids.splice(ids.indexOf(on), 0, dragged)
    run('order', { ids })
  }
  const looks = (todo: Todo) => [todo.done && 'did', dragged === todo.id && 'lifted', over === todo.id && dragged !== todo.id && 'over'].filter(Boolean).join(' ')
  return (
    <ol ref={list} className="todos" onDragEnd={() => { setDragged(null); setOver(null) }}>
      {todos.map((todo) => (
        <li
          key={todo.id} draggable className={looks(todo)}
          onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; setDragged(todo.id) }}
          onDragOver={(event) => { event.preventDefault(); setOver(todo.id) }}
          onDrop={(event) => { event.preventDefault(); drop(todo.id) }}
        >
          <button type="button" className="box" aria-pressed={todo.done} aria-label={`${todo.done ? 'Not done' : 'Done'}: ${todo.text}`} disabled={busy} onClick={() => { run('tick', { id: todo.id, done: !todo.done }) }} />
          <div className="goal">
            <MarkedGoal todo={todo} words={words} />
            {!todo.done && todo.stages !== undefined && todo.stages.length > 0 && <Stages stages={todo.stages} />}
          </div>
          <button type="button" className="away" aria-label={`Close: ${todo.text}`} disabled={busy} onClick={() => { run('remove', { id: todo.id }) }}>×</button>
        </li>
      ))}
    </ol>
  )
}

export function ClosedTodos({ todos, busy, run }: { todos: Todo[], busy: boolean, run: Run }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <div className="closed">
      <button type="button" className="fold" aria-expanded={isOpen} onClick={() => { setOpen(!isOpen) }}>{todos.length} closed</button>
      {isOpen && (
        <ol>
          {todos.map((todo) => (
            <li key={todo.id}>
              <span>{todo.text}</span>
              <button type="button" className="back-in" disabled={busy} aria-label={`Put back: ${todo.text}`} onClick={() => { run('reopen', { id: todo.id }) }}>Put back</button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
