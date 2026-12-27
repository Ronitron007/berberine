import { useState } from 'react'
import { z } from 'zod'
import { SegmentedControl } from '../ui/segmented-control.tsx'
import { DockHideRow } from './dock-hide.tsx'
import { SKIN_MODES, SkinAnswerSchema } from './schema.ts'
import { CallError, Loading, Section, SectionProblem, useAnswerUntilRefresh, useSwitchCall } from './settings.tsx'

const SKIN_CHOICES = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const

export function AppearanceView({ skin, dock, refresh }: { skin: unknown, dock: unknown, refresh: () => void }) {
  const control = useSwitchCall()
  const [pending, setPending] = useState<(typeof SKIN_MODES)[number] | undefined>(undefined)
  const [answered, keep] = useAnswerUntilRefresh<{ mode: (typeof SKIN_MODES)[number], applied: boolean }>(skin)
  const extra = { 'data-done': String(control.done), 'data-busy': control.busy ? 'true' : 'false' }
  if (skin === null || skin === undefined) return <Section title="Appearance" dw="settings-skin" extra={extra}><Loading /></Section>
  const parsed = SkinAnswerSchema.safeParse(skin)
  if (!parsed.success) return <Section title="Appearance" dw="settings-skin" extra={extra}><SectionProblem text={`The host gave the skin in a shape that the page can not read: ${z.prettifyError(parsed.error)}`} /></Section>
  if (!parsed.data.ok) return <Section title="Appearance" dw="settings-skin" extra={extra}><SectionProblem text={parsed.data.message} /></Section>
  async function choose(mode: (typeof SKIN_MODES)[number]): Promise<void> {
    setPending(mode)
    const answer = await control.run('setSkin', { mode })
    if (typeof answer === 'object' && answer !== null && (answer as { mode?: unknown }).mode === mode) keep({ mode, applied: (answer as { applied?: unknown }).applied === true })
    setPending(undefined)
    refresh()
  }
  return (
    <Section title="Appearance" dw="settings-skin" extra={extra}>
      <SegmentedControl label="Skin" hideLabel options={SKIN_CHOICES} value={pending ?? answered?.mode ?? parsed.data.mode} disabled={control.busy}
        onValueChange={(mode) => { void choose(mode) }} />
      {answered?.applied === false
        ? <p className="brnem-section-note" data-brne="skin-note">Saved. The open windows did not change, so the skin shows at the next start.</p>
        : null}
      <CallError message={control.error} />
      <DockHideRow dock={dock} refresh={refresh} />
    </Section>
  )
}
