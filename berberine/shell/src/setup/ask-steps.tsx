import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Button } from '../ui/button.tsx'
import { Checkbox } from '../ui/checkbox.tsx'
import { CopyButton } from '../main-widget/settings.tsx'
import { WidgetPreview } from './previews.tsx'
import { requestText, STARTER_WIDGETS, type StarterId } from './request.ts'
import { StepBody } from './step-body.tsx'

export function WidgetsStep({ picks, onToggle, onNext }: { picks: ReadonlySet<StarterId>, onToggle: (id: StarterId) => void, onNext: () => void }) {
  return (
    <StepBody title="What widgets would you like to try?" lead="Pick as many as you like." dw="widgets" actions={(
      <div className="brnes-actions">
        <span className="brnes-lead" role="status">{picks.size === 0 ? 'None picked' : `${String(picks.size)} picked`}</span>
        <Button onClick={onNext} data-brne="setup-widgets-next">Continue<ArrowRight /></Button>
      </div>
    )}>
      <ul className="brnes-widgets">
        {STARTER_WIDGETS.map(({ id, name, about }) => (
          <li key={id}>
            <label className="brnes-widget" data-picked={picks.has(id)} data-brne="setup-widget" data-widget={id}>
              <WidgetPreview id={id} />
              <span className="brnes-widget-name"><Checkbox checked={picks.has(id)} onCheckedChange={() => { onToggle(id) }} aria-label={name} />{name}</span>
              <span className="brnes-widget-about">{about}</span>
            </label>
          </li>
        ))}
      </ul>
    </StepBody>
  )
}

export function AskStep({ name, picks, unheard, hint, tip, closed, onNext }: {
  name: string, picks: ReadonlySet<StarterId>, unheard: boolean, hint: string, tip: string | undefined, closed: boolean, onNext: () => void
}) {
  const [note, setNote] = useState<string | undefined>(undefined)
  const text = requestText(picks)
  return (
    <StepBody title={`Paste this into a new chat in ${name}`} lead={`${closed ? `Open ${name} first. ` : ''}Copy the message, start a new chat in ${name}, and send it.`} dw="ask"
      head={unheard ? <p className="brnes-warning" role="status" data-brne="setup-unheard"><strong>berberine still has not heard from {name}, so this might not work.</strong> {hint}</p> : null}
      actions={(
        <div className="brnes-actions">
          <span className="brnes-lead" role="status" data-brne="setup-copy-note">{note}</span>
          <span className="brnes-actions">
            <CopyButton text={text} label="the message" dw="setup-request-copy" main
              onCopy={() => { setNote(`Copied. Paste it into a new chat in ${name}.`) }}
              onFail={() => { setNote('Copy did not work. Select the message and press ⌘C.') }} />
            <Button variant="outline" onClick={onNext} data-brne="setup-asked">Done<ArrowRight /></Button>
          </span>
        </div>
      )}>
      <div className="brnes-request" data-brne="setup-request-text">{text}</div>
      {tip === undefined ? null : <p className="brnes-tip" data-brne="setup-tip">{tip}</p>}
    </StepBody>
  )
}
