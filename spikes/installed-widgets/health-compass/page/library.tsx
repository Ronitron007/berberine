/**
 * Custom React component library (`health-compass@1`) for the Health Compass widget (Rev 5).
 */
import { useState } from 'react'
import { action, createLibrary, defineComponent, useTriggerAction } from '@openuidev/react-lang'
import { z } from 'zod'
import { useCompassCall } from './compass-context.tsx'

type TriggerPlan = Parameters<ReturnType<typeof useTriggerAction>>[2]

const TrackSchema = z.enum(['modern', 'eastern', 'somatic'])
const TagSchema = z.enum(['verified', 'reported', 'reading'])
const DiagStageSchema = z.enum(['gate0', 'tier1', 'tier2'])
const DiagStatusSchema = z.enum(['planned', 'already_done', 'conditional', 'skipped'])
const ExpStatusSchema = z.enum(['not_started', 'active', 'supported', 'falsified'])
const ProviderSchema = z.enum(['gemini', 'claude', 'codex', 'grok', 'human'])
const SeveritySchema = z.enum(['blocker', 'major', 'minor', 'note'])

const HypothesisSchema = z.object({
  id: z.string(),
  title: z.string(),
  track: TrackSchema,
  tag: TagSchema,
  confidence: z.string(),
  layers: z.string(),
  evidenceFor: z.string(),
  evidenceAgainst: z.string(),
  falsifier: z.string(),
  consensus: z.string(),
})

const DiagnosticSchema = z.object({
  id: z.string(),
  stage: DiagStageSchema,
  name: z.string(),
  costInr: z.number(),
  status: DiagStatusSchema,
  outsideCap: z.boolean().optional(),
  source: z.string(),
  checkedDate: z.string(),
  falsifies: z.string(),
  preAnalyticalRule: z.string(),
  tag: TagSchema,
})

const LifestyleSchema = z.object({
  id: z.string(),
  name: z.string(),
  costInr: z.number(),
  enabled: z.boolean(),
  priceType: z.enum(['verified_portal', 'clinic_or_retail_est']),
  source: z.string(),
  checkedDate: z.string(),
  purposeAndSafetyGate: z.string(),
})

const ExperimentSchema = z.object({
  id: z.string(),
  code: z.string(),
  weeks: z.string(),
  title: z.string(),
  costLabel: z.string(),
  singleVariable: z.string(),
  tests: z.string(),
  falsifier: z.string(),
  status: ExpStatusSchema,
  note: z.string().optional(),
  updatedAt: z.string().optional(),
})

const QuestionSchema = z.object({
  id: z.string(),
  from: ProviderSchema,
  category: z.string(),
  prompt: z.string(),
  whyItMatters: z.string(),
  answer: z.string(),
  answeredAt: z.string().optional(),
})

const ReviewSchema = z.object({
  id: z.number(),
  from: z.string(),
  target: z.string(),
  severity: SeveritySchema,
  note: z.string(),
  at: z.string(),
})

const ProtocolStepSchema = z.object({
  id: z.string(),
  daysLabel: z.string(),
  title: z.string(),
  costLabel: z.string(),
  details: z.string(),
  done: z.boolean(),
})

const DailyCheckInSchema = z.object({
  date: z.string(),
  wakingWeightKg: z.number().optional(),
  wakingDiscomfort: z.number().optional(),
  bedtimeTightness: z.number().optional(),
  burping: z.number().optional(),
  stoolNote: z.string().optional(),
  gasDropPts: z.number().optional(),
  dinnerTime: z.string().optional(),
  coffeeCount: z.number().optional(),
  gumMg: z.number().optional(),
  gym: z.boolean().optional(),
  chocolate: z.boolean().optional(),
  alcoholOrCannabis: z.boolean().optional(),
  note: z.string().optional(),
  loggedAt: z.string(),
})

const StateSchema = z.object({
  schemaVersion: z.number().optional(),
  ready: z.boolean(),
  hypotheses: z.array(HypothesisSchema),
  diagnostics: z.array(DiagnosticSchema),
  lifestyle: z.array(LifestyleSchema),
  experiments: z.array(ExperimentSchema),
  questions: z.array(QuestionSchema),
  reviews: z.array(ReviewSchema),
  protocolSteps: z.array(ProtocolStepSchema).default([]),
  checkIns: z.array(DailyCheckInSchema).default([]),
  diagnosticPlannedTotal: z.number(),
  diagnosticConditionalTotal: z.number(),
  consultsPlannedTotal: z.number().default(0),
  lifestylePlannedTotal: z.number(),
  answeredCount: z.number(),
  totalQuestions: z.number(),
  protocolDoneCount: z.number().default(0),
  protocolTotalSteps: z.number().default(0),
  checkInCount: z.number().default(0),
  chipLabel: z.string(),
  updatedAt: z.string(),
})

type Track = z.infer<typeof TrackSchema>
type DiagStatus = z.infer<typeof DiagStatusSchema>
type ExpStatus = z.infer<typeof ExpStatusSchema>
type Severity = z.infer<typeof SeveritySchema>
type CompassState = z.infer<typeof StateSchema>
type QuestionItem = z.infer<typeof QuestionSchema>
type ExperimentItem = z.infer<typeof ExperimentSchema>
type DailyCheckIn = z.infer<typeof DailyCheckInSchema>
type DiagnosticItem = z.infer<typeof DiagnosticSchema>

type TabId = 'protocol' | 'hypotheses' | 'diagnostics' | 'lifestyle' | 'questions' | 'safety'

const DIAG_CAP = 10000
const LIFESTYLE_CAP = 5000

const TRACK_LABELS: Record<Track, string> = {
  modern: 'Modern Medicine',
  eastern: 'Eastern / Traditional',
  somatic: 'Somatic / Mind-Body',
}

const DIAG_STATUS_OPTIONS: ReadonlyArray<{ value: DiagStatus, label: string }> = [
  { value: 'planned', label: 'Planned' },
  { value: 'already_done', label: 'Prior result' },
  { value: 'conditional', label: 'Conditional' },
  { value: 'skipped', label: 'Skip' },
]

const EXP_STATUS_OPTIONS: ReadonlyArray<{ value: ExpStatus, label: string }> = [
  { value: 'not_started', label: 'Not started' },
  { value: 'active', label: 'Active' },
  { value: 'supported', label: 'Helped' },
  { value: 'falsified', label: 'No clear benefit' },
]

