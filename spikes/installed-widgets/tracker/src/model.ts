/**
 * The data model of the tracker (spec `tracker`): the inputs that the collector reads, and the tree that the widget
 * state holds. The page of the widget (`page/schema.ts`) reads the same shape.
 * @module
 */

/**
 * The state of one unit, spec, or leaf (`tracker.states`). `progress`: a spec with done units and units not started.
 * `stale`: the only cause of a needs-you or to-do is data that is out of date. `deferred` and `dropped` come from the map.
 */
export type NodeState = 'done' | 'active' | 'needs-you' | 'blocked' | 'todo' | 'progress' | 'stale' | 'deferred' | 'dropped'

/** The states that the map file can give a spec (`tracker.map`). */
export const MAP_STATES = ['done', 'deferred', 'dropped'] as const
export type MapState = typeof MAP_STATES[number]

/** One button of a node or a chat: it opens a target of the state, writes a state into the map, or dismisses chats. */
export type NodeAction =
  | { kind: 'open', label: string, target: string }
  | { kind: 'mark', label: string, spec: string, state: MapState }
  | { kind: 'dismiss', label: string, chats: string[] }
  | { kind: 'drop-pr', label: string, pr: number }

/** The tool or agent provider of a chat or board activity (`tracker.terms`). */
export type ChatTool = 'claude' | 'cursor' | 'codex' | 'gemini' | 'grok' | 'human'

/** The state of a Claude Code chat from its last event (`tracker.chats.claude`). A link chat is `linked`. */
export type ChatStatus = 'working' | 'waiting' | 'idle' | 'needs-you' | 'ended' | 'linked'

/** One kind of tree node (`tracker.terms`). */
export type NodeKind = 'root' | 'facet' | 'spec' | 'unit' | 'pr' | 'issue' | 'chat' | 'loose' | 'missing' | 'parked'

/** One part of the map file (`tracker.map`). */
export type MapPart = MapFacet | MapSpec | MapPr

export interface MapFacet {
  facet: string
  icon?: string
  about?: string
  parts: MapPart[]
}

export interface MapSpec {
  spec: string
  waits?: string
  state?: MapState
  /** A short reason for the state, such as why a spec is deferred. */
  why?: string
}

/** A PR of Loose ends that the operator dropped, such as a draft that another PR replaced. The PR stays open on GitHub. */
export interface MapPr {
  pr: number
  state: 'dropped'
  why?: string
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
  /** The time of the last commit on `origin/main` of each file of `docs/specs/`, `docs/plans/`, and `docs/tasks/`, in ms. */
  fileTimes?: Record<string, number>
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
  /** GitHub login of the PR author. */
  author?: string
  /** GitHub logins of the PR assignees. */
  assignees?: string[]
  /** GitHub login of the latest commenter on the PR. */
  lastCommentBy?: string
  /** ISO timestamp of the latest comment on the PR. */
  lastCommentAt?: string
}

/** One GitHub issue, as the collector keeps it. Of the body, only the first line is kept. */
export interface Issue {
  number: number
  title: string
  url: string
  state: 'open' | 'closed'
  labels: string[]
  createdAt: string
  updatedAt: string
  closedAt?: string
  /** The first line of the body that has text, at most 200 characters. */
  firstLine?: string
  /** GitHub login of the issue author. */
  author?: string
  /** GitHub logins of the issue assignees. */
  assignees?: string[]
  /** GitHub login of the latest commenter on the issue. */
  lastCommentBy?: string
  /** ISO timestamp of the latest comment on the issue. */
  lastCommentAt?: string
}

/** One Message Board (`board`) post, read-only, with parsed references and actor metadata. */
export interface BoardPost {
  id: number
  kind: string
  status: string
  from: string
  to?: string
  claimedBy?: string
  completedBy?: string
  title: string
  refs: string[]
  issueNumbers: number[]
  prNumbers: number[]
  /** Primary spec/unit doc names referenced by the title or first doc ref. */
  docNames: string[]
  createdAt: number
  updatedAt: number
  lastActor: string
  lastActedAt: number
}

/** Summary of a Message Board post linked to the tracked repository, shown in the activity rail. */
export interface BoardActivity {
  id: number
  kind: string
  status: string
  from: string
  to?: string
  claimedBy?: string
  title: string
  lastActor: string
  lastActedAt: number
  /** Tree node IDs matched by this board post. */
  nodes: string[]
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
  /**
   * The time of its last real event, in ms: a message, a prompt, or a wait for the operator. An `idle_prompt` is not one.
   * A dismissal holds until this time changes. Undefined means `lastAt`.
   */
  activityAt?: number
  branches: string[]
  folder?: string
  /** The Open link: from a `Chats:` line. */
  link?: string
  /** The command that opens a Claude Code chat with no link. */
  resume?: string
  /** The PRs of a session of the desktop app: the chat goes under their nodes first. */
  prs?: number[]
  /** The buttons of a chat that needs you or is stale. */
  actions?: NodeAction[]
}

