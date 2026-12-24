import type { ReactNode } from 'react'
import { ScrollRegion } from './scroll-region.tsx'

export function StepBody({ title, lead, head, children, actions, dw }: { title: string, lead: ReactNode, head?: ReactNode, children: ReactNode, actions?: ReactNode, dw: string }) {
  return (
    <section className="brnes-step" data-brne={`setup-step-${dw}`}>
      <h1 className="brnes-title">{title}</h1>
      <p className="brnes-lead">{lead}</p>
      {head}
      <ScrollRegion>{children}</ScrollRegion>
      {actions === undefined ? null : <div className="brnes-step-foot" data-brne="setup-step-foot">{actions}</div>}
    </section>
  )
}
