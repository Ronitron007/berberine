import { z } from 'zod'

const TurnSchema = z.object({ to: z.enum(['front', 'back']), ms: z.number(), image: z.string().optional() })
type Turn = z.infer<typeof TurnSchema>

export interface BackBridge {
  onTurn(listener: (turn: unknown) => void): () => void
  ready(): void
  turning(): void
  done(): void
}

declare global {
  interface Window { berberineBack?: BackBridge }
}

export interface TurnParts {
  readonly card: HTMLElement
  readonly front: HTMLImageElement
}

const HALF_TURN = { front: ['rotateY(180deg)', 'rotateY(0deg)'], back: ['rotateY(0deg)', 'rotateY(180deg)'] } as const

async function play({ to, ms, image }: Turn, { card, front }: TurnParts, started: () => void): Promise<void> {
  for (const earlier of card.getAnimations()) earlier.cancel()
  const page = document.documentElement
  if (image !== undefined) {
    front.src = image
    await front.decode().catch(() => undefined) // ignore-error: the card turns with an empty front
  }
  page.dataset.side = to
  if (ms === 0) { started(); return }
  page.dataset.turning = to
  const turn = card.animate({ transform: [...HALF_TURN[to]] }, { duration: ms, easing: 'cubic-bezier(.45, .05, .25, 1)', fill: 'forwards' })
  started()
  const ended = await turn.finished.then(() => true, () => false)
  if (!ended || to === 'front') return
  delete page.dataset.turning
  turn.cancel()
  front.removeAttribute('src')
}

export function followTurns(bridge: BackBridge, parts: TurnParts): () => void {
  return bridge.onTurn((value) => {
    const turn = TurnSchema.safeParse(value)
    if (turn.success) void play(turn.data, parts, () => { bridge.turning() })
  })
}

export function closesOnEscape(event: KeyboardEvent): boolean {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return false
  if (event.target instanceof Element && event.target.closest('input, textarea, [role=dialog], [role=alertdialog]') !== null) return false
  return document.querySelector('[role=dialog], [role=alertdialog]') === null
}
