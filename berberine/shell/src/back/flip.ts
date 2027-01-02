import { z } from 'zod'
import './flip.css'

const StageSchema = z.object({
  to: z.enum(['front', 'back']),
  ms: z.number(),
  front: z.string(),
  back: z.string(),
  place: z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() }),
  perspective: z.number(),
})
type Stage = z.infer<typeof StageSchema>

declare global {
  interface Window {
    berberineFlip?: { onStage(listener: (stage: unknown) => void): void, onGo(listener: () => void): void, drawn(): void }
  }
}

const TURN = { front: ['rotateY(180deg)', 'rotateY(0deg)'], back: ['rotateY(0deg)', 'rotateY(180deg)'] } as const

function part<T extends HTMLElement>(name: string, kind: new () => T): T {
  const found = document.querySelector(`[data-flip=${name}]`)
  if (!(found instanceof kind)) throw new Error(`the page of the turn has no ${name}`)
  return found
}

const painted = (): Promise<void> => new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(() => { done() }) }) })

function followTurns(bridge: NonNullable<Window['berberineFlip']>): void {
  const place = part('place', HTMLElement)
  const card = part('card', HTMLElement)
  const front = part('front', HTMLImageElement)
  const back = part('back', HTMLImageElement)
  let turn: Animation | undefined

  async function draw(stage: Stage): Promise<void> {
    turn?.cancel()
    const { x, y, width, height } = stage.place
    for (const [name, length] of Object.entries({ left: x, top: y, width, height, perspective: stage.perspective })) place.style.setProperty(name, `${String(length)}px`)
    turn = card.animate({ transform: [...TURN[stage.to]] }, { duration: stage.ms, easing: 'cubic-bezier(.45, .05, .25, 1)', fill: 'both' })
    turn.pause()
    front.src = stage.front
    back.src = stage.back
    await Promise.all([front.decode(), back.decode()])
    await painted()
    bridge.drawn()
  }

  bridge.onStage((value) => {
    const stage = StageSchema.safeParse(value)
    if (stage.success) void draw(stage.data)
  })
  bridge.onGo(() => { turn?.play() })
}

if (window.berberineFlip !== undefined) followTurns(window.berberineFlip)
