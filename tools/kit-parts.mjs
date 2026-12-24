#!/usr/bin/env node
import { cpSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { LIBRARY, PAGE_CATALOG, writePageWidget } from './fixtures/page-widget.mjs'
import { appKit, gateTools } from './fixtures/page-gates.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const SLUG = 'kit-parts'
const work = realpathSync(await mkdtemp(join(tmpdir(), 'berberine-kit-parts-')))
let failed = 0

function check(name, ok, detail = '') {
  if (!ok) failed += 1
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || detail === '' ? '' : `: ${String(detail).slice(0, 3000)}`}`)
}

const PARTS = `import { useState } from 'react'
import { useCall } from '@berberine/widget-kit'
import { Avatar } from '@berberine/shell/ui/avatar.tsx'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { ChipGroup } from '@berberine/shell/ui/chip-group.tsx'
import { ClampedText } from '@berberine/shell/ui/clamped-text.tsx'
import { ClosableTabs } from '@berberine/shell/ui/closable-tabs.tsx'
import { CodeEditor } from '@berberine/shell/ui/code-editor.tsx'
import { Collapsible } from '@berberine/shell/ui/collapsible.tsx'
import { Composer } from '@berberine/shell/ui/composer.tsx'
import { ConfirmButton } from '@berberine/shell/ui/confirm-button.tsx'
import { CopyButton } from '@berberine/shell/ui/copy-button.tsx'
import { DatePicker } from '@berberine/shell/ui/date-picker.tsx'
import { Empty } from '@berberine/shell/ui/empty.tsx'
import { Bot, Trash2 } from '@berberine/shell/ui/icons.tsx'
import { ImageUpload, type UploadedImage } from '@berberine/shell/ui/image-upload.tsx'
import { KeyValue } from '@berberine/shell/ui/key-value.tsx'
import { List, ListRow } from '@berberine/shell/ui/list.tsx'
import { Message } from '@berberine/shell/ui/message.tsx'
import { NumberInput } from '@berberine/shell/ui/number-input.tsx'
import { Page } from '@berberine/shell/ui/page.tsx'
import { PlayerBar } from '@berberine/shell/ui/player-bar.tsx'
import { PrevNext } from '@berberine/shell/ui/prev-next.tsx'
import { SegmentedControl } from '@berberine/shell/ui/segmented-control.tsx'
import { Skeleton, SkeletonShape } from '@berberine/shell/ui/skeleton.tsx'
import { SplitView } from '@berberine/shell/ui/split-view.tsx'
import { Stage } from '@berberine/shell/ui/stage.tsx'
import { Stat } from '@berberine/shell/ui/stat.tsx'
import { StatusDot } from '@berberine/shell/ui/status-dot.tsx'
import { StatusLine } from '@berberine/shell/ui/status-line.tsx'
import { Text } from '@berberine/shell/ui/text.tsx'
import { Textarea } from '@berberine/shell/ui/textarea.tsx'
import { TimeText } from '@berberine/shell/ui/time-text.tsx'
import { Toggle } from '@berberine/shell/ui/toggle.tsx'
import { Toolbar, ToolbarSeparator } from '@berberine/shell/ui/toolbar.tsx'
import { Tooltip } from '@berberine/shell/ui/tooltip.tsx'

type View = 'list' | 'board'

function Records({ since }: { since: number }) {
  const [open, setOpen] = useState<string | null>(null)
  const [ended, setEnded] = useState(false)
  return (
    <>
      <Text heading={2}>Today</Text>
      <Text size="xs" muted>Two things wait.</Text>
      <Stat size="hero" label="Steps" value={8412} unit="steps" change="+340" changeTone="success" note={<>since <TimeText kind="clock" value={since} /></>} />
      <KeyValue items={[{ label: 'Owner', value: 'Ada' }, { label: 'State', value: <Badge variant="warning">Waits</Badge> }, { label: 'Due', value: open && 'Friday' }]} />
      <List label="Tickets">
        {['One', 'Two'].map((title) => (
          <ListRow
            key={title}
            title={title}
            note={<TimeText value={new Date(since)} />}
            leading={<StatusDot label={ended ? 'Done' : 'Running'} tone={ended ? 'success' : 'default'} pulse={!ended} />}
            trailing={<Button size="icon-xs" variant="ghost" aria-label={'Delete ' + title}><Trash2 /></Button>}
            selected={title === open}
            onPress={() => { setOpen(title) }}
            wrap
          />
        ))}
      </List>
      <Avatar name="Ada Lovelace" size="lg" />
      <Message author="Opus" avatar={{ mark: <Bot /> }} time="2026-12-17T09:30:00Z" quote={{ author: 'Ada', text: 'Is it ready?' }} actions={<CopyButton text="Yes" variant="ghost" />}>
        <ClampedText text="Yes, it is ready." lines={2} />
      </Message>
      <TimeText kind="countdown" value={since + 60_000} onEnd={() => { setEnded(true) }} />
    </>
  )
}

/** A line that turns until the Stage stops it. */
function turning(context: CanvasRenderingContext2D, { width, height }: { width: number; height: number }) {
  let angle = 0
  let frame = 0
  const step = () => {
    angle += 0.02
    context.clearRect(0, 0, width, height)
    context.strokeStyle = getComputedStyle(context.canvas).getPropertyValue('--primary')
    context.beginPath()
    context.moveTo(width / 2, height / 2)
    context.lineTo(width / 2 + Math.cos(angle) * 40, height / 2 + Math.sin(angle) * 40)
    context.stroke()
    frame = requestAnimationFrame(step)
  }
  step()
  return () => { cancelAnimationFrame(frame) }
}

function Media() {
  const [code, setCode] = useState('const one = 1\\n')
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [speed, setSpeed] = useState(1)
  return (
    <>
      <CodeEditor label="Code of one.ts" language="one.ts" value={code} onValueChange={setCode} wrap line={1} className="h-40" />
      <Stage label="A turning line" draw={turning} topRight={<Button size="icon-sm" variant="outline" aria-label="Stop"><Trash2 /></Button>} bottomLeft="Drag to turn" className="h-40" />
      <Stage label="Two bars" className="h-20"><svg viewBox="0 0 20 10"><rect width="8" height="10" /><rect x="10" width="8" height="6" /></svg></Stage>
      <Stage label="A scene" className="h-20">{({ width, height, ratio }) => <canvas width={width * ratio} height={height * ratio} />}</Stage>
      <PlayerBar label="Morning news" playing={playing} onPlayingChange={setPlaying} position={position} duration={Number.NaN} onSeek={setPosition} speed={speed} onSpeedChange={setSpeed} waiting={playing} />
    </>
  )
}

export function Parts() {
  const [view, setView] = useState<View>('list')
  const [topics, setTopics] = useState<string[]>([])
  const [text, setText] = useState('')
  const [pinned, setPinned] = useState(false)
  const [weight, setWeight] = useState<number | null>(72)
  const [due, setDue] = useState<string | null>(null)
  const [days, setDays] = useState<[start: string, end: string] | null>(['2026-10-12', '2026-10-20'])
  const [files, setFiles] = useState([{ value: 'notes/plan.md', label: 'plan.md', hint: 'notes/plan.md' }, { value: 'todo.txt', label: 'todo.txt' }])
  const [file, setFile] = useState<string | null>('todo.txt')
  const [move, setMove] = useState(3)
  const [images, setImages] = useState<UploadedImage[]>([])
  const call = useCall()
  const bar = (
    <ClosableTabs
      label="Open files"
      tabs={files}
      value={file}
      onValueChange={setFile}
      onClose={(value, next) => { setFiles(files.filter((one) => one.value !== value)); setFile(next) }}
      onAdd={() => { setFiles([...files, { value: 'new.md', label: 'new.md' }]); setFile('new.md') }}
      onRename={(value, label) => { setFiles(files.map((one) => (one.value === value ? { ...one, label } : one))) }}
      onMove={(value, index) => { setFiles(files.filter((one) => one.value !== value).toSpliced(index, 0, ...files.filter((one) => one.value === value))) }}
    />
  )
  const side = files.length === 0
    ? <Empty icon={<Trash2 />} title="No files" hint="Open a file first." action={<Button size="sm">Open</Button>} />
    : <Skeleton label="Loading the history"><SkeletonShape kind="mark" /><SkeletonShape className="w-2/3" /></Skeleton>
  return (
    <Page flush top={bar} bottom={<StatusLine text={pinned ? 'Saved' : ''} />}>
    <SplitView label="History" side={side}>
    <div className="flex flex-col gap-2">
      <PrevNext label="Move" position={String(move)} onPrevious={move > 1 ? () => { setMove(move - 1) } : undefined} onNext={() => { setMove(move + 1) }} onNow={() => { setMove(9) }} atNow={move === 9} />
      <SegmentedControl label="View" options={[{ value: 'list', label: 'List' }, { value: 'board', label: 'Board' }]} value={view} onValueChange={setView} />
      <ChipGroup label="Topics" options={[{ value: 'kit', label: 'Kit', count: 2 }]} value={topics} onValueChange={setTopics} />
      <Collapsible title="Write" note={view}>
        <Textarea label="Message" value={text} onValueChange={setText} onSubmit={() => { setText('') }} />
      </Collapsible>
      <Toolbar label="Note">
        <Toggle label="Pin" pressed={pinned} onPressedChange={setPinned} />
        <Tooltip text="Delete" shortcut="mod+backspace"><Button size="icon"><Trash2 /></Button></Tooltip>
        <ToolbarSeparator />
        <CopyButton text={() => text} />
        <ConfirmButton label="Clear" onConfirm={() => { setText('') }} />
      </Toolbar>
      <Composer label="Reply" value={text} onValueChange={setText} onSend={(sent) => call('reply', { text: sent })} quote={pinned ? 'A message' : undefined} onQuoteRemove={() => { setPinned(false) }} />
      <ImageUpload label="Photos" value={images} onValueChange={setImages} max={2} />
      <NumberInput label="Weight" value={weight} onValueChange={setWeight} min={0} max={300} step={0.5} unit="kg" />
      <DatePicker label="Due date" value={due} onValueChange={setDue} min="2026-01-01" />
      <DatePicker label="Days" range value={days} onValueChange={setDays} />
      <Records since={Date.parse('2026-12-17T09:00:00Z')} />
      <Media />
    </div>
    </SplitView>
    </Page>
  )
}
`

try {
  const { runPageGates } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/index.js')).href)
  const plain = `<p className="text-xs" data-brne="note">{props.text}</p>`
  if (!LIBRARY.includes(plain)) throw new Error('the Note of tools/fixtures/page-widget.mjs changed')
  const gates = async (slug, files) => {
    const outcome = await runPageGates(
      writePageWidget(join(work, slug), slug, files),
      { slug, program: '', catalog: PAGE_CATALOG, answers: {} },
      gateTools(),
      () => Promise.resolve({ ok: true, diagnostics: [], warnings: [] }),
      { slugDir: join(work, 'profile', slug), stagingRoot: join(work, 'profile', '.page-staging') },
      appKit(),
    )
    return { outcome, open: outcome.gates.filter((gate) => !gate.ok || (gate.warnings?.length ?? 0) > 0) }
  }
  const { outcome, open } = await gates(SLUG, {
    'page/parts.tsx': PARTS,
    'page/library.tsx': `import { Parts } from './parts.tsx'\n${LIBRARY.replace(plain, `<div data-brne="note">{props.text}<Parts /></div>`)}`,
  })
  check('a page with each component passes the page gates with no warning', open.length === 0 && outcome.build !== undefined, JSON.stringify(open))
  if (outcome.build !== undefined) {
    const built = join(work, 'profile', SLUG, outcome.build.name)
    const code = readdirSync(built, { recursive: true }).filter((file) => String(file).endsWith('.js')).map((file) => readFileSync(join(built, String(file)), 'utf8')).join('\n')
    check('the build holds the icon trash-2, and not the icon music', /["'`]trash-2["'`]/u.test(code) && !/["'`]music["'`]/u.test(code), `${String(code.length)} characters`)
  }
  const { createGuideText } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/types/create-guide.js')).href)
  const guide = createGuideText(readFileSync(join(ROOT, 'berberine/mcp/widget/widget.d.ts'), 'utf8'), [], true)
  const example = /## Example: page\/library.tsx\n\n```tsx\n([\s\S]*?)\n```/u.exec(guide)?.[1] ?? ''
  const child = readFileSync(join(ROOT, 'berberine/mcp/widget/template/page/child.tsx'), 'utf8').replaceAll('__SLUG__', 'kit-guide')
  const shown = await gates('kit-guide', { 'page/child.tsx': child, 'page/library.tsx': example })
  check('the example of the guide uses two parts of the kit, and passes the page gates with no warning', (example.match(/@berberine\/shell\/ui\//gu) ?? []).length >= 2 && shown.open.length === 0 && shown.outcome.build !== undefined, JSON.stringify(shown.open))
  const template = await gates('kit-template', {
    'page/child.tsx': child.replaceAll('kit-guide', 'kit-template'),
    'page/library.tsx': readFileSync(join(ROOT, 'berberine/mcp/widget/template/page/library.tsx'), 'utf8'),
  })
  const templateLibrary = readFileSync(join(ROOT, 'berberine/mcp/widget/template/page/library.tsx'), 'utf8')
  check('the example library of the template uses two parts of the kit, and passes the page gates with no warning', (templateLibrary.match(/@berberine\/shell\/ui\//gu) ?? []).length >= 2 && template.open.length === 0 && template.outcome.build !== undefined, JSON.stringify(template.open))
  const { runGates } = await import(pathToFileURL(join(ROOT, 'berberine/mcp/lib/types/creation.js')).href)
  const recipe = join(work, 'recipe')
  cpSync(join(ROOT, 'berberine/mcp/widget/template/page'), join(recipe, 'page'), { recursive: true })
  cpSync(join(ROOT, 'berberine/mcp/widget/recipes/image-upload'), recipe, { recursive: true })
  const recipeChild = join(recipe, 'page/child.tsx')
  writeFileSync(recipeChild, readFileSync(recipeChild, 'utf8').replaceAll('__SLUG__', 'my-images'))
  const kept = await runGates(recipe, { slugDir: (slug) => join(work, 'profile', slug), stagingRoot: join(work, 'profile', '.page-staging') }, () => Promise.resolve({ ok: true, diagnostics: [], warnings: [] }), () => ({ folders: () => Promise.resolve(appKit()) }))
  const keptOpen = kept.gates.filter((gate) => !gate.ok || gate.warnings.some((line) => !line.includes('args schema refuses {}')))
  check('the recipe of ImageUpload passes the host gates and the page gates, and the only warnings name its two actions with args', keptOpen.length === 0 && kept.widget?.slug === 'my-images' && kept.page !== undefined, JSON.stringify(keptOpen))
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack ?? error.message : String(error))
}
if (failed === 0) rmSync(work, { recursive: true, force: true })
console.log(failed === 0 ? 'kit-parts: pass' : `kit-parts: ${String(failed)} failed (work ${work})`)
process.exit(failed === 0 ? 0 : 1)