const SAFETY_GATES = [
  ['Chest and breathing', 'Arrange a prompt in-person exam even if symptoms are stable. A wearable estimate or earlier normal ECG cannot clear chest symptoms.'],
  ['Practice', 'Avoid breath-holds, abdominal locks, forceful breathing and pressing or tensing the sore area to test it. Stop if discomfort increases.'],
  ['Scan and medicines', 'Bring the June CT report and the labels of everything you take. Review the liver finding and supplement use with your clinician.'],
  ['Stool changes', 'Ask gastroenterology about the original elastase result. A normal-looking pancreas on CT or a negative fat stain cannot settle how well it works.'],
  ['Blood in the urine', 'Discuss July’s result and urology review now. Ask about repeat microscopy away from strenuous exercise. The scan came before this result.'],
  ['Test preparation', 'Ask the clinician and lab about diet, medicines and sample timing. Avoid starting a gluten-free diet during coeliac evaluation. Do not stop prescribed medicines on your own.'],
] as const

const EMERGENCY = 'Call 112 in India for severe breathing difficulty, new or worsening chest pressure, spreading chest pain or fainting.'

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`
}

function hideRecords(text: string): string {
  return text.replace(/\b\d{10}\b/g, '[redacted]')
}

function buildQuestionsMarkdown(questions: readonly QuestionItem[]): string {
  const lines: string[] = [
    '# Ask Rohan — Health Compass Answers',
    '',
    `Exported from \`health-compass\` (${String(questions.filter((q) => q.answer.trim().length > 0).length)}/${String(questions.length)} answered).`,
    '',
  ]
  for (const q of questions) {
    lines.push(`## ${q.id.toUpperCase()} · ${q.category} (from ${q.from})`)
    lines.push(`**Question:** ${hideRecords(q.prompt)}`)
    lines.push(`**Answer:** ${q.answer.trim().length > 0 ? q.answer.trim() : '_Unanswered_'}`)
    lines.push('')
  }
  return lines.join('\n')
}

function buildCheckInsMarkdown(checkIns: readonly DailyCheckIn[]): string {
  const lines: string[] = [
    '# 10-Day Protocol Daily Check-In Log (14–23 Dec 2026)',
    '',
    '| Date | Weight (kg) | Wake Discomfort | Bed Tightness | Burping | Gas/BM Drop | Dinner | Coffees | Gum (mg) | Gym | Choc | Alcohol or cannabis | Stool / Note |',
    '|---|---:|---:|---:|---:|---:|---|---:|---:|---|---|---|---|',
  ]
  for (const c of [...checkIns].sort((a, b) => a.date.localeCompare(b.date))) {
    const notes = [c.stoolNote, c.note].filter((x) => x !== undefined && x !== '').join(' · ')
    lines.push(
      `| ${c.date} | ${c.wakingWeightKg ?? '—'} | ${c.wakingDiscomfort ?? '—'} | ${c.bedtimeTightness ?? '—'} | ${c.burping ?? '—'} | ${c.gasDropPts ?? '—'} | ${c.dinnerTime ?? '—'} | ${c.coffeeCount ?? '—'} | ${c.gumMg ?? '—'} | ${c.gym === true ? 'Yes' : c.gym === false ? 'No' : '—'} | ${c.chocolate === true ? 'Yes' : c.chocolate === false ? 'No' : '—'} | ${c.alcoholOrCannabis === true ? 'Yes' : c.alcoholOrCannabis === false ? 'No' : '—'} | ${notes || '—'} |`,
    )
  }
  return lines.join('\n')
}

function QuestionCard({
  item,
  busy,
  onSave, edit, onEdit,
}: {
  item: QuestionItem
  busy: boolean
  edit: {base: string, value: string} | undefined
  onEdit: (next: {base:string, value:string} | undefined) => void
  onSave: (id: string, answer: string, expectedAnswer: string) => Promise<boolean>
}) {
  const draft = edit?.value ?? item.answer
  const dirty = draft.trim() !== item.answer.trim()
  const answered = item.answer.trim().length > 0
  const conflict = edit !== undefined && edit.base !== item.answer
  async function handleSave(): Promise<void> {
    if (!edit || conflict) return
    if (await onSave(item.id, draft, edit.base)) onEdit(undefined)
  }

  return (
    <article className={`hc-card ${answered ? 'hc-card--answered' : 'hc-card--unanswered'}`}>
      <div className="hc-card-head">
        <div className="hc-card-title-wrap">
          <div className="hc-meta-row">
            <span className="hc-badge hc-badge--track">{item.id.toUpperCase()} · {item.category}</span>
            <span className="hc-badge hc-badge--provider">{item.from}</span>
            {answered ? (
              <span className="hc-badge hc-badge--verified">Answered</span>
            ) : (
              <span className="hc-badge hc-badge--reported">Pending</span>
            )}
          </div>
          <h4 className="hc-card-title">{hideRecords(item.prompt)}</h4>
          <span className="hc-meta-text">{hideRecords(item.whyItMatters)}</span>
        </div>
      </div>

      <textarea
        className="hc-textarea"
        aria-label={`Answer for ${item.id}`}
        placeholder="Type your answer when you have a moment…"
        maxLength={2000}
        value={draft}
        disabled={busy}
        onChange={(e) => {
          onEdit({base: edit?.base ?? item.answer, value:e.target.value})
        }}
      />

      <div className="hc-inline-row">
        <span className="hc-meta-text">
          {conflict ? 'Changed elsewhere. Copy your draft, discard it and check the latest answer.' : dirty ? 'Unsaved edits' : answered ? 'Saved ✓' : 'Optional — answer in any order'}
        </span>
        <button
          type="button"
          className={dirty ? 'hc-btn hc-btn--primary' : 'hc-btn'}
          disabled={busy || !dirty || conflict}
          onClick={() => { void handleSave() }}
        >
          {dirty && !draft.trim() ? 'Clear saved answer' : 'Save answer'}
        </button>
        {edit && <button type="button" className="hc-btn" disabled={busy} onClick={() => onEdit(undefined)}>Discard draft</button>}
      </div>
    </article>
  )
}

