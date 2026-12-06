/**
 * The tree of the tracker (`tracker.tree`): a pure function of the docs, the PRs, the events, and the time. It puts each
 * PR and each chat in its place (`tracker.chats.join`), gives each node its state (`tracker.states`) and its plain
 * sentences (`tracker.summary`), and rolls the units up into each facet and the root.
 * @module
 */
import { basename, relative, isAbsolute } from 'node:path'
import type {
  ChatEvent, ChatStatus, ChatTool, DocsModel, MapPart, NodeState, PlanDoc, PullRequest, Rollup, SpecDoc, TrackerChat,
  TrackerLink, TrackerNode, UnitRow,
} from './model.ts'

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
const TOOL_ICON: Record<ChatTool, string> = { claude: 'asterisk', cursor: 'mouse-pointer-2', codex: 'terminal' }
const TOOL_NAME: Record<ChatTool, string> = { claude: 'Claude Code', cursor: 'Cursor', codex: 'Codex' }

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
  events: readonly ChatEvent[]
  now: number
}

/** The result of one build. */
export interface TreeOutput {
  root: TrackerNode
  chats: TrackerChat[]
  chip: string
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
    const branches: string[] = []
    for (const event of list) {
      if (event.cwd !== undefined) folder = event.cwd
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
      branches,
      ...(folder === undefined ? {} : { folder }),
      resume: `claude --resume ${session}`,
    })
  }
  return chats.sort((a, b) => b.lastAt - a.lastAt)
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

const STATE_WORD: Record<NodeState, string> = { 'done': 'Done.', 'active': 'Work goes on.', 'needs-you': 'Needs you.', 'blocked': 'Blocked.', 'todo': 'Not started.' }

/** Where a chat stands: its status line, else its state. */
function chatWhere(chat: TrackerChat): string {
  if (chat.statusLine !== undefined) return chat.statusLine
  const words: Record<ChatStatus, string> = { working: 'Working now.', waiting: 'Waits for you.', idle: 'Idle.', 'needs-you': 'Needs you.', ended: 'Ended.', linked: 'Linked from its PR.' }
  return words[chat.status]
}

/** Mutable parts of a node while the tree is built. */
interface Draft extends TrackerNode {
  /** Unit: its row. Spec: its waits. */
  unit?: UnitRow
  waits?: string
  mapDone?: boolean
  /** The PRs of the node itself. */
  pulls?: PullRequest[]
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
  const nodes = new Map<string, Draft>()

