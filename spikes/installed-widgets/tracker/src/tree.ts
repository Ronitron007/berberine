/**
 * The tree of the tracker (`tracker.tree`): a pure function of the docs, the PRs, the events, and the time. It puts each
 * PR and each chat in its place (`tracker.chats.join`), gives each node its state (`tracker.states`) and its plain
 * sentences (`tracker.summary`), and rolls the units up into each facet and the root.
 * @module
 */
import { basename, relative, isAbsolute } from 'node:path'
import type {
  AppSession, BoardActivity, BoardPost, ChatEvent, ChatStatus, ChatTool, DocsModel, Issue, MapPart, MapSpec, NodeAction, NodeState, PlanDoc, PullRequest, Rollup, SpecDoc,
  TrackerChat, TrackerLink, TrackerNode, UnitRow,
} from './model'

const HOUR = 3_600_000
/** A chat with an event in this time makes its node active (`tracker.states`). */
export const ACTIVE_MS = 24 * HOUR
/** The tree keeps the chats with an event in this time: the 7 days that the events file keeps (`tracker.collector`). */
export const KEEP_CHAT_MS = 7 * 24 * HOUR

/**
 * The notification types of Claude Code that wait for the operator: a permission prompt and a question dialog. An
 * `idle_prompt` comes 60 s after each turn that ends, so it does not count.
 */
const WAITING_NOTIFICATIONS = new Set(['permission_prompt', 'elicitation_dialog'])

const NO_SUMMARY = 'No summary'
const ROOT_NAME = 'berberine'

/** The icon of each tool (`tracker.page`). */
const TOOL_ICON: Record<ChatTool, string> = { claude: 'asterisk', cursor: 'mouse-pointer-2', codex: 'terminal', gemini: 'sparkles', grok: 'bot', human: 'user' }
const TOOL_NAME: Record<ChatTool, string> = { claude: 'Claude Code', cursor: 'Cursor', codex: 'Codex', gemini: 'Gemini', grok: 'Grok', human: 'Human' }

/**
 * Make a name plain (`tracker.chats.join` step 2): remove `rohan/`, `cursor/`, or `codex/` at the start, then a last
 * part after `-` of 4 or more letters and digits (such as `-a601`, `-7977`, or `-first`), then each `-`, `_`, and `.`.
 */
export function plainName(name: string): string {
  return name.toLowerCase()
    .replace(/^(?:rohan|cursor|codex)\//, '')
    .replace(/-[a-z0-9]{4,}$/, '')
    .replace(/[-_.]/g, '')
}

/** The name that starts a PR title, such as `ui_sdk.controls` in `ui_sdk.controls: Combobox ...`. */
export function titleName(title: string): string | undefined {
  return /^\s*([A-Za-z0-9_.-]+)\s*:/.exec(title)?.[1]
}

/** The tool of a chat link. */
export function linkTool(link: string): ChatTool {
  if (/cursor\.com|^cursor:/i.test(link)) return 'cursor'
  if (/chatgpt\.com|openai\.com|^codex:/i.test(link)) return 'codex'
  return 'claude'
}

/** The inputs of one build of the tree. */
export interface TreeInput {
  /** The folder of `tracker.repo`. A chat outside it is not a chat of this repository. */
  repo: string
  docs: DocsModel | undefined
  prs: readonly PullRequest[]
  /** The GitHub issues (source `issues`). */
  issues?: readonly Issue[]
  events: readonly ChatEvent[]
  /** The sessions of the Claude desktop app (source `sessions`). */
  sessions?: readonly AppSession[]
  /** The posts of Berberine's Message Board widget (source `board`), read-only. */
  board?: readonly BoardPost[]
  /** The chats that the operator dismissed from needs you, with the time of their last event then. */
  dismissed?: Readonly<Record<string, number>>
  /** The map can be written: the map came from the local map file. Only then a spec gets Mark done, Defer, and Drop. */
  mapWritable?: boolean
  now: number
}

/** The result of one build. */
export interface TreeOutput {
  root: TrackerNode
  chats: TrackerChat[]
  chip: string
  boardActivity?: BoardActivity[]
}

/** A chat folder in the repository folder, or in a folder below it (a worktree). */
function inRepo(repo: string, cwd: string | undefined): boolean {
  if (cwd === undefined) return false
  const path = relative(repo, cwd)
  return path === '' || (!path.startsWith('..') && !isAbsolute(path))
}

/** The chats of the Claude Code hook (`tracker.chats.claude`), from the events of each session. */
export function claudeChats(events: readonly ChatEvent[], repo: string, now: number): TrackerChat[] {
  const bySession = new Map<string, ChatEvent[]>()
  for (const event of events) {
    const list = bySession.get(event.session) ?? []
    list.push(event)
    bySession.set(event.session, list)
  }
  const chats: TrackerChat[] = []
  for (const [session, list] of bySession) {
    list.sort((a, b) => a.at - b.at)
    const last = list.at(-1)
    if (last === undefined || now - last.at > KEEP_CHAT_MS) continue
    if (!list.some((event) => inRepo(repo, event.cwd))) continue
    let status: ChatStatus = 'idle'
    let statusLine: string | undefined
    let needsYou: string | undefined
    let folder: string | undefined
    /** The last real event: an idle_prompt comes 60 s after each turn, so it is not one. */
    let activityAt = list[0]?.at ?? last.at
    const branches: string[] = []
    for (const event of list) {
      if (event.cwd !== undefined) folder = event.cwd
      if (event.event !== 'Notification' || (event.notificationType !== undefined && WAITING_NOTIFICATIONS.has(event.notificationType))) activityAt = event.at
      if (event.branch !== undefined && inRepo(repo, event.cwd) && !branches.includes(event.branch)) branches.push(event.branch)
      switch (event.event) {
        case 'SessionStart':
          status = 'working'
          break
        case 'UserPromptSubmit':
          // The operator wrote in the chat: a needs-you line ends here (`tracker.states`).
          status = 'working'
          needsYou = undefined
          break
        case 'Notification':
          if (event.notificationType !== undefined && WAITING_NOTIFICATIONS.has(event.notificationType)) status = 'waiting'
          break
        case 'Stop':
          if (event.status !== undefined) statusLine = event.status
          if (event.needsYou !== undefined) needsYou = event.needsYou
          status = needsYou === undefined ? 'idle' : 'needs-you'
          break
        case 'SessionEnd':
          status = 'ended'
          break
      }
    }
    const state: NodeState = needsYou !== undefined || status === 'waiting' || status === 'needs-you' ? 'needs-you'
      : status === 'ended' ? 'done'
        : now - last.at <= ACTIVE_MS ? 'active' : 'todo'
    const title = branches.at(-1) ?? (folder === undefined ? `chat ${session.slice(0, 8)}` : basename(folder))
    chats.push({
      id: `claude:${session}`,
      tool: 'claude',
      title,
      status,
      state,
      ...(statusLine === undefined ? {} : { statusLine }),
      ...(needsYou === undefined ? {} : { needsYou }),
      lastAt: last.at,
      activityAt,
      branches,
      ...(folder === undefined ? {} : { folder }),
      resume: `claude --resume ${session}`,
    })
  }
  return chats.sort((a, b) => b.lastAt - a.lastAt)
}

/**
 * The chats of the sessions of the desktop app. A session asks for the operator when its last summary asks a question,
 * is blocked, or waits for a review. A completed session is done. The chat goes under its open PRs. A done session with
 * no open PR goes under its newest PR. Else the chat goes under the unit or the spec with the plain name of a branch
 * of its folder now, else into Loose ends: a merged PR and an old branch are past work, not the work of a session that goes on.
 */
export function appChats(sessions: readonly AppSession[], now: number): TrackerChat[] {
  return sessions.map((session): TrackerChat => {
    // Needs you: a real question, or a session that is blocked. A review_ready summary with no question is not a wait.
    const needs = session.needsYou !== undefined || session.category === 'blocked'
    const status: ChatStatus = session.working ? 'working' : needs ? 'needs-you' : 'idle'
    const state: NodeState = status === 'working' ? 'active' : needs ? 'needs-you'
      : session.category === 'completed' ? 'done'
        : now - session.lastAt <= ACTIVE_MS ? 'active' : 'todo'
    const open = session.prs.filter((pr) => pr.open).map((pr) => pr.number)
    const newest = session.prs.map((pr) => pr.number).sort((a, b) => b - a)[0]
    const prs = open.length > 0 ? open : state === 'done' && newest !== undefined ? [newest] : []
    const prBranches = session.prs.filter((pr) => prs.includes(pr.number)).flatMap((pr) => (pr.branch === undefined ? [] : [pr.branch]))
    return {
      id: `app:${session.id}`,
      tool: 'claude',
      title: session.title,
      status,
      state,
      ...(session.statusLine === undefined ? {} : { statusLine: session.statusLine }),
      ...(session.needsYou === undefined ? {} : { needsYou: session.needsYou }),
      lastAt: session.lastAt,
      branches: prs.length > 0 ? [...new Set([...prBranches, ...session.branches])] : session.branch === undefined ? [] : [session.branch],
      ...(session.folder === undefined ? {} : { folder: session.folder }),
      link: `claude://claude.ai/epitaxy/${session.id}`,
      ...(session.cliSessionId === undefined ? {} : { resume: `claude --resume ${session.cliSessionId}` }),
      prs,
    }
  }).sort((a, b) => b.lastAt - a.lastAt)
}

/** The text names the unit `name` as a whole word: `turn.client_runs`, not `turn.client_runs_two`. */
function namesUnit(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^$()|[\]\\{}]/g, (char) => `\\${char}`)
  return new RegExp(`(?<![\\w.])${escaped}(?![\\w])`).test(text)
}