/** One session of the Claude desktop app, as the source `sessions` keeps it. */
export interface AppSession {
  /** The id of the app, `local_<uuid>`. */
  id: string
  /** The id of its Claude Code chat, the session id of the hook. */
  cliSessionId?: string
  title: string
  folder?: string
  /** The time of its last activity, in ms. */
  lastAt: number
  /** The operator wrote after the last turn ended: a turn runs now. */
  working: boolean
  /** The status of the summary after the last turn: `blocked`, `review_ready`, or `completed`. */
  category?: string
  statusLine?: string
  needsYou?: string
  prs: Array<{ number: number, branch?: string, open: boolean }>
  /** Each branch that the session worked on. */
  branches: string[]
  /** The branch of its folder now, such as the branch of its worktree. */
  branch?: string
  /** The transcript of its last message, below the folder of the transcripts. Only the reader uses it. */
  transcript?: string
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
  /** The name of a Lucide icon. The page draws the names of `page/icons.tsx`. */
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
  /** The buttons of the node: the exact action that `next` names. */
  actions?: NodeAction[]
  /**
   * The time of the last update of the node, in ms: its PRs, its chats, and the last commit of its spec, plan, and task
   * files. A parent has the latest time of its children. Undefined when the tracker knows no time.
   */
  updatedAt?: number
  /** Who currently owns or is working on this item (agent provider or GitHub login). */
  assignee?: string
  /** Who last acted on this item (agent provider or GitHub login). */
  lastActor?: string
  /** Timestamp (ms) of the last action by `lastActor`. */
  lastActedAt?: number
  children: TrackerNode[]
}

/** The last error of one source. It stays until a read of the source passes. */
export interface SourceError {
  error: string
  /** The time of the first failed read since the last good one, in ms. */
  since: number
  /** The time of the last good read before the failure, in ms, when the collector knows it. */
  goodAt?: number
}

export const SOURCES = ['docs', 'prs', 'issues', 'events', 'sessions', 'board', 'machine'] as const
export type SourceName = typeof SOURCES[number]

/** The state of the widget `tracker` (`tracker.widget`). It holds no token and no chat text past the two lines. */
export interface TrackerState {
  /** The folder of `tracker.repo`, or null when it is not set. */
  repo: string | null
  root: TrackerNode | null
  chats: TrackerChat[]
  /** Each PR that the collector knows: the open ones, and the merged ones that it saw. */
  prs: PullRequest[]
  /** Each issue that the collector knows: the open ones, and the closed ones that it saw. Undefined before the first read. */
  issues?: Issue[]
  /** The last error of each source that fails now. */
  errors: Partial<Record<SourceName, SourceError>>
  /** The machine lock is held now. */
  lock: boolean
  /** The chip text of the window: `2 need you · 3 working`. */
  chip: string
  /** The chats that the operator dismissed from needs you, with the time of their last event then. A new event ends it. */
  dismissed: Record<string, number>
  /** The order of the tree on the page: the order of the map, or the newest update first. Undefined is `map`. */
  order?: TreeOrder
  /** A search text that an agent set (`setSearch`), for the search field of the page. The page types its own text. */
  search?: string
  /** Recent Message Board handoffs, reviews, and notes linked to this repository. */
  boardActivity?: BoardActivity[]
}

/** The answer of the query `view`: the state with the live part that changes too often to store. */
export interface TrackerView extends TrackerState {
  /** The time of the answer, in ms. */
  now: number
  /** The time of the last good read of each source, in ms. */
  readAt: Partial<Record<SourceName, number>>
  /** The free bytes of the disk of the home folder, or undefined before the first read. */
  freeBytes?: number
  /** GitHub can not be reached: the sources that fail on the network, and the time of the data that the tree shows. */
  offline?: { sources: SourceName[], dataFrom: number }
}

export const TREE_ORDERS = ['map', 'recent'] as const
export type TreeOrder = typeof TREE_ORDERS[number]

export const EMPTY_STATE: TrackerState = { repo: null, root: null, chats: [], prs: [], errors: {}, lock: false, chip: '', dismissed: {} }