  // ---- spec and unit nodes ----
  function specNode(name: string, part: { waits?: string, state?: 'done' } = {}): Draft {
    const spec = specs.get(name)
    const plan = plans.get(name)
    const links: TrackerLink[] = []
    if (spec !== undefined) links.push({ label: 'Spec', path: spec.file })
    if (plan !== undefined) links.push({ label: 'Plan', path: plan.file })
    const node = draft(`spec:${name}`, 'spec', name, 'file-text', spec?.first, links)
    if (part.waits !== undefined) node.waits = part.waits
    if (part.state === 'done') node.mapDone = true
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
      nodes.set(child.id, child)
      unitsByName.set(unit.name, [...(unitsByName.get(unit.name) ?? []), child])
      node.children.push(child)
    }
    nodes.set(node.id, node)
    return node
  }

  const mapped = new Set<string>()
  function facetNode(part: MapPart, path: string): Draft {
    if ('spec' in part) {
      if (!specs.has(part.spec)) {
        loose.children.push(draft(`missing:${part.spec}`, 'missing', part.spec, 'file-text', `The map file names the spec ${part.spec}, but docs/specs/ has no spec with that name.`))
        return draft(`missing-place:${part.spec}`, 'missing', part.spec, 'file-text', undefined)
      }
      mapped.add(part.spec)
      return specNode(part.spec, part)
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
    ;(owner ?? loose).children.push(node)
  }

  // ---- chats (`tracker.chats.join`) ----
  const chats = claudeChats(input.events, repo, now)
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
    // Step 3: a chat with no branch, or a branch that matches nothing, goes into Loose ends.
    if (chat.branches.length === 0) { put(loose, chat); continue }
    for (const branch of chat.branches) put(placeOf(branch), chat)
  }
  // `tracker.chats.other` and `tracker.chats.link`: the links of a PR. A Claude Code link goes to a hook chat of the
  // PR with no link; each other link is a chat of its own.
  for (const pr of pulls) {
    const node = prNode.get(pr.number) ?? prOwner.get(pr.number)
    if (node === undefined) continue
    for (const link of pr.chatLinks) {
      const tool = linkTool(link)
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
  root.children = [...facets, loose]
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
  const openIn = (node: Draft): boolean => (node.pulls ?? []).some((pr) => pr.state === 'open') || node.children.some((child) => child.kind === 'pr' && child.state === 'active')

  function baseState(node: Draft): NodeState | undefined {
    const inChats = subtreeChats(node)
    if (inChats.some((chat) => chat.state === 'needs-you')) return 'needs-you'
    if (node.kind === 'pr') return node.state
    if (node.kind === 'unit') {
      const mine = node.pulls ?? []
      if (mine.some((pr) => pr.state === 'merged') && !mine.some((pr) => pr.state === 'open')) return 'done'
    }
    if (node.kind === 'spec') {
      const units = node.children.filter((child) => child.kind === 'unit')
      if (node.mapDone === true || (units.length > 0 && units.every((unit) => unit.state === 'done'))) return 'done'
    }
    const open = node.kind === 'unit' ? openIn(node) : node.kind === 'spec' ? openIn(node) || node.children.some((child) => child.kind === 'unit' && openIn(child)) : false
    if (open || inChats.some((chat) => now - chat.lastAt <= ACTIVE_MS)) return 'active'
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

  // ---- where it stands, the next step, the icons, and the roll-ups ----
  for (const node of unitsAndSpecs) {
    const latest = subtreeChats(node).filter((chat) => chat.statusLine !== undefined).sort((a, b) => b.lastAt - a.lastAt)[0]
    const open = (node.pulls ?? []).find((pr) => pr.state === 'open')
    const merged = (node.pulls ?? []).find((pr) => pr.state === 'merged')
    if (node.kind === 'unit') {
      node.where = latest?.statusLine ?? (open !== undefined ? `PR #${String(open.number)}: ${prWhere(open)}` : merged !== undefined ? `PR #${String(merged.number)} merged.` : STATE_WORD[node.state ?? 'todo'])
      node.icon = node.state === 'done' ? 'circle-check' : 'circle-dashed'
    }
    const waiting = subtreeChats(node).find((chat) => chat.state === 'needs-you')
    const needs = node.kind === 'unit' ? node.unit?.needs ?? [] : node.waits === undefined ? [] : [node.waits]
    const next: Record<NodeState, string> = {
      'needs-you': waiting?.needsYou ?? 'Answer the chat that waits for you.',
      'active': open === undefined ? 'Wait for the chat to open its PR.' : `Read and merge PR #${String(open.number)} when its checks pass.`,
      'blocked': `Finish ${needs.filter((name) => !isDone(name)).join(', ')} first.`,
      'todo': node.kind === 'unit' ? `Start a chat on the branch rohan/${node.name}.` : 'Write the plan of this spec.',
      'done': 'Nothing. It is done.',
    }
    node.next = next[node.state ?? 'todo']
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
    const walk = (item: Draft): void => { if (item.kind === 'unit') units.push(item); for (const child of item.children) walk(child) }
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
    if (node.kind === 'root' || node.kind === 'facet' || node.kind === 'spec' || node.kind === 'loose') node.rollup = rollup(node)
    for (const child of node.children) containers(child)
  }
  containers(root)

  const needsYou = root.rollup?.needsYou ?? 0
  const working = chats.filter((chat) => chat.status === 'working' && now - chat.lastAt <= ACTIVE_MS).length
  return { root: finish(root), chats: chats.sort((a, b) => b.lastAt - a.lastAt), chip: `${String(needsYou)} need you · ${String(working)} working` }
}

/** The node without the build fields. */
function finish(node: Draft): TrackerNode {
  const { unit: _unit, waits: _waits, mapDone: _mapDone, pulls: _pulls, children, ...rest } = node
  return { ...rest, children: children.map(finish) }
}