/** The review and merge state of a PR in plain words (`tracker.summary`). */
export function prWhere(pr: PullRequest): string {
  if (pr.state === 'merged') return `Merged${pr.mergedAt === undefined ? '' : ` on ${pr.mergedAt.slice(0, 10)}`}.`
  const parts = [pr.draft ? 'Draft' : 'Open']
  const review: Record<string, string> = { APPROVED: 'approved', CHANGES_REQUESTED: 'changes asked', REVIEW_REQUIRED: 'waits for a review' }
  parts.push(pr.review === undefined ? 'no review yet' : review[pr.review] ?? pr.review.toLowerCase())
  const checks: Record<string, string> = { SUCCESS: 'checks pass', FAILURE: 'checks fail', ERROR: 'checks fail', PENDING: 'checks run', EXPECTED: 'checks wait' }
  if (pr.checks !== undefined) parts.push(checks[pr.checks] ?? `checks ${pr.checks.toLowerCase()}`)
  const merge: Record<string, string> = { MERGEABLE: 'can merge', CONFLICTING: 'has conflicts', UNKNOWN: 'merge state not known yet' }
  if (pr.mergeable !== undefined) parts.push(merge[pr.mergeable] ?? pr.mergeable.toLowerCase())
  return `${parts.join(', ')}.`
}

const STATE_WORD: Record<NodeState, string> = {
  'done': 'Done.', 'active': 'Work goes on.', 'needs-you': 'Needs you.', 'blocked': 'Blocked.', 'todo': 'Not started.',
  'progress': 'In progress.', 'stale': 'Stale data.', 'deferred': 'Deferred.', 'dropped': 'Dropped.',
}

/** The states of a spec that the map parks: they show in their own group and count in no progress. */
const PARKED = new Set<NodeState>(['deferred', 'dropped'])

/** Where a chat stands: its status line, else its state. */
function chatWhere(chat: TrackerChat): string {
  if (chat.statusLine !== undefined) return chat.statusLine
  const words: Record<ChatStatus, string> = { working: 'Working now.', waiting: 'Waits for you.', idle: 'Idle.', 'needs-you': 'Needs you.', ended: 'Ended.', linked: 'Linked from its PR.' }
  return words[chat.status]
}

/**
 * The chats after the two rules of the operator view. A chat that the operator dismissed has no needs-you until its next
 * real event. A question is stale only when each of its sentences asks for an action on PRs (merge, review, approve,
 * land) and each PR that it names merged after it asked. A merge alone does not make another question stale: when the
 * tracker can not tell, the chat still needs you.
 */
