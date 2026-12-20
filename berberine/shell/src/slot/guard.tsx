/**
 * The error boundary of a slot (composable slot, unit `slot.page`, S7a). A part that breaks shows its error in its
 * place, and the engine goes on. The error goes back to the host with `seen`, so the agent gets it from `draw`, `edit`, or `get`. A new
 * rev of the drawing gives each part a new chance, so the errors of an old rev never stay.
 * @module @berberine/shell/slot/guard
 */
import { Component, createContext, useContext, type ReactNode } from 'react'

/** The rev of the open drawing, and where a broken part reports. The slot gives it to its parts. */
export interface SlotRun {
  rev: number
  onBreak: (text: string) => void
}

/** The run of the slot around a part. Outside a slot, a break is only shown. */
export const SlotRunContext = createContext<SlotRun>({ rev: 0, onBreak: () => undefined })

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error))

interface GuardProps { children: ReactNode, rev: number, onBreak: (text: string) => void }
interface GuardState { broken: string | undefined, rev: number }

/** Shows the error of a part that breaks, until the next rev of the drawing. A part that works keeps its state. */
export class Guard extends Component<GuardProps, GuardState> {
  override state: GuardState = { broken: undefined, rev: this.props.rev }
  /** A new rev gets a new chance. */
  static getDerivedStateFromProps(props: GuardProps, state: GuardState): Partial<GuardState> | null {
    return props.rev === state.rev ? null : { broken: undefined, rev: props.rev }
  }
  static getDerivedStateFromError(error: unknown): Partial<GuardState> { return { broken: message(error) } }
  override componentDidCatch(error: unknown): void { this.props.onBreak(`a part failed: ${message(error)}`) }
  override render(): ReactNode {
    return this.state.broken === undefined ? this.props.children : <p className="sl-missing" role="alert">This control failed: {this.state.broken}</p>
  }
}

/**
 * The guard of one part of a drawing. OpenUI puts its own boundary around each element, which shows the last good
 * render and reports late, so each part of the slot has a guard of its own inside it.
 */
export function Part({ children }: { children: ReactNode }) {
  const run = useContext(SlotRunContext)
  return <Guard rev={run.rev} onBreak={run.onBreak}>{children}</Guard>
}
