import { Component, createContext, useContext, type ReactNode } from 'react'

export interface SlotRun {
  rev: number
  onBreak: (text: string) => void
}

export const SlotRunContext = createContext<SlotRun>({ rev: 0, onBreak: () => undefined })

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error))

interface GuardProps { children: ReactNode, rev: number, onBreak: (text: string) => void }
interface GuardState { broken: string | undefined, rev: number }

export class Guard extends Component<GuardProps, GuardState> {
  override state: GuardState = { broken: undefined, rev: this.props.rev }
  static getDerivedStateFromProps(props: GuardProps, state: GuardState): Partial<GuardState> | null {
    return props.rev === state.rev ? null : { broken: undefined, rev: props.rev }
  }
  static getDerivedStateFromError(error: unknown): Partial<GuardState> { return { broken: message(error) } }
  override componentDidCatch(error: unknown): void { this.props.onBreak(`a part failed: ${message(error)}`) }
  override render(): ReactNode {
    return this.state.broken === undefined ? this.props.children : <p className="sl-missing" role="alert">This control failed: {this.state.broken}</p>
  }
}

export const IdleContext = createContext<readonly string[]>([])

export function Part({ ports = [], children }: { ports?: string[], children: ReactNode }) {
  const run = useContext(SlotRunContext)
  const idle = useContext(IdleContext)
  if (ports.length > 0 && ports.every((id) => idle.includes(id))) return null
  return <Guard rev={run.rev} onBreak={run.onBreak}>{children}</Guard>
}
