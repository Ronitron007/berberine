/**
 * The data model of the tracker (spec `tracker`): the inputs that the collector reads, and the tree that the widget
 * state holds. The page of `tracker` in `@deepwidgets/shell` reads the same shape.
 * @module
 */

/** The state of one unit, spec, or leaf (`tracker.states`). */
export type NodeState = 'done' | 'active' | 'needs-you' | 'blocked' | 'todo'

/** The tool of a chat (`tracker.terms`). */
export type ChatTool = 'claude' | 'cursor' | 'codex'

/** The state of a Claude Code chat from its last event (`tracker.chats.claude`). A link chat is `linked`. */
export type ChatStatus = 'working' | 'waiting' | 'idle' | 'needs-you' | 'ended' | 'linked'

/** One kind of tree node (`tracker.terms`). */
export type NodeKind = 'root' | 'facet' | 'spec' | 'unit' | 'pr' | 'chat' | 'loose' | 'missing'

/** One part of the map file (`tracker.map`). */
export type MapPart = MapFacet | MapSpec

export interface MapFacet {
  facet: string
  icon?: string
  about?: string
  parts: MapPart[]
}

export interface MapSpec {
  spec: string
  waits?: string
  state?: 'done'
}

/** One spec of `docs/specs/`. */
export interface SpecDoc {
  name: string
  file: string
  /** The first sentence of the spec, or undefined. */
  first?: string
}

/** One unit row of the table `## Units` of a plan. */
export interface UnitRow {
  name: string
  /** The first sentence of the cell "Change", with the backticks removed. */
  change?: string
  /** The names in the cell "Needs". */
  needs: string[]
}

/** One plan of `docs/plans/`. */
export interface PlanDoc {
  /** The name of the spec: the plan heading name `<spec>.plan` without `.plan`. */
  spec: string
  file: string
  units: UnitRow[]
}

/** What the collector reads from `docs/` of `origin/main`. */
export interface DocsModel {
  map: MapPart[]
  specs: SpecDoc[]
  plans: PlanDoc[]
  /** The task file of each unit, by unit name. */
  tasks: Record<string, string>
}

/** One pull request, as the collector keeps it. The body stays out; only its chat links are kept. */
export interface PullRequest {
  number: number
  title: string
  url: string
  branch: string
  state: 'open' | 'merged'
  draft: boolean
  /** `APPROVED`, `CHANGES_REQUESTED`, `REVIEW_REQUIRED`, or undefined. */
  review?: string
  /** The roll-up of the checks of the last commit: `SUCCESS`, `FAILURE`, `PENDING`, ..., or undefined. */
  checks?: string
  /** `MERGEABLE`, `CONFLICTING`, or `UNKNOWN`. */
  mergeable?: string
  mergedAt?: string
  updatedAt: string
  /** The links of the line `Chats:` of the body, and the agent link of a Cursor PR. */
  chatLinks: string[]
}

/** One line of the events file (`tracker.chats.claude`). */
export interface ChatEvent {
  session: string
  event: 'SessionStart' | 'UserPromptSubmit' | 'Notification' | 'Stop' | 'SessionEnd'
  at: number
  cwd?: string
  branch?: string
  status?: string
  needsYou?: string
  /** The `notification_type` of a Notification, such as `permission_prompt` or `idle_prompt`. */
  notificationType?: string
}

/** One chat in the state. */
export interface TrackerChat {
  /** `claude:<session id>`, or `link:<url>` for a chat that only a PR names. */
  id: string
  tool: ChatTool
  title: string
  status: ChatStatus
  state: NodeState
  statusLine?: string
  needsYou?: string
  /** The time of its last event, in ms. A link chat has the time of its PR. */
  lastAt: number
  branches: string[]
  folder?: string
  /** The Open link: from a `Chats:` line. */
  link?: string
  /** The command that opens a Claude Code chat with no link. */
  resume?: string
}

/** One link of the card. `url` opens in the browser; `path` is a file of the repository. */
export interface TrackerLink {
  label: string
  url?: string
  path?: string
  /** Text to show, such as a branch name, when nothing opens. */
  text?: string
}

/** The roll-up of a facet, a spec, the root, or Loose ends (`tracker.states`). */
export interface Rollup {
  /** The units that are done. */
  done: number
  /** All units. */
  units: number
  active: number
  blocked: number
  /** The chats under it that need the operator. */
  needsYou: number
  /** The chats under it. */
  chats: number
}

/** One node of the tree (`tracker.tree`). */
export interface TrackerNode {
  /** `root`, `facet:<path>`, `spec:<name>`, `unit:<name>`, `pr:<number>`, `chat:<parent id>:<chat id>`, `loose`, `missing:<name>`. */
  id: string
  kind: NodeKind
  name: string
  /** The name of a `lucide-react` icon. */
  icon: string
  /** The plain sentence "what it is" (`tracker.summary`). "No summary" when there is none. */
  what: string
  /** The plain sentence "where it stands". */
  where?: string
  /** The next step, for the card. */
  next?: string
  state?: NodeState
  rollup?: Rollup
  /** The chat ids under this node, with its own chat. */
  chats: string[]
  /** The chat of a chat node. */
  chat?: string
  links: TrackerLink[]
  children: TrackerNode[]
}

/** The last error of one source. It stays until a read of the source passes. */
export interface SourceError {
  error: string
  /** The time of the first failed read since the last good one, in ms. */
  since: number
}

export const SOURCES = ['docs', 'prs', 'events', 'machine'] as const
export type SourceName = typeof SOURCES[number]

/** The state of the widget `tracker` (`tracker.widget`). It holds no token and no chat text past the two lines. */
export interface TrackerState {
  /** The folder of `tracker.repo`, or null when it is not set. */
  repo: string | null
  root: TrackerNode | null
  chats: TrackerChat[]
  /** Each PR that the collector knows: the open ones, and the merged ones that it saw. */
  prs: PullRequest[]
  /** The last error of each source that fails now. */
  errors: Partial<Record<SourceName, SourceError>>
  /** The machine lock is held now. */
  lock: boolean
  /** The chip text of the window: `2 need you · 3 working`. */
  chip: string
}

/** The answer of the query `view`: the state with the live part that changes too often to store. */
export interface TrackerView extends TrackerState {
  /** The time of the answer, in ms. */
  now: number
  /** The time of the last good read of each source, in ms. */
  readAt: Partial<Record<SourceName, number>>
  /** The free bytes of the disk of the home folder, or undefined before the first read. */
  freeBytes?: number
}

export const EMPTY_STATE: TrackerState = { repo: null, root: null, chats: [], prs: [], errors: {}, lock: false, chip: '' }