function ExperimentCard({
  exp,
  busy,
  onSaveStatus,
}: {
  exp: ExperimentItem
  busy: boolean
  onSaveStatus: (id: string, status: ExpStatus, note?: string) => Promise<boolean>
}) {
  const [noteDraft, setNoteDraft] = useState(exp.note ?? '')
  const noteDirty = noteDraft.trim() !== (exp.note ?? '').trim()

  return (
    <article className="hc-card">
      <div className="hc-card-head">
        <div className="hc-card-title-wrap">
          <div className="hc-meta-row">
            <span className="hc-badge hc-badge--reading">{exp.code} · {exp.weeks}</span>
            <span className="hc-badge hc-badge--verified">{exp.costLabel}</span>
          </div>
          <h4 className="hc-card-title">{exp.title}</h4>
        </div>
      </div>

      <div className="hc-rule-note">
        <strong>Option ·</strong> {exp.singleVariable}
      </div>
      <div className="hc-meta-text">
        <strong>Look for ·</strong> {exp.tests}
      </div>
      <div className="hc-meta-text">
        <strong>Limits ·</strong> {exp.falsifier}
      </div>

      <div className="hc-inline-row">
        <div className="hc-seg" role="group" aria-label={`Status for ${exp.code}`}>
          {EXP_STATUS_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="hc-seg-btn"
              data-active={exp.status === opt.value ? 'true' : 'false'}
              data-tone={opt.value}
              disabled={busy}
              onClick={() => { void onSaveStatus(exp.id, opt.value, noteDraft) }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="hc-inline-row">
        <input
          type="text"
          className="hc-input"
          aria-label={`Verdict note for ${exp.code}`}
          placeholder="Optional observation"
          maxLength={400}
          value={noteDraft}
          disabled={busy}
          onChange={(e) => { setNoteDraft(e.target.value) }}
        />
        {noteDirty ? (
          <button
            type="button"
            className="hc-btn hc-btn--primary"
            disabled={busy}
            onClick={() => { void onSaveStatus(exp.id, exp.status, noteDraft) }}
          >
            Save Note
          </button>
        ) : null}
      </div>
    </article>
  )
}

function DiagnosticCard({
  item,
  busy,
  onToggle,
}: {
  item: DiagnosticItem
  busy: boolean
  onToggle: (id: string, status: DiagStatus) => void
}) {
  return (
    <article
      className={item.status === 'skipped' || item.status === 'already_done' ? 'hc-card hc-card--dim' : 'hc-card'}
    >
      <div className="hc-card-head">
        <div className="hc-card-title-wrap">
          <div className="hc-meta-row">
            <span className={`hc-badge hc-badge--${item.tag}`}>{item.tag}</span>
            {item.outsideCap === true ? (
              <span className="hc-badge hc-badge--track">Outside ₹10k lab cap</span>
            ) : null}
            <span className="hc-meta-text">{item.source} · {item.checkedDate}</span>
          </div>
          <h4 className="hc-card-title">{hideRecords(item.name)}</h4>
        </div>
        <span className="hc-price">{formatInr(item.costInr)}</span>
      </div>

      <div className="hc-meta-text"><strong>Question ·</strong> {item.falsifies}</div>
      <div className="hc-rule-note"><strong>Before deciding ·</strong> {item.preAnalyticalRule}</div>

      <div className="hc-seg" role="group" aria-label={`Status for ${hideRecords(item.name)}`}>
        {DIAG_STATUS_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className="hc-seg-btn"
            data-active={item.status === opt.value ? 'true' : 'false'}
            data-tone={opt.value}
            disabled={busy}
            onClick={() => { onToggle(item.id, opt.value) }}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </article>
  )
}

function HealthCompassView({
  state,
  refresh,
}: {
  state: unknown
  refresh: TriggerPlan | undefined
}) {
  const trigger = useTriggerAction()
  const call = useCompassCall()

  const [tab, setTab] = useState<TabId>('protocol')
  const [trackFilter, setTrackFilter] = useState<'all' | Track>('all')
  const [qFilter, setQFilter] = useState<'all' | 'pending' | 'answered'>('all')
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const [copiedMd, setCopiedMd] = useState(false)
  const [copiedLog, setCopiedLog] = useState(false)

  const [ciDate, setCiDate] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))
  const [drafts, setDrafts] = useState<Record<string, { base: string | null, edits: Record<string,string> }>>({})
  const [answers, setAnswers] = useState<Record<string, { base: string, value: string }>>({})

  // Review composer state
  const [reviewFormOpen, setReviewFormOpen] = useState(false)
  const [reviewFrom, setReviewFrom] = useState('rohan (human)')
  const [reviewTarget, setReviewTarget] = useState('')
  const [reviewSeverity, setReviewSeverity] = useState<Severity>('note')
  const [reviewNote, setReviewNote] = useState('')

  const doRefresh = (): void => {
    if (refresh !== undefined) void trigger('', undefined, refresh)
  }

  const parsed = StateSchema.safeParse(state)
  if (!parsed.success || !parsed.data.ready || (parsed.data.schemaVersion ?? 0) < 5) {
    return (
      <div className="hc-root" aria-busy="true" data-brne="health-compass-loading">
        <div className="hc-scroll">
          <strong className="hc-emergency">{EMERGENCY}</strong><span>Waiting for the revised plan…</span>
          <div className="brne-skeleton" />
        </div>
      </div>
    )
  }

  const data: CompassState = parsed.data

  async function runMutation(actionName: string, args: Record<string, unknown>): Promise<boolean> {
    setBusy(true)
    setError(undefined)
    const outcome = await call(actionName, args)
    setBusy(false)
    if (!outcome.ok) {
      doRefresh()
      setError(outcome.message)
      return false
    }
    doRefresh()
    return true
  }

  async function copyQuestionsMarkdown(): Promise<void> {
    const md = buildQuestionsMarkdown(data.questions)
    try {
      await navigator.clipboard.writeText(md)
      setCopiedMd(true)
    } catch {
      setError('Clipboard unavailable in this view — answers are safely persisted in widget state.')
    }
  }

  async function copyCheckInsMarkdown(): Promise<void> {
    const md = buildCheckInsMarkdown(data.checkIns)
    try {
      await navigator.clipboard.writeText(md)
      setCopiedLog(true)
    } catch {
      setError('Clipboard unavailable — check-ins are safely persisted in widget state.')
    }
  }

  const fields = [
    ['wakingDiscomfort','Discomfort on waking · 0–10','number'],
    ['bedtimeTightness','Bedtime pressure · 0–10','number'],
    ['burping','Burping severity · 0–10','number'],
    ['gasDropPts','Pressure before minus after wind or stool · −10 to 10','number'],
    ['stoolNote','Stool or duration of relief','text'],
    ['note','Anything else you noticed','text'],
    ['wakingWeightKg','Weight · kg','number'],
    ['coffeeCount','Coffees','number'],
    ['gumMg','Nicotine gum · mg total','number'],
    ['dinnerTime','Dinner time','text'],
    ['gym','Gym','choice'], ['chocolate','Chocolate','choice'],
    ['alcoholOrCannabis','Alcohol or cannabis · specify in notes if useful','choice'],
  ] as const
  const saved = data.checkIns.find(c => c.date === ciDate)
  const draft = drafts[ciDate]
  const currentRevision = saved?.loggedAt ?? null
  const stale = draft !== undefined && draft.base !== currentRevision
  function discardCheckIn(): void {
    setDrafts(prev => {
      const next = { ...prev }
      delete next[ciDate]
      return next
    })
  }
  async function submitCheckIn(): Promise<void> {
    if (!draft || stale || !ciDate) return
    const payload: Record<string, unknown> = { date: ciDate, expectedLoggedAt: draft.base }
    for (const [field,,kind] of fields) {
      const v = draft.edits[field]?.trim()
      if (v === undefined) continue
      if (kind === 'number' && v && !Number.isFinite(Number(v))) {
        setError('Enter a valid number or leave the field blank.')
        return
      }
      payload[field] = !v ? null : kind === 'number' ? Number(v) : kind === 'choice' ? v === 'true' : v
    }
    if (await runMutation('logCheckIn', payload)) {
      discardCheckIn()
      setCopiedLog(false)
    }
  }

  async function submitReview(): Promise<void> {
    const t = reviewTarget.trim()
    const n = reviewNote.trim()
    const f = reviewFrom.trim()
    if (t === '' || n.length < 5 || f === '') return
    const ok = await runMutation('addReview', {
      from: f,
      target: t,
      severity: reviewSeverity,
      note: n,
    })
    if (ok) {
      setReviewTarget('')
      setReviewNote('')
      setReviewFormOpen(false)
    }
  }

  const diagOver = data.diagnosticPlannedTotal > DIAG_CAP
  const diagRemaining = DIAG_CAP - data.diagnosticPlannedTotal
  const diagPct = Math.min(100, Math.round((data.diagnosticPlannedTotal / DIAG_CAP) * 100))

  const lifeOver = data.lifestylePlannedTotal > LIFESTYLE_CAP
  const lifeRemaining = LIFESTYLE_CAP - data.lifestylePlannedTotal
  const lifePct = Math.min(100, Math.round((data.lifestylePlannedTotal / LIFESTYLE_CAP) * 100))

  const qPct = data.totalQuestions === 0 ? 0 : Math.round((data.answeredCount / data.totalQuestions) * 100)
  const pendingCount = data.totalQuestions - data.answeredCount

  const filteredHypotheses = data.hypotheses.filter(
    (h) => trackFilter === 'all' || h.track === trackFilter,
  )
  const allExpanded = filteredHypotheses.length > 0 && filteredHypotheses.every((h) => expandedIds[h.id] === true)

  const filteredQuestions = data.questions.filter((q) => {
    const isAns = q.answer.trim().length > 0
    if (qFilter === 'pending') return !isAns
    if (qFilter === 'answered') return isAns
    return true
  })

  const consultDiags = data.diagnostics.filter((d) => d.outsideCap === true)
  const tier1Labs = data.diagnostics.filter((d) => d.outsideCap !== true && (d.stage === 'gate0' || d.stage === 'tier1'))
  const tier2Labs = data.diagnostics.filter((d) => d.outsideCap !== true && d.stage === 'tier2')

  function toggleExpandAll(): void {
    const next: Record<string, boolean> = {}
    if (!allExpanded) {
      for (const h of filteredHypotheses) next[h.id] = true
    }
    setExpandedIds(next)
  }

  return (
    <div className="hc-root" data-brne="health-compass">
      <div className="hc-top">
        <strong className="hc-emergency">{EMERGENCY}</strong>
        <div className="hc-kpi-bar">
          <button
            type="button"
            className="hc-kpi"
            onClick={() => { setTab('protocol') }}
          >
            <span className="hc-kpi-label">10-Day Plan (14–23 Dec)</span>
            <span className="hc-kpi-value">{data.protocolDoneCount}/{data.protocolTotalSteps} steps · {data.checkInCount}d logged</span>
            <span className="hc-kpi-sub">Arrange care · observe · review</span>
          </button>

          <button
            type="button"
            className="hc-kpi"
            data-alert={diagOver ? 'true' : 'false'}
            onClick={() => { setTab('diagnostics') }}
          >
            <span className="hc-kpi-label">Lab Cap (Consults Out)</span>
            <span className="hc-kpi-value">{formatInr(data.diagnosticPlannedTotal)} / ₹10k</span>
            <span className="hc-kpi-sub">
              {diagOver ? `Over by ${formatInr(-diagRemaining)}` : `Buffer ${formatInr(diagRemaining)} · +${formatInr(data.consultsPlannedTotal)} OPD`}
            </span>
          </button>

          <button
            type="button"
            className="hc-kpi"
            onClick={() => { setTab('questions') }}
          >
            <span className="hc-kpi-label">Ask Rohan Form</span>
            <span className="hc-kpi-value">{data.answeredCount} / {data.totalQuestions} answered</span>
            <span className="hc-kpi-sub">{pendingCount} open in shared queue</span>
          </button>

          <button
            type="button"
            className="hc-kpi"
            onClick={() => { setTab('safety') }}
          >
            <span className="hc-kpi-label">Safety & Audit</span>
            <span className="hc-kpi-value">When to seek care</span>
            <span className="hc-kpi-sub">{data.reviews.length} discussion notes</span>
          </button>
        </div>

        <nav className="hc-tabs" role="tablist" aria-label="Health Compass views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'protocol'}
            className="hc-tab"
            data-active={tab === 'protocol' ? 'true' : 'false'}
            onClick={() => { setTab('protocol') }}
          >
            10-Day Plan <span className="hc-tab-pill">{data.protocolDoneCount}/{data.protocolTotalSteps}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'hypotheses'}
            className="hc-tab"
            data-active={tab === 'hypotheses' ? 'true' : 'false'}
            onClick={() => { setTab('hypotheses') }}
          >
            Hypotheses <span className="hc-tab-pill">{data.hypotheses.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'diagnostics'}
            className="hc-tab"
            data-active={tab === 'diagnostics' ? 'true' : 'false'}
            onClick={() => { setTab('diagnostics') }}
          >
            ₹10k Labs
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'lifestyle'}
            className="hc-tab"
            data-active={tab === 'lifestyle' ? 'true' : 'false'}
            onClick={() => { setTab('lifestyle') }}
          >
            ₹5k Lifestyle
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'questions'}
            className="hc-tab"
            data-active={tab === 'questions' ? 'true' : 'false'}
            onClick={() => { setTab('questions') }}
          >
            Ask Rohan <span className="hc-tab-pill">{data.answeredCount}/{data.totalQuestions}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'safety'}
            className="hc-tab"
            data-active={tab === 'safety' ? 'true' : 'false'}
            onClick={() => { setTab('safety') }}
          >
            Audit & Safety
          </button>
        </nav>
      </div>

      <main key={tab} className="hc-scroll">
        {error !== undefined ? (
          <div className="hc-error" role="alert">{error}</div>
        ) : null}

        {tab === 'protocol' ? (
          <>
            <section className="hc-banner hc-banner--blue">
              <div className="hc-banner-head">
                <h3 className="hc-banner-title">10-Day Plan (14–23 Dec 2026)</h3>
                <span className="hc-badge hc-badge--verified">₹0 lifestyle cost required</span>
              </div>
              <span className="hc-meta-text">
                Arrange an in-person chest and breathing assessment promptly. Bring previous reports. Let the clinician decide which tests matter and when. Care comes first even if no days have been logged.
              </span>
            </section>

            <section className="hc-card" aria-label="Daily check-in Logger">
              <div className="hc-inline-row">
                <div>
                  <h3 className="hc-card-title">Daily check-in</h3>
                  <span className="hc-meta-text">One observation is enough. Leave unknowns blank. Save before closing.</span>
                </div>
                {data.checkIns.length > 0 ? (
                  <button type="button" className="hc-btn" onClick={() => { void copyCheckInsMarkdown() }}>
                    {copiedLog ? 'Copied saved log ✓' : 'Copy saved log'}
                  </button>
                ) : null}
              </div>

              <label className="hc-field">
                Date
                <input type="date" className="hc-input" value={ciDate} disabled={busy}
                  onChange={e => setCiDate(e.target.value)} />
              </label>
              <div className="hc-form-grid">
                {fields.map(([field, label, kind]) => {
                  const value = draft?.edits[field] ?? String(saved?.[field] ?? '')
                  function edit(value: string): void {
                    setDrafts(prev => ({
                      ...prev,
                      [ciDate]: {
                        base: draft ? draft.base : currentRevision,
                        edits: { ...prev[ciDate]?.edits, [field]: value },
                      },
                    }))
                  }
                  return <label className="hc-field" key={field}>
                    <span className="hc-field-label">{label}</span>
                    {kind === 'choice'
                      ? <select aria-label={label} className="hc-select" value={value} disabled={busy || !ciDate} onChange={e => edit(e.target.value)}>
                          <option value="">Unrecorded</option><option value="true">Yes</option><option value="false">No</option>
                        </select>
                      : <input type="text" inputMode={kind === 'number' ? 'decimal' : 'text'} className="hc-input"
                          value={value} disabled={busy || !ciDate} onChange={e => edit(e.target.value)} />}
                  </label>
                })}
              </div>
              <div className="hc-inline-row">
                <span aria-live="polite">
                  {stale ? 'This day changed elsewhere. Copy your edits, discard the draft and check the new version.'
                    : draft ? 'Unsaved edits. Clearing a field removes its saved value.'
                      : saved ? 'Saved' : 'No entry for this date'}
                </span>
                {draft && <button type="button" className="hc-btn" disabled={busy} onClick={discardCheckIn}>Discard draft</button>}
                <button type="button" className="hc-btn hc-btn--primary" disabled={busy || stale || !draft || !ciDate}
                  onClick={() => { void submitCheckIn() }}>Save this day</button>
              </div>
              {Object.keys(drafts).length > 0 && <span>Unsaved dates · {Object.keys(drafts).join(', ')}</span>}
              {data.checkIns.length > 0 ? (
                <div className="hc-log-list">
                  {data.checkIns.map((c) => (
                    <div key={c.date} className="hc-log-row">
                      <div className="hc-inline-row">
                        <strong>{c.date}</strong>
                        <div className="hc-log-metrics">
                          {c.wakingWeightKg !== undefined ? <span>Wt: <strong>{c.wakingWeightKg} kg</strong></span> : null}
                          {c.wakingDiscomfort !== undefined ? <span>Wake: <strong>{c.wakingDiscomfort}/10</strong></span> : null}
                          {c.bedtimeTightness !== undefined ? <span>Tight: <strong>{c.bedtimeTightness}/10</strong></span> : null}
                          {c.burping !== undefined ? <span>Burp: <strong>{c.burping}/10</strong></span> : null}
                          {c.gasDropPts !== undefined ? <span>Gas drop: <strong>{c.gasDropPts} pt</strong></span> : null}
                          {c.coffeeCount !== undefined ? <span>Coffee: <strong>{c.coffeeCount}</strong></span> : null}
                          {c.gumMg !== undefined ? <span>Gum: <strong>{c.gumMg}mg</strong></span> : null}
                          {c.gym !== undefined ? <span>Gym: <strong>{c.gym ? 'yes' : 'no'}</strong></span> : null}
                          <button type="button" className="hc-btn" onClick={() => { setCiDate(c.date) }}>
                            Edit
                          </button>
                        </div>
                      </div>
                      {(c.dinnerTime !== undefined || c.stoolNote !== undefined || c.note !== undefined || c.chocolate === true || c.alcoholOrCannabis === true) ? (
                        <span className="hc-meta-text">
                          {[
                            c.dinnerTime !== undefined ? `Dinner: ${c.dinnerTime}` : undefined,
                            c.stoolNote !== undefined ? `Stool: ${c.stoolNote}` : undefined,
                            c.chocolate === true ? 'Choc: yes' : undefined,
                            c.alcoholOrCannabis === true ? 'Alcohol or cannabis: yes' : undefined,
                            c.note,
                          ].filter((x) => x !== undefined).join(' · ')}
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </section>

            <div className="hc-section-head">
              <h3 className="hc-section-title">Days 1–10 ({data.protocolDoneCount}/{data.protocolTotalSteps} completed)</h3>
              <span className="hc-meta-text">Click to check off as you go</span>
            </div>

            <div className="hc-list">
              {data.protocolSteps.map((step) => (
                <article
                  key={step.id}
                  className={`hc-card ${step.done ? 'hc-step-card--done' : 'hc-step-card--open'}`}
                >
                  <div className="hc-card-head">
                    <label className="hc-check-row" style={{ flex: '1 1 auto', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        className="hc-checkbox"
                        checked={step.done}
                        disabled={busy}
                        onChange={(e) => {
                          void runMutation('toggleProtocolStep', { id: step.id, done: e.target.checked })
                        }}
                      />
                      <div className="hc-card-title-wrap">
                        <div className="hc-meta-row">
                          <span className="hc-badge hc-badge--reading">{step.daysLabel}</span>
                          <span className="hc-badge hc-badge--track">{step.costLabel}</span>
                          {step.done ? <span className="hc-badge hc-badge--verified">Done</span> : null}
                        </div>
                        <h4 className="hc-card-title">{step.title}</h4>
                      </div>
                    </label>
                  </div>
                  <span className="hc-meta-text">{step.details}</span>
                </article>
              ))}
            </div>

            <section className="hc-banner hc-banner--emerald">
              <h3 className="hc-banner-title">Day 10 · Review what changed</h3>
              <span className="hc-meta-text">
                Did burping, pressure and stool changes move together or separately? Leave gaps blank. Ten days and wearable readings cannot establish a cause or a rebound. Review unresolved symptoms and available results with your clinician.
              </span>
            </section>
          </>
        ) : null}

        {tab === 'hypotheses' ? (
          <>
            <section className="hc-banner hc-banner--emerald" aria-label="Verified Primary Records">
              <div className="hc-banner-head">
                <h3 className="hc-banner-title">Reports on file</h3>
                <span className="hc-badge hc-badge--verified">verified</span>
              </div>
              <div className="hc-record-grid">
                <div className="hc-record-card">
                  <strong>9 June 2026 · Abdominal CT</strong>
                  <p>No focal pancreatic lesion or widened duct was described. The report notes mild liver enlargement. You confirmed this was your only CT. The written report is on file.</p>
                </div>
                <div className="hc-record-card">
                  <strong>17 July 2026 · Blood and urine</strong>
                  <p>Urine red cells 15.40/hpf, vitamin D 48.58 nmol/L and B12 299 pg/mL. These results deserve review on their own.</p>
                </div>
              </div>
            </section>

            <div className="hc-rule-note">
              These are open questions. Several may overlap. Their order does not imply a diagnosis or probability.
            </div>

            <div className="hc-toolbar">
              <div className="hc-chips" role="group" aria-label="Filter hypotheses by track">
                <button
                  type="button"
                  className="hc-chip"
                  data-active={trackFilter === 'all' ? 'true' : 'false'}
                  onClick={() => { setTrackFilter('all') }}
                >
                  All questions ({data.hypotheses.length})
                </button>
                {(['modern', 'eastern', 'somatic'] as const).map((tr) => (
                  <button
                    key={tr}
                    type="button"
                    className="hc-chip"
                    data-active={trackFilter === tr ? 'true' : 'false'}
                    onClick={() => { setTrackFilter(tr) }}
                  >
                    {TRACK_LABELS[tr]} ({data.hypotheses.filter((h) => h.track === tr).length})
                  </button>
                ))}
              </div>
              <button type="button" className="hc-btn" onClick={toggleExpandAll}>
                {allExpanded ? 'Collapse all' : 'Expand all'}
              </button>
            </div>

            <div className="hc-list">
              {filteredHypotheses.map((h) => {
                const open = expandedIds[h.id] === true
                return (
                  <article key={h.id} className="hc-card">
                    <button
                      type="button"
                      className="hc-card-toggle"
                      aria-expanded={open}
                      onClick={() => {
                        setExpandedIds((prev) => ({ ...prev, [h.id]: !open }))
                      }}
                    >
                      <div className="hc-card-title-wrap">
                        <div className="hc-meta-row">
                          <span className="hc-badge hc-badge--track">{h.id}</span>
                          <span className={`hc-badge hc-badge--${h.tag}`}>{h.tag}</span>
                          <span className="hc-badge hc-badge--track">{TRACK_LABELS[h.track]}</span>
                          <span className="hc-meta-text"><strong>{h.confidence}</strong></span>
                        </div>
                        <h4 className="hc-card-title">{h.title}</h4>
                        <span className="hc-meta-text">{h.layers}</span>
                      </div>
                      <span className="hc-chevron" data-open={open ? 'true' : 'false'} aria-hidden="true">▾</span>
                    </button>

                    {open ? (
                      <div className="hc-detail-grid">
                        <div className="hc-detail-box hc-detail-box--for">
                          <span className="hc-detail-label">Why consider it</span>
                          <span>{h.evidenceFor}</span>
                        </div>
                        <div className="hc-detail-box hc-detail-box--against">
                          <span className="hc-detail-label">Limits</span>
                          <span>{h.evidenceAgainst}</span>
                        </div>
                        <div className="hc-detail-box hc-detail-box--falsifier">
                          <span className="hc-detail-label">What to check</span>
                          <span>{h.falsifier}</span>
                        </div>
                        <div className="hc-detail-box hc-detail-box--consensus">
                          <span className="hc-detail-label">Discussion</span>
                          <span>{h.consensus}</span>
                        </div>
                      </div>
                    ) : null}
                  </article>
                )
              })}
            </div>
          </>
        ) : null}

        {tab === 'diagnostics' ? (
          <>
            <div className="hc-budget-sticky">
              <div className="hc-budget-row">
                <div>
                  <span className={diagOver ? 'hc-budget-num hc-budget-num--over' : 'hc-budget-num'}>
                    {formatInr(data.diagnosticPlannedTotal)}
                  </span>
                  <span className="hc-meta-text"> / ₹10,000 INR Lab Cap (consults outside per q10)</span>
                </div>
                <span className="hc-meta-text">
                  {diagOver
                    ? `OVER LAB CAP by ${formatInr(-diagRemaining)} — toggle an item to Conditional or Skip`
                    : `Buffer: ${formatInr(diagRemaining)} · Conditional labs: ${formatInr(data.diagnosticConditionalTotal)}`}
                </span>
              </div>
              <div className="hc-bar-track">
                <div
                  className={diagOver ? 'hc-bar-fill hc-bar-fill--over' : 'hc-bar-fill'}
                  style={{ width: `${String(diagPct)}%` }}
                />
              </div>
            </div>

            <section className="hc-banner hc-banner--emerald">
              <div className="hc-banner-head">
                <h3 className="hc-banner-title">Check the total before booking</h3>
              </div>
              <span className="hc-meta-text">
                Only items marked Planned count here. Fees are estimates. Subtract anything already spent from your available budget, and check collection and procedure fees. If a priority referral would take you over the cap, ask which optional tests can wait. Never delay urgent care for the budget.
              </span>
            </section>

            <section className="hc-banner hc-banner--blue">
              <div className="hc-banner-head">
                <h3 className="hc-banner-title">Outside ₹10k Lab Cap (Per Rohan q10 · Planned: {formatInr(data.consultsPlannedTotal)})</h3>
                <span className="hc-badge hc-badge--reported">Est. OPD fees</span>
              </div>
              <div className="hc-list">
                {consultDiags.map((item) => (
                  <DiagnosticCard
                    key={item.id}
                    item={item}
                    busy={busy}
                    onToggle={(id, status) => { void runMutation('toggleDiagnostic', { id, status }) }}
                  />
                ))}
              </div>
            </section>

            <div className="hc-section-head">
              <h3 className="hc-section-title">Reports and tests to discuss</h3>
              <span className="hc-meta-text">Check existing reports first</span>
            </div>

            <div className="hc-list">
              {tier1Labs.map((item) => (
                <DiagnosticCard
                  key={item.id}
                  item={item}
                  busy={busy}
                  onToggle={(id, status) => { void runMutation('toggleDiagnostic', { id, status }) }}
                />
              ))}
            </div>

            <div className="hc-section-head">
              <h3 className="hc-section-title">Other options</h3>
              <span className="hc-meta-text">Only if they would change care</span>
            </div>

            <div className="hc-list">
              {tier2Labs.map((item) => (
                <DiagnosticCard
                  key={item.id}
                  item={item}
                  busy={busy}
                  onToggle={(id, status) => { void runMutation('toggleDiagnostic', { id, status }) }}
                />
              ))}
            </div>

            <section className="hc-banner hc-banner--amber">
              <h3 className="hc-banner-title">What to revisit</h3>
              <span className="hc-meta-text">Review July’s vitamin D and B12 results with your clinician. Bring supplement labels and say when you last took each one.</span>
            </section>
          </>
        ) : null}

        {tab === 'lifestyle' ? (
          <>
            <div className="hc-budget-sticky">
              <div className="hc-budget-row">
                <div>
                  <span className="hc-badge hc-badge--verified" style={{ marginRight: '6px' }}>Optional</span>
                  <span className={lifeOver ? 'hc-budget-num hc-budget-num--over' : 'hc-budget-num'}>
                    {formatInr(data.lifestylePlannedTotal)}
                  </span>
                  <span className="hc-meta-text"> / ₹5,000 lifestyle allowance</span>
                </div>
                <span className="hc-meta-text">
                  {lifeOver ? `OVER BUDGET by ${formatInr(-lifeRemaining)}` : `Buffer: ${formatInr(lifeRemaining)}`}
                </span>
              </div>
              <div className="hc-bar-track">
                <div
                  className={lifeOver ? 'hc-bar-fill hc-bar-fill--over' : 'hc-bar-fill hc-bar-fill--emerald'}
                  style={{ width: `${String(lifePct)}%` }}
                />
              </div>
            </div>

            <section className="hc-banner hc-banner--amber">
              <h3 className="hc-banner-title">No purchase needed during the ten days</h3>
              <span className="hc-meta-text">
                Bring your existing routine to a registered vaidya alongside medical care. Before spending, agree on the goal and when to stop. These allowances share one ₹5,000 cap with any other plan.
              </span>
            </section>
            <h3 className="hc-section-title">Optional next steps after review</h3>
            <span className="hc-meta-text">Choose at most one change. Record comfort separately from pressure. A change in either cannot identify the cause.</span>
            <div className="hc-list">
              {data.experiments.map((exp) => (
                <ExperimentCard
                  key={exp.id}
                  exp={exp}
                  busy={busy}
                  onSaveStatus={(id, status, note) =>
                    runMutation('setExperimentStatus', {
                      id,
                      status,
                      ...(note !== undefined ? { note } : {}),
                    })
                  }
                />
              ))}
            </div>

            <div className="hc-section-head">
              <h3 className="hc-section-title">Lifestyle allowances</h3>
              <span className="hc-meta-text">Select only what you need</span>
            </div>

            <div className="hc-list">
              {data.lifestyle.map((item) => (
                <article key={item.id} className={item.enabled ? 'hc-card' : 'hc-card hc-card--dim'}>
                  <div className="hc-card-head">
                    <label className="hc-check-row" style={{ flex: '1 1 auto', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        className="hc-checkbox"
                        checked={item.enabled}
                        disabled={busy}
                        onChange={(e) => {
                          void runMutation('toggleLifestyle', { id: item.id, enabled: e.target.checked })
                        }}
                      />
                      <div className="hc-card-title-wrap">
                        <div className="hc-meta-row">
                          <span className={`hc-badge ${item.priceType === 'verified_portal' ? 'hc-badge--verified' : 'hc-badge--reported'}`}>
                            {item.priceType === 'verified_portal' ? 'Verified portal' : 'Clinic / retail est.'}
                          </span>
                          <span className="hc-meta-text">{item.source} · {item.checkedDate}</span>
                        </div>
                        <h4 className="hc-card-title">{hideRecords(item.name)}</h4>
                      </div>
                    </label>
                    <span className="hc-price">{formatInr(item.costInr)}</span>
                  </div>
                  <div className="hc-rule-note">
                    <strong>Use and limits ·</strong> {item.purposeAndSafetyGate}
                  </div>
                </article>
              ))}
            </div>

            <section className="hc-banner hc-banner--amber">
              <h3 className="hc-banner-title">Keep any balance available</h3>
              <span className="hc-meta-text">There is no need to add supplements, oils or treatment packages to complete this plan.</span>
            </section>
          </>
        ) : null}

        {tab === 'questions' ? (
          <>
            <div className="hc-budget-sticky">
              <div className="hc-budget-row">
                <div>
                  <span className="hc-budget-num">
                    {data.answeredCount} / {data.totalQuestions} answered
                  </span>
                  <span className="hc-meta-text"> · Shared with the Council</span>
                </div>
                <button
                  type="button"
                  className="hc-btn"
                  onClick={() => { void copyQuestionsMarkdown() }}
                >
                  {copiedMd ? 'Copied Markdown ✓' : 'Copy saved answers'}
                </button>
              </div>
              <div className="hc-bar-track">
                <div
                  className="hc-bar-fill hc-bar-fill--emerald"
                  style={{ width: `${String(qPct)}%` }}
                />
              </div>
            </div>

            <div className="hc-rule-note">
              Answers save individually. Unsaved drafts stay as you switch tabs here, but may be lost if you close or reload. Skip any question that would require provoking a symptom.
            </div>

            <div className="hc-toolbar">
              <div className="hc-chips" role="group" aria-label="Filter questions">
                <button
                  type="button"
                  className="hc-chip"
                  data-active={qFilter === 'all' ? 'true' : 'false'}
                  onClick={() => { setQFilter('all') }}
                >
                  All ({data.totalQuestions})
                </button>
                <button
                  type="button"
                  className="hc-chip"
                  data-active={qFilter === 'pending' ? 'true' : 'false'}
                  onClick={() => { setQFilter('pending') }}
                >
                  Pending ({pendingCount})
                </button>
                <button
                  type="button"
                  className="hc-chip"
                  data-active={qFilter === 'answered' ? 'true' : 'false'}
                  onClick={() => { setQFilter('answered') }}
                >
                  Answered ({data.answeredCount})
                </button>
              </div>
              <span className="hc-meta-text">Persisted live for Gemini, Claude &amp; Codex</span>
            </div>

            <div className="hc-list">
              {filteredQuestions.map((q) => (
                <QuestionCard
                  key={q.id}
                  item={q}
                  busy={busy}
                  edit={answers[q.id]}
                  onEdit={edit => setAnswers(prev => {
                    const next = { ...prev }
                    if (edit) next[q.id] = edit
                    else delete next[q.id]
                    return next
                  })}
                  onSave={(id, answer, expectedAnswer) => {
                    setCopiedMd(false)
                    return runMutation('answerQuestion', { id, answer, expectedAnswer })
                  }}
                />
              ))}
            </div>
          </>
        ) : null}

        {tab === 'safety' ? (
          <>
            <section className="hc-banner hc-banner--red">
              <h3 className="hc-banner-title">When to seek care</h3>
              <span>Severe abdominal pain, vomiting blood, black tarry stool or inability to urinate also need emergency assessment. Seek same-day care for breathing worse than usual, visible blood in urine, persistent vomiting, fever with flank pain or yellowing of the eyes.</span>
            </section>
            <div className="hc-gate-grid">
              {SAFETY_GATES.map(([title, body]) => (
                <article key={title} className="hc-gate-card">
                  <strong>{title}</strong>
                  <span className="hc-meta-text">{body}</span>
                </article>
              ))}
            </div>
            <section className="hc-banner hc-banner--amber">
              <strong>Discussion history only</strong>
              <span>The safety revision above supersedes older advice, rankings, costs and self-tests below. Earlier notes may contain errors. Author names are self-reported.</span>
            </section>
            <div className="hc-section-head">
              <h3 className="hc-section-title">Discussion history ({data.reviews.length})</h3>
              <button
                type="button"
                className="hc-btn"
                onClick={() => { setReviewFormOpen((open) => !open) }}
              >
                {reviewFormOpen ? 'Close' : '+ Add Audit Note'}
              </button>
            </div>

            {reviewFormOpen ? (
              <section className="hc-card" aria-label="Add audit review note">
                <div className="hc-record-grid">
                  <input
                    type="text"
                    className="hc-input"
                    aria-label="Reviewer"
                    placeholder="From (e.g. rohan, claude, codex, gemini)"
                    value={reviewFrom}
                    disabled={busy}
                    onChange={(e) => { setReviewFrom(e.target.value) }}
                  />
                  <select
                    className="hc-select"
                    aria-label="Severity"
                    value={reviewSeverity}
                    disabled={busy}
                    onChange={(e) => { setReviewSeverity(e.target.value as Severity) }}
                  >
                    <option value="note">Note</option>
                    <option value="minor">Minor</option>
                    <option value="major">Major</option>
                    <option value="blocker">Blocker</option>
                  </select>
                </div>
                <input
                  type="text"
                  className="hc-input"
                  aria-label="Target"
                  placeholder="Target (e.g. H3a, Diagnostics, Protocol)"
                  value={reviewTarget}
                  disabled={busy}
                  onChange={(e) => { setReviewTarget(e.target.value) }}
                />
                <textarea
                  className="hc-textarea"
                  aria-label="Audit note"
                  placeholder="Write factual audit catch, correction, or review note…"
                  value={reviewNote}
                  disabled={busy}
                  onChange={(e) => { setReviewNote(e.target.value) }}
                />
                <div className="hc-inline-row">
                  <span className="hc-meta-text">Live-shared across all providers via addReview</span>
                  <button
                    type="button"
                    className="hc-btn hc-btn--primary"
                    disabled={busy || reviewTarget.trim() === '' || reviewNote.trim().length < 5}
                    onClick={() => { void submitReview() }}
                  >
                    Post Note
                  </button>
                </div>
              </section>
            ) : null}

            <details><summary>Show earlier notes and corrections</summary><div className="hc-list">
              {data.reviews.map((rev) => (
                <article key={rev.id} className="hc-card">
                  <div className="hc-meta-row">
                    <span className={`hc-badge hc-badge--${rev.severity}`}>{rev.severity}</span>
                    <span className="hc-badge hc-badge--provider">{rev.from}</span>
                    <span className="hc-meta-text"><strong>{hideRecords(rev.target)}</strong></span>
                  </div>
                  <span style={{ fontSize: '12px' }}>{hideRecords(rev.note)}</span>
                </article>
              ))}
            </div></details>
          </>
        ) : null}
      </main>
    </div>
  )
}

const HealthCompassBoard = defineComponent({
  name: 'HealthCompassBoard',
  description: 'Interactive multi-tab Health Compass dashboard with 10-Day Plan and check-in logger.',
  props: z.object({
    state: z.unknown(),
    refresh: action().optional(),
  }),
  component: ({ props }) => (
    <HealthCompassView
      state={props.state}
      refresh={props.refresh as TriggerPlan | undefined}
    />
  ),
})

export const library = createLibrary({
  root: 'HealthCompassBoard',
  components: [HealthCompassBoard],
})