function settleChats(chats: TrackerChat[], prs: readonly PullRequest[], dismissed: Readonly<Record<string, number>>): void {
  const merged = new Map(prs.filter((pr) => pr.state === 'merged' && pr.mergedAt !== undefined).map((pr) => [pr.number, Date.parse(pr.mergedAt ?? '')]))
  for (const chat of chats) {
    if (chat.state !== 'needs-you') continue
    const until = dismissed[chat.id]
    if (until !== undefined && (chat.activityAt ?? chat.lastAt) <= until) {
      chat.state = 'done'
      if (chat.status === 'needs-you' || chat.status === 'waiting') chat.status = 'idle'
      delete chat.needsYou
      continue
    }
    // Each sentence of the ask must be a merge of PRs that merged after the ask: "Merge #7? Also pick A or B" still asks.
    const sentences = (chat.needsYou ?? '').split(/(?<=[?.!;])\s+|\n/).map((item) => item.trim()).filter((item) => item !== '')
    const mergedAsk = (sentence: string): boolean => {
      // "Do not merge #7 until you choose" waits for the operator: it is never about a merge that happened.
      if (/\b(?:do not|don't|never|not yet|hold|wait|until|unless)\b|\b(?:once|after|when|before) you\b/i.test(sentence)) return false
      const numbers = [...sentence.matchAll(/(?:#|\bPR\s*)(\d+)\b/gi)].map((match) => Number(match[1]))
      return /\b(?:merge|review|approve|land)\b/i.test(sentence) && numbers.length > 0 && numbers.every((number) => (merged.get(number) ?? -1) >= chat.lastAt)
    }
    if (sentences.length > 0 && sentences.every(mergedAsk)) chat.state = 'stale'
  }
}

/** Mutable parts of a node while the tree is built. */
interface Draft extends TrackerNode {
  /** Unit: its row. Spec: its waits. `mapDone`: the map marks the spec, or the spec of the unit, done. */
  unit?: UnitRow
  waits?: string
  mapDone?: boolean
  /** The map parks the spec, or the spec of the unit: deferred or dropped. */
  parked?: NodeState
  /** Spec: the map names it, so Mark done, Defer, and Drop can write its state. */
  inMap?: boolean
  /** The PRs of the node itself. */
  pulls?: PullRequest[]
  /** The issues of the node itself. */
  issues?: Issue[]
  children: Draft[]
}

function draft(id: string, kind: TrackerNode['kind'], name: string, icon: string, what: string | undefined, links: TrackerLink[] = []): Draft {
  return { id, kind, name, icon, what: what ?? NO_SUMMARY, chats: [], links, children: [] }
}

/** Build the tree, the chats, and the chip (`tracker.tree`). */
export function buildTree(input: TreeInput): TreeOutput {
  const { repo, now } = input
  const docs: DocsModel = input.docs ?? { map: [], specs: [], plans: [], tasks: {} }
  const specs = new Map<string, SpecDoc>(docs.specs.map((spec) => [spec.name, spec]))
  const plans = new Map<string, PlanDoc>(docs.plans.map((plan) => [plan.spec, plan]))
  // A unit row can be in two plans, such as a row that says where the unit moved. Each row is a node with its own id
  // and its own state: `unit:<name>`, or `unit:<spec>:<name>` for a name in more than one plan.
  const planCount = new Map<string, number>()
  for (const plan of docs.plans) for (const unit of new Set(plan.units.map((row) => row.name))) planCount.set(unit, (planCount.get(unit) ?? 0) + 1)
  const unitId = (spec: string, name: string): string => ((planCount.get(name) ?? 0) > 1 ? `unit:${spec}:${name}` : `unit:${name}`)
  /** The unit nodes of each unit name, in the order of the plans. */
  const unitsByName = new Map<string, Draft[]>()

  const loose = draft('loose', 'loose', 'Loose ends', 'unlink', 'The things that the tracker can not put in their place.')
  const parkedGroup = draft('parked', 'parked', 'Deferred and dropped', 'circle-pause', 'The specs that the map defers or drops. They count in no progress.')
  const nodes = new Map<string, Draft>()
  /** The parked state of each unit name of a parked spec: a unit row in two plans takes it in both. */
  const parkedUnits = new Map<string, NodeState>()

  // ---- spec and unit nodes ----
  function specNode(name: string, part: Partial<MapSpec> = {}): Draft {
    const spec = specs.get(name)
    const plan = plans.get(name)
    const links: TrackerLink[] = []
    if (spec !== undefined) links.push({ label: 'Spec', path: spec.file })
    if (plan !== undefined) links.push({ label: 'Plan', path: plan.file })
    const node = draft(`spec:${name}`, 'spec', name, 'file-text', spec?.first, links)
    if (part.waits !== undefined) node.waits = part.waits
    if (part.state === 'done') node.mapDone = true
    if (part.state === 'deferred' || part.state === 'dropped') {
      node.parked = part.state
      if (part.why !== undefined) node.where = part.why
    }
    if (part.spec !== undefined) node.inMap = true
    for (const unit of plan?.units ?? []) {
      const unitLinks: TrackerLink[] = []
      const task = docs.tasks[unit.name]
      if (task !== undefined) unitLinks.push({ label: 'Task', path: task })
      if (plan !== undefined) unitLinks.push({ label: 'Plan', path: plan.file })
      if (spec !== undefined) unitLinks.push({ label: 'Spec', path: spec.file })
      unitLinks.push({ label: 'Branch', text: `rohan/${unit.name}` })
      const child = draft(unitId(name, unit.name), 'unit', unit.name, 'circle-dashed', unit.change, unitLinks)
      if (nodes.has(child.id)) continue
      child.unit = unit
      // A spec that the map marks done has each of its units done too, unless work on a unit goes on.
      if (part.state === 'done') child.mapDone = true
      if (node.parked !== undefined) { child.parked = node.parked; parkedUnits.set(unit.name, node.parked) }
      nodes.set(child.id, child)
      unitsByName.set(unit.name, [...(unitsByName.get(unit.name) ?? []), child])
      node.children.push(child)
    }
    nodes.set(node.id, node)
    return node
  }

  const mapped = new Set<string>()
  /** The PRs of Loose ends that the map drops, with their why. */
  const droppedPrs = new Map<number, string | undefined>()
  function facetNode(part: MapPart, path: string): Draft {
    if ('pr' in part) {
      droppedPrs.set(part.pr, part.why)
      return draft(`dropped-pr:${String(part.pr)}`, 'missing', `#${String(part.pr)}`, 'git-pull-request', undefined)
    }
    if ('spec' in part) {
      if (!specs.has(part.spec)) {
        loose.children.push(draft(`missing:${part.spec}`, 'missing', part.spec, 'file-text', `The map file names the spec ${part.spec}, but docs/specs/ has no spec with that name.`))
        return draft(`missing-place:${part.spec}`, 'missing', part.spec, 'file-text', undefined)
      }
      mapped.add(part.spec)
      const node = specNode(part.spec, part)
      // A deferred or dropped spec goes into its own quiet group, not into its facet.
      if (node.parked !== undefined) { parkedGroup.children.push(node); return draft(`parked-place:${part.spec}`, 'missing', part.spec, 'file-text', undefined) }
      return node
    }
    const id = `${path}/${part.facet}`
    const node = draft(`facet:${id}`, 'facet', part.facet, part.icon ?? 'folder', part.about)
    node.children = part.parts.map((child) => facetNode(child, id)).filter((child) => child.kind !== 'missing')
    nodes.set(node.id, node)
    return node
  }
  const facets = docs.map.map((part) => facetNode(part, '')).filter((child) => child.kind !== 'missing')
  // A spec that the map file does not name goes into Loose ends, with its units.
  for (const spec of docs.specs) if (!mapped.has(spec.name)) loose.children.push(specNode(spec.name))

  // ---- PRs (`tracker.tree`) ----
  /** The node that owns each PR, by the name that starts its title, and the PR node when it shows. */
  const prOwner = new Map<number, Draft>()
  const prNode = new Map<number, Draft>()
  /** The open PRs of Loose ends: each one gets Drop. */
  const loosePrs = new Set<number>()
  const pulls = [...input.prs].sort((a, b) => (a.state === b.state ? b.number - a.number : a.state === 'open' ? -1 : 1))
  for (const pr of pulls) {
    const name = titleName(pr.title)
    // Each unit node of the name gets the PR for its state. The PR node shows under the first one.
    const owners = name === undefined ? [] : unitsByName.get(name) ?? [nodes.get(`spec:${name}`)].filter((node) => node !== undefined)
    const owner = owners[0]
    if (owner !== undefined) prOwner.set(pr.number, owner)
    // A node shows each open PR, and a merged PR only under a unit, as the proof that the unit is done.
    const show = pr.state === 'open' || owner?.kind === 'unit'
    for (const node of owners) (node.pulls ??= []).push(pr)
    if (!show || (owner === undefined && pr.state !== 'open')) continue
    const links: TrackerLink[] = [{ label: `PR #${String(pr.number)}`, url: pr.url }, { label: 'Branch', text: pr.branch }]
    const node = draft(`pr:${String(pr.number)}`, 'pr', `#${String(pr.number)}`, 'git-pull-request', pr.title, links)
    node.where = prWhere(pr)
    node.state = pr.state === 'merged' ? 'done' : 'active'
    prNode.set(pr.number, node)
    if (owner !== undefined) { owner.children.push(node); continue }
    // A PR of Loose ends that the map drops goes into the quiet group. The PR stays open on GitHub.
    if (droppedPrs.has(pr.number)) {
      node.state = 'dropped'
      node.where = droppedPrs.get(pr.number) ?? STATE_WORD.dropped
      parkedGroup.children.push(node)
      continue
    }
    loosePrs.add(pr.number)
    loose.children.push(node)
  }

  // ---- issues: placed as the PRs, by the name that starts the title ----
  const issueList = [...(input.issues ?? [])].sort((a, b) => (a.state === b.state ? b.number - a.number : a.state === 'open' ? -1 : 1))
  for (const issue of issueList) {
    const name = titleName(issue.title)
    const owners = name === undefined ? [] : unitsByName.get(name) ?? [nodes.get(`spec:${name}`)].filter((node) => node !== undefined)
    const owner = owners[0]
    for (const node of owners) (node.issues ??= []).push(issue)
    // A closed issue shows only under its unit or spec. An open issue with no owner goes into Loose ends.
    if (owner === undefined && issue.state !== 'open') continue
    const node = draft(`issue:${String(issue.number)}`, 'issue', `#${String(issue.number)}`, 'circle-dot', issue.title, [{ label: `Issue #${String(issue.number)}`, url: issue.url }])
    const labels = issue.labels.length > 0 ? ` Labels: ${issue.labels.join(', ')}.` : ''
    node.where = `${issue.state === 'open' ? 'Open' : 'Closed'} issue.${labels}${issue.firstLine === undefined ? '' : ` ${issue.firstLine}`}`
    node.state = issue.state === 'open' ? 'todo' : 'done'
    node.actions = [{ kind: 'open', label: 'Open', target: issue.url }]
    ;(owner ?? loose).children.push(node)
  }

  // ---- chats (`tracker.chats.join`) ----
  // A session of the app and a hook chat of the same Claude Code chat are one chat: the session of the app stays.
  const sessionChats = appChats(input.sessions ?? [], now)
  const appCli = new Set((input.sessions ?? []).flatMap((session) => (session.cliSessionId === undefined ? [] : [`claude:${session.cliSessionId}`])))
  const chats = [...sessionChats, ...claudeChats(input.events, repo, now).filter((chat) => !appCli.has(chat.id))]
  settleChats(chats, input.prs, input.dismissed ?? {})
  const chatById = new Map(chats.map((chat) => [chat.id, chat]))
  const plainUnits = new Map<string, Draft>()
  const plainSpecs = new Map<string, Draft>()
  for (const node of nodes.values()) {
    if (node.kind === 'unit' && !plainUnits.has(plainName(node.name))) plainUnits.set(plainName(node.name), node)
    if (node.kind === 'spec' && !plainSpecs.has(plainName(node.name))) plainSpecs.set(plainName(node.name), node)
  }
  /** The node of a chat on `branch`, by the three steps of the join. */
  function placeOf(branch: string): Draft {
    // Step 1: an open or merged PR of the branch, the newest first.
    const pr = pulls.find((item) => item.branch === branch)
    if (pr !== undefined) return prNode.get(pr.number) ?? prOwner.get(pr.number) ?? loose
    // Step 2: the unit or the spec with the same plain name.
    const name = plainName(branch)
    return plainUnits.get(name) ?? plainSpecs.get(name) ?? loose
  }
  const placed = new Map<Draft, TrackerChat[]>()
  const put = (node: Draft, chat: TrackerChat): void => {
    const list = placed.get(node) ?? []
    if (!list.includes(chat)) list.push(chat)
    placed.set(node, list)
  }
  for (const chat of chats) {
    // A session of the app goes under the node of each of its PRs.
    const byPr = (chat.prs ?? []).flatMap((number) => { const node = prNode.get(number) ?? prOwner.get(number); return node === undefined ? [] : [node] })
    if (byPr.length > 0) { for (const node of byPr) put(node, chat); continue }
    if (chat.prs !== undefined) {
      // No PR node: the unit or the spec with the plain name of a branch, else Loose ends. A PR of the branch does not
      // count here, so a merged PR does not take a session that goes on.
      const place = chat.branches.map((branch) => plainUnits.get(plainName(branch)) ?? plainSpecs.get(plainName(branch))).find((node) => node !== undefined) ?? loose
      put(place, chat)
      continue
    }
    // Step 3: a chat with no branch, or a branch that matches nothing, goes into Loose ends.
    if (chat.branches.length === 0) { put(loose, chat); continue }
    for (const branch of chat.branches) put(placeOf(branch), chat)
  }
  // A chat of Loose ends that waits on the operator about a unit, such as a question about the paid run of
  // turn.client_runs, goes under each unit that it names. A chat that only mentions a unit stays in Loose ends, so a
  // mention never changes the state of a unit. A unit with a merged PR, or a deferred or dropped unit, does not take it.
  const unitNames = [...unitsByName.keys()].filter((name) => name.includes('.'))
  const looseChats = placed.get(loose) ?? []
  for (const chat of [...looseChats]) {
    if (chat.state !== 'needs-you') continue
    const text = [chat.title, chat.statusLine, chat.needsYou].filter((line) => line !== undefined).join(' ')
    const named = unitNames.filter((name) => namesUnit(text, name))
    const units = named.flatMap((name) => unitsByName.get(name) ?? []).filter((unit) => unit.parked === undefined && !parkedUnits.has(unit.name) && !(unit.pulls ?? []).some((pr) => pr.state === 'merged'))
    if (units.length === 0) continue
    looseChats.splice(looseChats.indexOf(chat), 1)
    for (const unit of units) put(unit, chat)
  }
  // `tracker.chats.other` and `tracker.chats.link`: the links of a PR. A Claude Code link goes to a hook chat of the
  // PR with no link; each other link is a chat of its own.
  for (const pr of pulls) {
    const node = prNode.get(pr.number) ?? prOwner.get(pr.number)
    if (node === undefined) continue
    for (const link of pr.chatLinks) {
      const tool = linkTool(link)
      // A session of the app with the same link is that chat.
      const same = chats.find((chat) => chat.link === link)
      if (same !== undefined) { put(node, same); continue }
      const free = (placed.get(node) ?? []).find((chat) => chat.tool === tool && chat.link === undefined && chat.id.startsWith('claude:'))
      if (free !== undefined) { free.link = link; continue }
      const id = `link:${link}`
      let chat = chatById.get(id)
      if (chat === undefined) {
        chat = {
          id, tool, title: `${TOOL_NAME[tool]} chat of #${String(pr.number)}`, status: 'linked',
          state: pr.state === 'merged' ? 'done' : 'active', lastAt: Date.parse(pr.updatedAt) || 0, branches: [pr.branch], link,
        }
        chatById.set(id, chat)
        chats.push(chat)
      }
      put(node, chat)
    }
  }
  for (const [node, list] of placed) {
    for (const chat of [...list].sort((a, b) => b.lastAt - a.lastAt)) {
      const links: TrackerLink[] = []
      if (chat.link !== undefined) links.push({ label: 'Open', url: chat.link })
      else if (chat.resume !== undefined) links.push({ label: 'Resume', text: chat.resume })
      if (chat.folder !== undefined) links.push({ label: 'Folder', text: chat.folder })
      const child = draft(`chat:${node.id}:${chat.id}`, 'chat', chat.title, TOOL_ICON[chat.tool], chat.title, links)
      child.chat = chat.id
      child.state = chat.state
      child.where = chatWhere(chat)
      node.children.push(child)
    }
  }

  // ---- states (`tracker.states`) and plain sentences ----
  const root = draft('root', 'root', ROOT_NAME, 'network', 'Where the work on berberine stands.')
  root.children = [...facets, loose, ...(parkedGroup.children.length > 0 ? [parkedGroup] : [])]
  for (const [name, state] of parkedUnits) for (const node of unitsByName.get(name) ?? []) node.parked ??= state
  const chatOf = (id: string): TrackerChat | undefined => chatById.get(id)

  /** Pass 1: the chats of each node, and each state that does not need `blocked`. */
  function collect(node: Draft): void {
    for (const child of node.children) collect(child)
    const ids = new Set<string>(node.chat === undefined ? [] : [node.chat])
    for (const child of node.children) for (const id of child.chats) ids.add(id)
    node.chats = [...ids]
  }
  collect(root)
  const subtreeChats = (node: Draft): TrackerChat[] => node.chats.flatMap((id) => chatOf(id) ?? [])
  /** An open issue of the node: the node is never done while it is open. */
  const issueOpen = (node: Draft): boolean => (node.issues ?? []).some((issue) => issue.state === 'open')
  const openIn = (node: Draft): boolean => (node.pulls ?? []).some((pr) => pr.state === 'open') || node.children.some((child) => child.kind === 'pr' && child.state === 'active')

  /** A chat that works now: not done, not stale, and with an event in the last 24 h. */
  const working = (chat: TrackerChat): boolean => chat.state === 'active' && now - chat.lastAt <= ACTIVE_MS
  const recent = (chat: TrackerChat): boolean => chat.state !== 'stale' && now - chat.lastAt <= ACTIVE_MS
  const unitsOf = (node: Draft): Draft[] => node.children.filter((child) => child.kind === 'unit')
  /** The units that count: a deferred or dropped unit counts in no progress. */
  const liveUnits = (node: Draft): Draft[] => unitsOf(node).filter((unit) => !PARKED.has(unit.state ?? 'todo'))
  /** A merged PR of a unit of the spec `name`, such as `rename.all` of `rename`. A docs PR (`[skip ci]`) is not the work. */
  const mergedNamed = (name: string): PullRequest | undefined => pulls.find((pr) => pr.state === 'merged' && titleName(pr.title)?.startsWith(`${name}.`) === true && !/\[skip ci\]/i.test(pr.title))

  function baseState(node: Draft): NodeState | undefined {
    const inChats = subtreeChats(node)
    if (node.kind === 'pr') return inChats.some((chat) => chat.state === 'needs-you') ? 'needs-you' : node.state
    if (node.kind === 'spec' && node.parked !== undefined) return node.parked
    if (inChats.some((chat) => chat.state === 'needs-you')) return 'needs-you'
    if (node.kind === 'unit') {
      const mine = node.pulls ?? []
      const open = mine.some((pr) => pr.state === 'open')
      if (mine.some((pr) => pr.state === 'merged') && !open && !issueOpen(node)) return 'done'
      // A map done never hides a unit with an open PR or a chat that works now.
      if (open || openIn(node) || inChats.some(working)) return 'active'
      if (node.parked !== undefined) return node.parked
      if (node.mapDone === true && !issueOpen(node)) return 'done'
      if (inChats.some(recent)) return 'active'
      return undefined
    }
    if (node.kind === 'spec') {
      const units = liveUnits(node)
      const going = units.some((unit) => unit.state === 'active' || unit.state === 'needs-you') || openIn(node) || inChats.some(working)
      if (node.mapDone === true && !going && !issueOpen(node)) return 'done'
      // An open PR of the spec, or a unit or a chat that goes on, keeps the spec visible and not done.
      if (units.length > 0 && units.every((unit) => unit.state === 'done') && !going && !issueOpen(node)) return 'done'
      if (going || inChats.some(recent)) return 'active'
      if (units.some((unit) => unit.state === 'done')) return 'progress'
      // No plan, but a merged PR names a unit of the spec, such as rename.all of rename: the map has no state for done work.
      if (unitsOf(node).length === 0 && node.mapDone !== true && mergedNamed(node.name) !== undefined) return 'stale'
    }
    return undefined
  }
  const unitsAndSpecs = [...nodes.values()].filter((node) => node.kind === 'unit' || node.kind === 'spec')
  // Units first: the done rule of a spec reads the states of its units.
  for (const node of unitsAndSpecs.filter((item) => item.kind === 'unit')) { const state = baseState(node); if (state !== undefined) node.state = state }
  for (const node of unitsAndSpecs.filter((item) => item.kind === 'spec')) { const state = baseState(node); if (state !== undefined) node.state = state }
  for (const node of prNode.values()) { const state = baseState(node); if (state !== undefined) node.state = state }
  // Pass 2: blocked. `waits` of the map, and the cell "Needs" of a unit, name a node that is not done.
  const named = (name: string): Draft[] => unitsByName.get(name) ?? [nodes.get(`spec:${name}`)].filter((node) => node !== undefined)
  const isDone = (name: string): boolean => { const list = named(name); return list.length > 0 && list.every((node) => node.state === 'done') }
  for (const node of unitsAndSpecs) {
    if (node.state !== undefined) continue
    const needs = node.kind === 'unit' ? node.unit?.needs ?? [] : node.waits === undefined ? [] : [node.waits]
    const known = needs.filter((name) => named(name).length > 0)
    node.state = known.some((name) => !isDone(name)) ? 'blocked' : 'todo'
  }
  // A waits name that the tracker does not find goes into Loose ends (`tracker.map`).
  for (const node of unitsAndSpecs) {
    if (node.kind === 'spec' && node.waits !== undefined && named(node.waits).length === 0) {
      loose.children.push(draft(`missing:${node.name}:waits`, 'missing', node.waits, 'file-text', `${node.name} waits for ${node.waits}, but the tracker finds no node with that name.`))
    }
  }

  // ---- where it stands, the next step, the buttons, the icons, and the roll-ups ----
  const byLast = (a: TrackerChat, b: TrackerChat): number => b.lastAt - a.lastAt
  /** The open PR of a chat: a PR of its session, else a PR of one of its branches. */
  const chatPr = (chat: TrackerChat): PullRequest | undefined => pulls.find((pr) => pr.state === 'open' && ((chat.prs ?? []).includes(pr.number) || chat.branches.includes(pr.branch)))
  /** The buttons of a chat that needs you or is stale: open it, open its open PR, and take it out of needs you. */
  function chatActions(chat: TrackerChat): NodeAction[] {
    if (chat.state !== 'needs-you' && chat.state !== 'stale') return []
    const out: NodeAction[] = []
    if (chat.link !== undefined) out.push({ kind: 'open', label: 'Open the chat', target: chat.link })
    const pr = chatPr(chat)
    if (pr !== undefined) out.push({ kind: 'open', label: `Open PR #${String(pr.number)}`, target: pr.url })
    out.push({ kind: 'dismiss', label: chat.state === 'stale' ? 'Mark done' : 'Dismiss', chats: [chat.id] })
    return out
  }
  for (const chat of chats) { const actions = chatActions(chat); if (actions.length > 0) chat.actions = actions }
  /** Mark done, Defer, and Drop of a spec that the map names, when the tracker can write the map. */
  const mapActions = (node: Draft): NodeAction[] => {
    if (input.mapWritable !== true || node.kind !== 'spec' || node.inMap !== true || node.state === 'done' || PARKED.has(node.state ?? 'todo')) return []
    return [
      ...(node.mapDone === true ? [] : [{ kind: 'mark' as const, label: 'Mark done', spec: node.name, state: 'done' as const }]),
      { kind: 'mark', label: 'Defer', spec: node.name, state: 'deferred' },
      { kind: 'mark', label: 'Drop', spec: node.name, state: 'dropped' },
    ]
  }
  /** The next unit of a spec: the first unit to start, else the first that goes on, else the first that is not done. */
  const nextUnit = (node: Draft): Draft | undefined => {
    const left = liveUnits(node).filter((unit) => unit.state !== 'done')
    return left.find((unit) => unit.state === 'todo') ?? left.find((unit) => unit.state === 'active' || unit.state === 'needs-you') ?? left[0]
  }
  const needsOf = (node: Draft): string[] => (node.kind === 'unit' ? node.unit?.needs ?? [] : node.waits === undefined ? [] : [node.waits])
  const unitStep = (unit: Draft): string => {
    if (unit.state === 'todo') return `Start ${unit.name} on the branch rohan/${unit.name}.`
    if (unit.state === 'blocked') return `Finish ${needsOf(unit).filter((name) => !isDone(name)).join(', ')}, then start ${unit.name}.`
    return `Go on with ${unit.name}.`
  }
  for (const node of [...unitsAndSpecs, ...prNode.values()]) {
    const latest = subtreeChats(node).filter((chat) => chat.statusLine !== undefined).sort(byLast)[0]
    const open = (node.pulls ?? []).find((pr) => pr.state === 'open') ?? (node.kind === 'pr' ? pulls.find((pr) => `pr:${String(pr.number)}` === node.id && pr.state === 'open') : undefined)
    const merged = (node.pulls ?? []).find((pr) => pr.state === 'merged')
    if (node.kind === 'unit') {
      // A unit with an open PR shows the state of the PR first.
      node.where = open !== undefined ? `PR #${String(open.number)}: ${prWhere(open)}` : latest?.statusLine ?? (merged !== undefined ? `PR #${String(merged.number)} merged.` : STATE_WORD[node.state ?? 'todo'])
      node.icon = node.state === 'done' ? 'circle-check' : 'circle-dashed'
    }
    const waiting = subtreeChats(node).filter((chat) => chat.state === 'needs-you').sort(byLast)
    const first = waiting[0]
    const step = node.kind === 'spec' ? nextUnit(node) : undefined
    const stale = node.kind === 'spec' && node.state === 'stale' ? mergedNamed(node.name) : undefined
    if (node.kind === 'spec') {
      const live = liveUnits(node)
      if (node.state === 'progress' || (node.state === 'todo' && live.length > 0)) node.where = `${String(live.filter((unit) => unit.state === 'done').length)} of ${String(live.length)} units done.`
      if (stale !== undefined) {
        node.where = `PR #${String(stale.number)} (${titleName(stale.title) ?? stale.title}) merged, but the map gives this spec no state.`
        node.links.push({ label: `PR #${String(stale.number)}`, url: stale.url })
      }
      if (node.parked !== undefined && node.where === undefined) node.where = STATE_WORD[node.parked]
    }
    const next: Record<NodeState, string> = {
      'needs-you': first === undefined ? 'Answer the chat that waits for you.' : `Answer the chat "${first.title}"${first.needsYou === undefined ? '.' : `: ${first.needsYou}`}`,
      'active': open !== undefined ? `Read and merge PR #${String(open.number)} when its checks pass.` : step !== undefined ? unitStep(step) : 'Wait for the chat to open its PR.',
      'blocked': `Finish ${needsOf(node).filter((name) => !isDone(name)).join(', ')} first.`,
      'todo': node.kind === 'unit' ? `Start a chat on the branch rohan/${node.name}.` : step !== undefined ? unitStep(step) : 'Write the plan of this spec.',
      'progress': step === undefined ? 'Nothing left in the plan.' : unitStep(step),
      'stale': 'Mark it done in the map: the work merged.',
      'done': 'Nothing. It is done.',
      'deferred': 'Nothing while it is deferred.',
      'dropped': 'Nothing. It is dropped.',
    }
    if (node.kind !== 'pr') node.next = next[node.state ?? 'todo']
    // The buttons: the exact action of `next`.
    const actions: NodeAction[] = []
    if (node.state === 'needs-you' && first !== undefined) {
      if (first.link !== undefined) actions.push({ kind: 'open', label: 'Open the chat', target: first.link })
      const pr = open ?? chatPr(first)
      if (pr !== undefined) actions.push({ kind: 'open', label: `Open PR #${String(pr.number)}`, target: pr.url })
      actions.push({ kind: 'dismiss', label: waiting.length > 1 ? `Dismiss ${String(waiting.length)} chats` : 'Dismiss the chat', chats: waiting.map((chat) => chat.id) })
    } else if (open !== undefined) actions.push({ kind: 'open', label: `Open PR #${String(open.number)}`, target: open.url })
    if (stale !== undefined) actions.push({ kind: 'open', label: `Open PR #${String(stale.number)}`, target: stale.url })
    actions.push(...mapActions(node))
    if (input.mapWritable === true && node.kind === 'pr' && loosePrs.has(Number(node.id.slice('pr:'.length)))) actions.push({ kind: 'drop-pr', label: 'Drop', pr: Number(node.id.slice('pr:'.length)) })
    if (actions.length > 0) node.actions = actions
  }

  /**
   * The nodes under `node` that need the operator (`tracker.states`): a unit that needs you counts once, with its chats.
   * Outside a unit, each chat leaf that needs you counts.
   */
  function needsYouNodes(node: Draft): number {
    let count = 0
    const walk = (item: Draft): void => {
      if (item.kind === 'unit') { if (item.state === 'needs-you') count += 1; return }
      if (item.kind === 'chat' && item.state === 'needs-you') count += 1
      for (const child of item.children) walk(child)
    }
    for (const child of node.children) walk(child)
    return count
  }

  function rollup(node: Draft): Rollup {
    const units: Draft[] = []
    // A deferred or dropped spec, and a deferred or dropped unit, count in no progress above them.
    const walk = (item: Draft): void => {
      if (item !== node && item.kind === 'parked') return
      if (item.kind === 'unit' && !PARKED.has(item.state ?? 'todo')) units.push(item)
      for (const child of item.children) walk(child)
    }
    walk(node)
    const inChats = subtreeChats(node)
    return {
      done: units.filter((unit) => unit.state === 'done').length,
      units: units.length,
      active: units.filter((unit) => unit.state === 'active' || unit.state === 'needs-you').length,
      blocked: units.filter((unit) => unit.state === 'blocked').length,
      needsYou: needsYouNodes(node),
      chats: inChats.length,
    }
  }
  const containers = (node: Draft): void => {
    if (node.kind === 'root' || node.kind === 'facet' || node.kind === 'spec' || node.kind === 'loose' || node.kind === 'parked') node.rollup = rollup(node)
    for (const child of node.children) containers(child)
  }
  containers(root)

  const needsYou = root.rollup?.needsYou ?? 0
  const workingNow = chats.filter((chat) => chat.status === 'working' && now - chat.lastAt <= ACTIVE_MS).length
  // ---- the time of the last update of each node: its own times, else the latest time of its children ----
  const fileTimes = docs.fileTimes ?? {}
  const prTime = (pr: PullRequest): number => Math.max(Date.parse(pr.updatedAt) || 0, pr.mergedAt === undefined ? 0 : Date.parse(pr.mergedAt) || 0)
  const pullByNumber = new Map(pulls.map((pr) => [pr.number, pr]))
  const issueTime = (issue: Issue): number => Math.max(Date.parse(issue.updatedAt) || 0, issue.closedAt === undefined ? 0 : Date.parse(issue.closedAt) || 0)
  const issueByNumber = new Map(issueList.map((issue) => [issue.number, issue]))
  function stamp(node: Draft): number {
    let at = 0
    for (const link of node.links) if (link.path !== undefined) at = Math.max(at, fileTimes[link.path] ?? 0)
    for (const pr of node.pulls ?? []) at = Math.max(at, prTime(pr))
    for (const issue of node.issues ?? []) at = Math.max(at, issueTime(issue))
    if (node.kind === 'issue') { const issue = issueByNumber.get(Number(node.id.slice('issue:'.length))); if (issue !== undefined) at = Math.max(at, issueTime(issue)) }
    if (node.kind === 'pr') { const pr = pullByNumber.get(Number(node.id.slice('pr:'.length))); if (pr !== undefined) at = Math.max(at, prTime(pr)) }
    if (node.chat !== undefined) { const chat = chatById.get(node.chat); if (chat !== undefined) at = Math.max(at, chat.activityAt ?? chat.lastAt) }
    for (const child of node.children) at = Math.max(at, stamp(child))
    if (at > 0) node.updatedAt = at
    return at
  }
  stamp(root)

  // ---- assignee and last-actor visibility across agents, board handoffs, and GitHub ----
  const issueNodeByNumber = new Map<number, Draft>()
  const indexLeaves = (node: Draft): void => {
    if (node.kind === 'issue') issueNodeByNumber.set(Number(node.id.slice('issue:'.length)), node)
    for (const child of node.children) indexLeaves(child)
  }
  indexLeaves(root)

  const nodePosts = new Map<string, BoardPost[]>()
  const addNodePost = (id: string, post: BoardPost): void => {
    const list = nodePosts.get(id) ?? []
    if (!list.includes(post)) list.push(post)
    nodePosts.set(id, list)
  }
  const repoBase = basename(repo).toLowerCase()
  const boardActivity: BoardActivity[] = []
  for (const post of input.board ?? []) {
    const matched = new Set<string>()
    for (const num of post.issueNumbers) {
      const target = issueNodeByNumber.get(num)
      if (target !== undefined) { addNodePost(target.id, post); matched.add(target.id) }
    }
    for (const num of post.prNumbers) {
      const target = prNode.get(num)
      if (target !== undefined) { addNodePost(target.id, post); matched.add(target.id) }
    }
    for (const doc of post.docNames) {
      const plain = plainName(doc)
      const target = plainUnits.get(plain) ?? plainSpecs.get(plain)
      if (target !== undefined) { addNodePost(target.id, post); matched.add(target.id) }
    }
    const repoMention = post.refs.some((ref) => ref.toLowerCase().includes(repoBase) || /berberine/i.test(ref))
      || post.title.toLowerCase().includes(repoBase)
      || /\bberberine\b/i.test(post.title)
    const relevant = matched.size > 0 || repoMention
    const recentEnough = post.status !== 'done' || now - post.lastActedAt <= KEEP_CHAT_MS
    if (relevant && recentEnough && boardActivity.length < 25) {
      boardActivity.push({
        id: post.id,
        kind: post.kind,
        status: post.status,
        from: post.from,
        ...(post.to === undefined ? {} : { to: post.to }),
        ...(post.claimedBy === undefined ? {} : { claimedBy: post.claimedBy }),
        title: post.title,
        lastActor: post.lastActor,
        lastActedAt: post.lastActedAt,
        nodes: [...matched],
      })
    }
  }

  const boardOwnerOf = (id: string): string | undefined => {
    const list = nodePosts.get(id) ?? []
    const hit = list.find((post) => post.status !== 'done' && (post.claimedBy !== undefined || ((post.kind === 'handoff' || post.kind === 'review') && post.to !== undefined && post.to !== 'any')))
    return hit?.claimedBy ?? hit?.to
  }
  const activeChatTool = (node: Draft): string | undefined => {
    const hit = subtreeChats(node).filter((chat) => chat.state === 'needs-you' || chat.state === 'active').sort(byLast)[0]
    return hit?.tool
  }
  const branchTool = (branch: string): string | undefined => (branch.startsWith('cursor/') ? 'cursor' : branch.startsWith('codex/') ? 'codex' : undefined)

  function resolveActors(node: Draft): void {
    for (const child of node.children) resolveActors(child)
    const isItem = node.kind === 'unit' || node.kind === 'spec' || node.kind === 'pr' || node.kind === 'issue' || node.kind === 'chat'
    if (!isItem) return

    const closed = node.state === 'done' || PARKED.has(node.state ?? 'todo')
    if (node.kind === 'chat') {
      const chat = node.chat === undefined ? undefined : chatById.get(node.chat)
      if (!closed && chat !== undefined) node.assignee = chat.tool
    } else if (node.kind === 'issue') {
      const issue = issueByNumber.get(Number(node.id.slice('issue:'.length)))
      if (!closed) node.assignee = boardOwnerOf(node.id) ?? issue?.assignees?.[0]
    } else if (node.kind === 'pr') {
      const pr = pullByNumber.get(Number(node.id.slice('pr:'.length)))
      if (!closed) node.assignee = boardOwnerOf(node.id) ?? activeChatTool(node) ?? pr?.assignees?.[0] ?? (pr === undefined ? undefined : branchTool(pr.branch)) ?? pr?.author
    } else if (node.kind === 'unit') {
      if (!closed) {
        const childOwner = node.children.find((child) => (child.kind === 'pr' || child.kind === 'issue') && child.state !== 'done' && child.assignee !== undefined)?.assignee
        node.assignee = boardOwnerOf(node.id) ?? activeChatTool(node) ?? childOwner
      }
    } else if (node.kind === 'spec') {
      if (!closed) {
        const directChild = node.children.find((child) => (child.kind === 'pr' || child.kind === 'issue') && child.state !== 'done' && child.assignee !== undefined)?.assignee
        const directChat = node.children.find((child) => child.kind === 'chat' && (child.state === 'active' || child.state === 'needs-you') && child.assignee !== undefined)?.assignee
        node.assignee = boardOwnerOf(node.id) ?? directChat ?? directChild
      }
    }

    let bestActor: string | undefined
    let bestAt = 0
    const consider = (actor: string | undefined, at: number): void => {
      if (actor === undefined || actor === '' || !Number.isFinite(at) || at <= 0) return
      if (at >= bestAt) {
        bestActor = actor
        bestAt = at
      }
    }
    if (node.chat !== undefined) {
      const chat = chatById.get(node.chat)
      if (chat !== undefined) consider(chat.tool, chat.activityAt ?? chat.lastAt)
    }
    for (const post of nodePosts.get(node.id) ?? []) consider(post.lastActor, post.lastActedAt)
    const prsOf = [...(node.pulls ?? []), ...(node.kind === 'pr' ? [pullByNumber.get(Number(node.id.slice('pr:'.length)))].filter((item): item is PullRequest => item !== undefined) : [])]
    for (const pr of prsOf) {
      consider(pr.author, prTime(pr))
      if (pr.lastCommentBy !== undefined && pr.lastCommentAt !== undefined) consider(pr.lastCommentBy, Date.parse(pr.lastCommentAt) || 0)
    }
    const issuesOf = [...(node.issues ?? []), ...(node.kind === 'issue' ? [issueByNumber.get(Number(node.id.slice('issue:'.length)))].filter((item): item is Issue => item !== undefined) : [])]
    for (const issue of issuesOf) {
      consider(issue.author, issueTime(issue))
      if (issue.lastCommentBy !== undefined && issue.lastCommentAt !== undefined) consider(issue.lastCommentBy, Date.parse(issue.lastCommentAt) || 0)
    }
    for (const child of node.children) {
      if (child.lastActor !== undefined && child.lastActedAt !== undefined) consider(child.lastActor, child.lastActedAt)
    }
    if (bestActor !== undefined && bestAt > 0) {
      node.lastActor = bestActor
      node.lastActedAt = bestAt
    }
  }
  resolveActors(root)

  return {
    root: finish(root),
    chats: chats.sort(byLast),
    chip: `${String(needsYou)} need you · ${String(workingNow)} working`,
    ...(boardActivity.length === 0 ? {} : { boardActivity }),
  }
}

/** The node without the build fields. */
function finish(node: Draft): TrackerNode {
  const { unit: _unit, waits: _waits, mapDone: _mapDone, parked: _parked, inMap: _inMap, pulls: _pulls, issues: _issues, children, ...rest } = node
  return { ...rest, children: children.map(finish) }
}
