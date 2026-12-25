import { Button } from '@berberine/shell/ui/button.tsx'
import { SlidersHorizontalIcon, Trash2Icon } from '@berberine/shell/ui/icons.tsx'
import { Select } from '@berberine/shell/ui/select.tsx'
import type { SceneDrawing } from './scene-frame.tsx'

export type Act = (action: string, args: Record<string, unknown>) => Promise<boolean>

interface FootProps {
  names: string[]
  drawing: SceneDrawing | undefined
  dropped: string | undefined
  controls: boolean
  strokes: number
  refusal: string
  pen: boolean
  onPen: (on: boolean) => void
  onErase: (all: boolean) => void
  act: Act
}

function Drawings({ names, open, act }: { names: string[], open: string, act: Act }) {
  return (
    <>
      <Select className="scene-pick" label="Drawing" value={open} options={names.map((name) => ({ value: name, label: name }))} onValueChange={(name) => { void act('open', { name, slot: 'scene' }) }} />
      <Button size="icon-sm" variant="ghost" aria-label={`Remove ${open}`} title={`Remove ${open}`} onClick={() => { void act('drop', { name: open, slot: 'scene' }) }}><Trash2Icon /></Button>
    </>
  )
}

function Pen({ strokes, pen, onPen, onErase }: Pick<FootProps, 'strokes' | 'pen' | 'onPen' | 'onErase'>) {
  return (
    <>
      {strokes > 0 && <Button size="sm" variant="ghost" onClick={() => { onErase(false) }}>Undo stroke</Button>}
      {strokes > 0 && <Button size="sm" variant="ghost" onClick={() => { onErase(true) }}>Clear strokes</Button>}
      <Button size="sm" variant={pen ? 'default' : 'outline'} aria-pressed={pen} onClick={() => { onPen(!pen) }}>{pen ? 'Stop drawing on it' : 'Draw on it'}</Button>
    </>
  )
}

export function SceneFoot({ names, drawing, dropped, controls, refusal, act, ...pen }: FootProps) {
  const bare = drawing?.bare === true
  return (
    <div className="scene-foot">
      {drawing !== undefined && <Drawings names={names} open={drawing.name} act={act} />}
      {dropped !== undefined && <Button size="sm" variant="ghost" onClick={() => { void act('restore', {}) }}>Bring back {dropped}</Button>}
      {drawing?.phase === 'partial' && <Button size="sm" onClick={() => { void act('stop', {}) }}>Stop drawing</Button>}
      {drawing?.phase === 'stopped' && <span className="text-xs text-muted-foreground" role="status">Stopped part way</span>}
      {refusal !== '' && <span role="alert" className="text-xs text-destructive-text">{refusal}</span>}
      {drawing !== undefined && (
        <span className="ml-auto flex flex-wrap items-center justify-end gap-1">
          {controls && <Button size="sm" variant="ghost" onClick={() => { void act('controls', { name: drawing.name, shown: bare }) }}><SlidersHorizontalIcon />{bare ? 'Show controls' : 'Hide controls'}</Button>}
          <Pen {...pen} />
        </span>
      )}
    </div>
  )
}
