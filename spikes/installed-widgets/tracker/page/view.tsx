/**
 * The view of the tracker (`tracker.page`): the tree or Kanban board on the left, the chats rail on the right, and the
 * card under the workspace. A hover links the tree/board and the rail in both directions: a hover on a node marks its
 * chats in the rail and dims the others, and a hover on a chat marks each node that the chat worked on, with each node
 * above it, and dims the others. A click on a node selects it for the card, and in tree mode opens or closes a node
 * with children.
 *
 * Agent port: the folder of the repository is set here, with the mutation `setRepo` of the widget.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { usePageVisible } from '@berberine/widget-kit'
import { CommentButton, CommentContext, CommentCount, CommentPanel, Comments, useItemKey, useThread, type CommentTarget } from './comments.tsx'
import { useCall } from './call.tsx'
import { buildKanban, collectKanbanCards, type KanbanCard, type KanbanColumnId } from './kanban.ts'
import { matchesChatFilter, shownChildren, type StatusFilter } from './order.ts'
import { highlightParts, searchTree, type SearchResult } from './search.ts'
import {
  Asterisk, Bot, ChevronRight, CircleCheck, CircleDashed, CircleDot, CirclePause, CircleSlash, GitPullRequest, Hand, History,
  iconOf, ListTree, LoaderCircle, Lock, MessageCircle, MessagesSquare, MousePointer2, Network, PanelRightClose, PanelRightOpen,
  RefreshCw, Search, Sparkles, SquareKanban, Terminal, User, type Icon,
} from './icons.tsx'
import {
  asView, type BoardActivity, type NodeAction, type NodeState, type SourceName, type TrackerChat, type TrackerLink, type TrackerNode, type TrackerView,
} from './schema.ts'

/** The folder that the setup form offers first. */
const DEFAULT_REPO = '/Users/rohanmalik/deepWidgets'

type ViewMode = 'tree' | 'kanban'

/** The icon of each state (`tracker.states`). */
const STATE_ICON: Record<NodeState, Icon> = {
  'done': CircleCheck, 'active': LoaderCircle, 'needs-you': Hand, 'blocked': Lock, 'todo': CircleDashed,
  'progress': CircleDot, 'stale': History, 'deferred': CirclePause, 'dropped': CircleSlash,
}
const STATE_LABEL: Record<NodeState, string> = {
  'done': 'done', 'active': 'active', 'needs-you': 'needs you', 'blocked': 'blocked', 'todo': 'to do',
  'progress': 'in progress', 'stale': 'stale', 'deferred': 'deferred', 'dropped': 'dropped',
}
const COLUMN_ICON: Record<KanbanColumnId, Icon> = {
  'needs-you': Hand, 'active': LoaderCircle, 'todo': CircleDashed, 'blocked': Lock, 'done': CircleCheck, 'parked': CirclePause,
}
const TOOL_ICON: Record<TrackerChat['tool'], Icon> = {
  claude: Asterisk, cursor: MousePointer2, codex: Terminal, gemini: Sparkles, grok: Bot, human: User,
}

function actorIcon(actor: string): Icon {
  const key = actor.toLowerCase()
  if (key === 'claude') return Asterisk
  if (key === 'gemini') return Sparkles
  if (key === 'codex') return Terminal
  if (key === 'cursor') return MousePointer2
  if (key === 'grok') return Bot
  return User
}

function actorKind(actor: string): string {
  const key = actor.toLowerCase()
  if (key === 'claude' || key === 'gemini' || key === 'codex' || key === 'cursor' || key === 'grok' || key === 'human') return key
  return 'user'
}

/** The rail shows the chats with an event in the last 7 days (`tracker.page`). */
const RAIL_MS = 7 * 24 * 3_600_000
/** The page runs the query again this often, so the age of each source stays current. */
const POLL_MS = 15_000

const SOURCE_LABEL: Record<SourceName, string> = { docs: 'docs', prs: 'PRs', issues: 'issues', events: 'hook', sessions: 'chats', board: 'board', machine: 'disk' }

/** A time of the day, with the date when it is not today: `14:05`, or `9 Dec 14:05`. */
function clock(ms: number, now: number): string {
  const at = new Date(ms)
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return at.toDateString() === new Date(now).toDateString() ? time : `${at.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`
}

/** An age in plain words: `40 s`, `3 min`, `2 h`, `4 d`. */
function age(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${String(s)} s`
  if (s < 3600) return `${String(Math.round(s / 60))} min`
  if (s < 86_400) return `${String(Math.round(s / 3600))} h`
  return `${String(Math.round(s / 86_400))} d`
}

/** The index of the tree: each node with its parent, and the chat nodes of each chat. */
interface TreeIndex {
  byId: Map<string, TrackerNode>
  parent: Map<string, string>
  chatNodes: Map<string, string[]>
}

function indexTree(root: TrackerNode): TreeIndex {
  const byId = new Map<string, TrackerNode>()
  const parent = new Map<string, string>()
  const chatNodes = new Map<string, string[]>()
  const walk = (node: TrackerNode): void => {
    byId.set(node.id, node)
    if (node.chat !== undefined) chatNodes.set(node.chat, [...(chatNodes.get(node.chat) ?? []), node.id])
    for (const child of node.children) { parent.set(child.id, node.id); walk(child) }
  }
  walk(root)
  return { byId, parent, chatNodes }
}

/** A node and each node above it. */
function withAncestors(index: TreeIndex, id: string): string[] {
  const out: string[] = []
  for (let at: string | undefined = id; at !== undefined; at = index.parent.get(at)) out.push(at)
  return out
}

function NodeIcon({ node }: { node: TrackerNode }) {
  // A unit and a leaf show the icon of their state; the other nodes show the icon of their kind.
  const Kind = node.kind === 'unit' && node.state !== undefined ? STATE_ICON[node.state] : iconOf(node.icon)
  return <Kind className="brnet-icon" aria-hidden="true" />
}

function StateMark({ state }: { state: NodeState }) {
  const Mark = STATE_ICON[state]
  return (
    <span className="brnet-state" data-state={state} title={STATE_LABEL[state]}>
      <Mark className="brnet-icon" aria-hidden="true" />
      <span>{STATE_LABEL[state]}</span>
    </span>
  )
}

function ActorBadge({ actor, title, search }: { actor: string, title?: string, search?: SearchResult }) {
  const Kind = actorIcon(actor)
  return (
    <span className="brnet-actor" data-brne="tracker-actor" data-actor={actorKind(actor)} title={title ?? `Assigned to ${actor}`}>
      <Kind className="brnet-icon" aria-hidden="true" />
      <span><Hit text={actor} search={search} /></span>
    </span>
  )
}

/** The roll-up of a facet, a spec, or the root (`tracker.states`): the bar, the done count, needs you, and chats. */
function RollupMarks({ node }: { node: TrackerNode }) {
  const rollup = node.rollup
  if (rollup === undefined) return null
  const share = (count: number): string => `${String(rollup.units === 0 ? 0 : (count / rollup.units) * 100)}%`
  return (
    <span className="brnet-rollup" data-brne="tracker-rollup">
      {rollup.units > 0 && (
        <span className="brnet-bar" aria-hidden="true">
          <span className="brnet-bar-done" style={{ width: share(rollup.done) }} />
          <span className="brnet-bar-active" style={{ width: share(rollup.active) }} />
          <span className="brnet-bar-blocked" style={{ width: share(rollup.blocked) }} />
        </span>
      )}
      {rollup.units > 0 && <span className="brnet-count" data-brne="tracker-done">{rollup.done}/{rollup.units}</span>}
      {rollup.needsYou > 0 && <span className="brnet-count brnet-needs" data-brne="tracker-needs" title="need you"><Hand className="brnet-icon" aria-hidden="true" />{rollup.needsYou}</span>}
      {rollup.chats > 0 && <span className="brnet-count" data-brne="tracker-chats" title="chats"><MessageCircle className="brnet-icon" aria-hidden="true" />{rollup.chats}</span>}
    </span>
  )
}

interface TreeProps {
  index: TreeIndex
  chats: Map<string, TrackerChat>
  open: Set<string>
  selected: string | undefined
  hoverNode: string | undefined
  markedNodes: Set<string> | undefined
  onToggle: (node: TrackerNode) => void
  onHover: (id: string | undefined) => void
  /** Which items to show: open (not done), all, or done only. */
  statusFilter: StatusFilter
  /** Sort the children of each node by the time of their last update, the newest first, and show that age on each row. */
  byRecency: boolean
  now: number
  /** The search: only the matches and the path to them show, and the path is open. */
  search?: SearchResult
}

/** A text with each match of the search marked. */
function Hit({ text, search }: { text: string, search: SearchResult | undefined }) {
  if (search === undefined) return <>{text}</>
  return <>{highlightParts(text, search.text).map((part, at) => (part.hit ? <mark key={at} className="brnet-hit" data-brne="tracker-hit">{part.text}</mark> : part.text))}</>
}

function NodeRow({ node, depth, props }: { node: TrackerNode, depth: number, props: TreeProps }) {
  const storageKey = useItemKey(node)
  const isOpen = props.open.has(node.id) || props.search?.open.has(node.id) === true
  const children = shownChildren(node, props.statusFilter, props.byRecency, props.search)
  const hasChildren = children.length > 0
  const marked = props.markedNodes?.has(node.id) === true
  const dimmed = props.markedNodes !== undefined && !marked
  const hovered = props.hoverNode === node.id
  const hoverChats = hovered ? node.chats.flatMap((id) => props.chats.get(id) ?? []) : []
  return (
    <li className="brnet-node" data-kind={node.kind}>
      <div className="brnet-rowwrap">
        <button
          type="button"
          className="brnet-row"
          style={{ paddingLeft: `${String(6 + depth * 14)}px` }}
          data-brne="tracker-node"
          data-id={node.id}
          data-kind={node.kind}
          data-marked={marked ? 'true' : 'false'}
          data-dimmed={dimmed ? 'true' : 'false'}
          data-selected={props.selected === node.id ? 'true' : 'false'}
          data-match={props.search?.matched.has(node.id) === true ? 'true' : undefined}
          aria-expanded={hasChildren ? isOpen : undefined}
          onClick={() => { props.onToggle(node) }}
          onMouseEnter={() => { props.onHover(node.id) }}
          onMouseLeave={() => { props.onHover(undefined) }}
        >
          <ChevronRight className="brnet-chevron" data-open={isOpen ? 'true' : 'false'} style={{ visibility: hasChildren ? 'visible' : 'hidden' }} aria-hidden="true" />
          <NodeIcon node={node} />
          <span className="brnet-text">
            <span className="brnet-line">
              <span className="brnet-name"><Hit text={node.name} search={props.search} /></span>
              {storageKey && <CommentCount storageKey={storageKey} />}
              {node.state !== undefined && node.kind !== 'unit' && node.kind !== 'chat' && node.kind !== 'issue' && <StateMark state={node.state} />}
              {node.state !== undefined && (node.kind === 'unit' || node.kind === 'chat' || node.kind === 'issue') && <span className="brnet-state-word" data-state={node.state}>{STATE_LABEL[node.state]}</span>}
              {node.assignee !== undefined && node.kind !== 'chat' && <ActorBadge actor={node.assignee} search={props.search} />}
              {node.lastActor !== undefined && node.kind !== 'chat' && (
                <span className="brnet-last" data-brne="tracker-last-actor" title={node.lastActedAt === undefined ? `Last acted by ${node.lastActor}` : `Last acted by ${node.lastActor} (${age(props.now - node.lastActedAt)} ago)`}>
                  last: <Hit text={node.lastActor} search={props.search} />
                </span>
              )}
              <RollupMarks node={node} />
              {props.byRecency && node.updatedAt !== undefined && <span className="brnet-count" data-brne="tracker-age" title={`updated ${new Date(node.updatedAt).toLocaleString()}`}>{age(props.now - node.updatedAt)}</span>}
            </span>
            <span className="brnet-what" data-brne="tracker-what"><Hit text={node.what} search={props.search} /></span>
          </span>
        </button>
        {hovered && hoverChats.length > 0 && (
          <div className="brnet-hoverbox" data-brne="tracker-hoverbox">
            {hoverChats.slice(0, 6).map((chat) => {
              const Tool = TOOL_ICON[chat.tool]
              return <span key={chat.id} className="brnet-hoverchat"><Tool className="brnet-icon" aria-hidden="true" />{chat.title}</span>
            })}
            {hoverChats.length > 6 && <span className="brnet-hoverchat">{hoverChats.length - 6} more</span>}
          </div>
        )}
      </div>
      {hasChildren && isOpen && (
        <ul className="brnet-list">
          {children.map((child) => <NodeRow key={child.id} node={child} depth={depth + 1} props={props} />)}
        </ul>
      )}
    </li>
  )
}

function KanbanCardItem({
  card,
  selected,
  marked,
  dimmed,
  byRecency,
  now,
  search,
  onSelect,
  onHover,
}: {
  card: KanbanCard
  selected: boolean
  marked: boolean
  dimmed: boolean
  byRecency: boolean
  now: number
  search: SearchResult | undefined
  onSelect: (id: string) => void
  onHover: (id: string | undefined) => void
}) {
  const { node } = card
  const storageKey = useItemKey(node)
  const summary = node.kind === 'chat' ? (node.where ?? node.what) : node.what
  const badge = node.state === 'stale' || node.state === 'deferred' || node.state === 'dropped'
    ? STATE_LABEL[node.state]
    : undefined
  return (
    <button
      type="button"
      className="brnet-kcard"
      data-brne="tracker-kanban-card"
      data-id={node.id}
      data-kind={node.kind}
      data-state={node.state ?? 'todo'}
      data-column={card.column}
      data-selected={selected ? 'true' : 'false'}
      data-marked={marked ? 'true' : 'false'}
      data-dimmed={dimmed ? 'true' : 'false'}
      data-match={search?.matched.has(node.id) === true ? 'true' : undefined}
      onClick={() => { onSelect(node.id) }}
      onMouseEnter={() => { onHover(node.id) }}
      onMouseLeave={() => { onHover(undefined) }}
    >
      <span className="brnet-kcard-head">
        <NodeIcon node={node} />
        <span className="brnet-kcard-name"><Hit text={node.name} search={search} /></span>
        {badge !== undefined && <span className="brnet-state-word" data-state={node.state}>{badge}</span>}
        {byRecency && node.updatedAt !== undefined && (
          <span className="brnet-count" data-brne="tracker-age" title={`updated ${new Date(node.updatedAt).toLocaleString()}`}>{age(now - node.updatedAt)}</span>
        )}
      </span>
      <span className="brnet-kcard-meta">
        {card.context !== '' && <span className="brnet-kcard-ctx" title={card.fullPath}>{card.context}</span>}
        <span className="brnet-kcard-counts">
          {storageKey && <CommentCount storageKey={storageKey} />}
          {card.prCount > 0 && <span className="brnet-count" title="pull requests"><GitPullRequest className="brnet-icon" aria-hidden="true" />{card.prCount}</span>}
          {card.issueCount > 0 && <span className="brnet-count" title="issues"><CircleDot className="brnet-icon" aria-hidden="true" />{card.issueCount}</span>}
          {card.chatCount > 0 && <span className="brnet-count" title="chats"><MessageCircle className="brnet-icon" aria-hidden="true" />{card.chatCount}</span>}
        </span>
      </span>
      {summary !== '' && <span className="brnet-kcard-what"><Hit text={summary} search={search} /></span>}
      {(node.assignee !== undefined || node.lastActor !== undefined) && (
        <span className="brnet-kcard-foot">
          {node.assignee !== undefined && <ActorBadge actor={node.assignee} search={search} />}
          {node.lastActor !== undefined && (
            <span className="brnet-kcard-last" data-brne="tracker-last-actor" title={node.lastActedAt === undefined ? `Last acted by ${node.lastActor}` : `Last acted by ${node.lastActor} · ${new Date(node.lastActedAt).toLocaleString()}`}>
              last: <Hit text={node.lastActor} search={search} />{node.lastActedAt !== undefined ? ` · ${age(now - node.lastActedAt)}` : ''}
            </span>
          )}
        </span>
      )}
    </button>
  )
}

function KanbanBoard({
  root,
  statusFilter,
  byRecency,
  now,
  search,
  selected,
  markedNodes,
  onSelect,
  onHover,
  onShowAll,
}: {
  root: TrackerNode
  statusFilter: StatusFilter
  byRecency: boolean
  now: number
  search: SearchResult | undefined
  selected: string | undefined
  markedNodes: Set<string> | undefined
  onSelect: (id: string) => void
  onHover: (id: string | undefined) => void
  onShowAll: () => void
}) {
  const columns = useMemo(
    () => buildKanban(root, statusFilter, byRecency, search),
    [root, statusFilter, byRecency, search],
  )
  const total = columns.reduce((sum, col) => sum + col.cards.length, 0)
  if (total === 0) {
    return (
      <div className="brnet-empty" data-brne="tracker-kanban-empty">
        <span>{search !== undefined ? 'No match' : statusFilter === 'open' ? 'Everything is done.' : statusFilter === 'done' ? 'Nothing done yet.' : 'No tracked items yet.'}</span>
        {search === undefined && statusFilter !== 'all' && (
          <button type="button" className="brnet-link" onClick={onShowAll}>Show all</button>
        )}
      </div>
    )
  }
  const single = columns.length === 1
  return (
    <div className={single ? 'brnet-kanban brnet-kanban--single' : 'brnet-kanban'} data-brne="tracker-kanban" role="region" aria-label="Kanban board">
      {columns.map((column) => {
        const ColIcon = COLUMN_ICON[column.id]
        return (
          <section key={column.id} className="brnet-kcol" data-brne="tracker-kanban-col" data-column={column.id}>
            <header className="brnet-kcol-head" data-column={column.id}>
              <ColIcon className="brnet-icon" aria-hidden="true" />
              <span className="brnet-kcol-title">{column.label}</span>
              <CommentButton kind="column" id={column.id} name={column.label + ' column'} />
              <span className="brnet-kcol-count">{column.cards.length}</span>
            </header>
            <div className={single ? 'brnet-kcol-body brnet-kcol-body--grid' : 'brnet-kcol-body'}>
              {column.cards.length === 0
                ? <div className="brnet-kcol-empty">None</div>
                : column.cards.map((card) => {
                  const marked = markedNodes?.has(card.node.id) === true
                  const dimmed = markedNodes !== undefined && !marked
                  return (
                    <KanbanCardItem
                      key={card.node.id}
                      card={card}
                      selected={selected === card.node.id}
                      marked={marked}
                      dimmed={dimmed}
                      byRecency={byRecency}
                      now={now}
                      search={search}
                      onSelect={onSelect}
                      onHover={onHover}
                    />
                  )
                })}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function LinkButton({ link, onOpen }: { link: TrackerLink, onOpen: (target: string) => void }) {
  const target = link.url ?? link.path
  if (target === undefined) return <span className="brnet-linktext" data-brne="tracker-link-text"><span className="brnet-linklabel">{link.label}</span> <code>{link.text}</code></span>
  return <button type="button" className="brnet-link" data-brne="tracker-link" onClick={() => { onOpen(target) }} title={target}>{link.label}</button>
}

/** Runs one button of a node or a chat, and gives the refusal text, or undefined. */
type RunAction = (action: NodeAction, why?: string) => Promise<string | undefined>

/**
 * The buttons of a node or a chat: each one does the exact action of its line. Defer and Drop ask for a short why
 * first, because the map keeps it with the state.
 */
function Actions({ actions, onRun, compact = false }: { actions: NodeAction[] | undefined, onRun: RunAction, compact?: boolean }) {
  const [asking, setAsking] = useState<NodeAction | undefined>(undefined)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)
  if (actions === undefined || actions.length === 0) return null
  const run = (action: NodeAction, text?: string): void => {
    setBusy(true)
    void onRun(action, text).then((refusal) => {
      setBusy(false)
      if (refusal === undefined) { setAsking(undefined); setWhy('') }
    })
  }
  const needsWhy = (action: NodeAction): boolean => (action.kind === 'mark' && action.state !== 'done') || action.kind === 'drop-pr'
  return (
    <div className={compact ? 'brnet-actions brnet-actions--compact' : 'brnet-actions'} data-brne="tracker-actions">
      {actions.map((action) => (
        <button
          key={`${action.kind}:${action.label}`}
          type="button"
          className="brnet-link"
          data-brne="tracker-action"
          data-kind={action.kind}
          aria-pressed={asking === action ? true : undefined}
          disabled={busy}
          onClick={(event) => { event.stopPropagation(); if (needsWhy(action)) setAsking(asking === action ? undefined : action); else run(action) }}
        >
          {action.label}
        </button>
      ))}
      {asking !== undefined && (
        <form className="brnet-formrow brnet-why" onSubmit={(event) => { event.preventDefault(); if (why.trim() !== '') run(asking, why.trim()) }}>
          <input className="brnet-input" value={why} placeholder={`Why ${asking.label.toLowerCase()}? One short line.`} maxLength={200} onChange={(event) => { setWhy(event.target.value) }} aria-label="Why" data-brne="tracker-why" autoFocus />
          <button type="submit" className="brnet-link" disabled={busy || why.trim() === ''}>{asking.label}</button>
          <button type="button" className="brnet-link" disabled={busy} onClick={() => { setAsking(undefined) }}>Cancel</button>
        </form>
      )}
    </div>
  )
}

function Card({ node, index, chats, now, onOpen, onRun, onSelect }: { onSelect: (id: string) => void, node: TrackerNode | undefined, index: TreeIndex, chats: Map<string, TrackerChat>, now: number, onOpen: (target: string) => void, onRun: RunAction }) {
  const [showComments, setShowComments] = useState(false)
  const storageKey = useItemKey(node)
  const thread = useThread(storageKey)
  if (node === undefined) return <section className="brnet-card brnet-card--empty" data-brne="tracker-card-empty">Select an item to see details or add a private comment.</section>
  const path = withAncestors(index, node.id).reverse().map((id) => index.byId.get(id)?.name ?? id)
  const related = node.kind === 'unit' || node.kind === 'spec' ? node.children.filter(child => child.kind === 'issue' || child.kind === 'pr') : []
  const own = node.chats.flatMap((id) => chats.get(id) ?? [])
  return (
    <section className="brnet-card" data-brne="tracker-card" data-id={node.id} data-comments={showComments}>
      {!showComments && <div className="brnet-path">{path.join(' / ')}</div>}
      <div className="brnet-card-title">
        <NodeIcon node={node} /><strong>{node.name}</strong>
        {node.state !== undefined && <StateMark state={node.state} />}
        {storageKey && (
          <div className="brnet-seg brnet-item-tabs">
            <button type="button" className="brnet-seg-btn" aria-pressed={!showComments} onClick={() => setShowComments(false)}>Details</button>
            <button type="button" className="brnet-seg-btn" data-brne="tracker-private-comments" aria-pressed={showComments} onClick={() => setShowComments(true)}>
              <Lock className="brnet-icon" aria-hidden="true" />Private comments
              {!!thread.comments?.length && <span className="brnet-seg-count">{thread.comments.length}</span>}
            </button>
          </div>
        )}
      </div>
      <p className="brnet-card-line" title={node.what}>{node.what}</p>
      {storageKey && showComments
        ? <Comments key={storageKey} storageKey={storageKey} name={node.name} thread={thread} />
        : <CardDetails node={node} related={related} own={own} now={now} onSelect={onSelect} onOpen={onOpen} onRun={onRun} />}
    </section>
  )
}

function CardDetails({ node, related, own, now, onSelect, onOpen, onRun }: {
  node: TrackerNode, related: TrackerNode[], own: TrackerChat[], now: number,
  onSelect: (id: string) => void, onOpen: (target: string) => void, onRun: RunAction,
}) {
  return (
    <>
      {related.length > 0 && (
        <div className="brnet-links">
          <span className="brnet-key">Linked</span>
          {related.map(child => (
            <button key={child.id} type="button" className="brnet-link" title={child.what} onClick={() => onSelect(child.id)}>{child.kind === 'pr' ? 'PR ' : ''}{child.name}</button>
          ))}
        </div>
      )}
      {(node.assignee !== undefined || node.lastActor !== undefined) && (
        <div className="brnet-card-actors" data-brne="tracker-card-actors">
          {node.assignee !== undefined && (
            <span className="brnet-card-actor-item"><span className="brnet-key">Owner</span> <ActorBadge actor={node.assignee} /></span>
          )}
          {node.lastActor !== undefined && (
            <span className="brnet-card-actor-item">
              <span className="brnet-key">Last</span>
              <ActorBadge actor={node.lastActor} title={`Last acted by ${node.lastActor}`} />
              {node.lastActedAt !== undefined && (
                <span className="brnet-muted" title={new Date(node.lastActedAt).toLocaleString()}>{age(now - node.lastActedAt)} ago</span>
              )}
            </span>
          )}
        </div>
      )}
      {node.where !== undefined && <p className="brnet-card-line"><span className="brnet-key">Where</span> {node.where}</p>}
      {node.next !== undefined && <p className="brnet-card-line"><span className="brnet-key">Next</span> {node.next}</p>}
      <Actions key={node.id} actions={node.actions} onRun={onRun} />
      {own.length > 0 && (
        <ul className="brnet-card-chats" data-brne="tracker-card-chats">
          {own.map((chat) => {
            const Tool = TOOL_ICON[chat.tool]
            return (
              <li key={chat.id} data-brne="tracker-card-chat" data-chat={chat.id}>
                <Tool className="brnet-icon" aria-hidden="true" />
                <span className="brnet-card-chat-title">{chat.title}</span>
                {chat.link !== undefined
                  ? <button type="button" className="brnet-link" onClick={() => { onOpen(chat.link ?? '') }}>Open</button>
                  : chat.resume !== undefined && <code className="brnet-resume" title={chat.folder}>{chat.resume}</code>}
              </li>
            )
          })}
        </ul>
      )}
      {node.links.length > 0 && <div className="brnet-links">{node.links.map((link) => <LinkButton key={`${link.label}:${link.url ?? link.path ?? link.text ?? ''}`} link={link} onOpen={onOpen} />)}</div>}
    </>
  )
}

function matchesBoardFilter(post: BoardActivity, filter: StatusFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'open') return post.status !== 'done'
  return post.status === 'done'
}

function Rail({
  chats,
  boardActivity,
  now,
  statusFilter,
  markedChats,
  hoverChat,
  hoverBoard,
  onHover,
  onHoverBoard,
  onSelectNode,
  onRun,
  onShowAll,
  onClose,
}: {
  chats: TrackerChat[]
  boardActivity: BoardActivity[]
  now: number
  statusFilter: StatusFilter
  markedChats: Set<string> | undefined
  hoverChat: string | undefined
  hoverBoard: number | undefined
  onHover: (id: string | undefined) => void
  onHoverBoard: (id: number | undefined) => void
  onSelectNode: (id: string) => void
  onRun: RunAction
  onShowAll: () => void
  onClose: () => void
}) {
  const inWindow = chats.filter((chat) => now - chat.lastAt <= RAIL_MS).sort((a, b) => b.lastAt - a.lastAt)
  const recent = inWindow.filter((chat) => matchesChatFilter(chat, statusFilter))
  const posts = boardActivity.filter((post) => matchesBoardFilter(post, statusFilter))
  const totalShown = recent.length + posts.length
  const subtitle = statusFilter === 'open'
    ? `${String(totalShown)} not done`
    : statusFilter === 'done'
      ? `${String(totalShown)} done`
      : `${String(totalShown)} · 7 d`
  return (
    <aside className="brnet-rail" data-brne="tracker-rail">
      <div className="brnet-rail-head">
        <span>Chats</span>
        <span className="brnet-muted brnet-rail-sub">{subtitle}</span>
        <button
          type="button"
          className="brnet-rail-close"
          onClick={onClose}
          title="Hide Chats panel"
          aria-label="Hide Chats panel"
          data-brne="tracker-rail-close"
        >
          <PanelRightClose className="brnet-icon" aria-hidden="true" />
        </button>
      </div>
      {posts.length > 0 && (
        <div className="brnet-rail-section" data-brne="tracker-board-section">
          <div className="brnet-rail-section-head">
            <MessagesSquare className="brnet-icon" aria-hidden="true" />
            <span>Board</span>
            <span className="brnet-muted">{posts.length}</span>
          </div>
          <ul className="brnet-list">
            {posts.map((post) => {
              const owner = post.claimedBy ?? (post.to !== undefined && post.to !== 'any' ? post.to : undefined)
              const target = post.nodes[0]
              const FromIcon = actorIcon(post.from)
              return (
                <li
                  key={post.id}
                  className={target !== undefined ? 'brnet-chat brnet-board-item brnet-board-item--clickable' : 'brnet-chat brnet-board-item'}
                  data-brne="tracker-board-post"
                  data-marked={hoverBoard === post.id ? 'true' : 'false'}
                  onMouseEnter={() => { onHoverBoard(post.id) }}
                  onMouseLeave={() => { onHoverBoard(undefined) }}
                  onClick={() => { if (target !== undefined) onSelectNode(target) }}
                >
                  <div className="brnet-chat-head">
                    <FromIcon className="brnet-icon" aria-hidden="true" />
                    <span className="brnet-board-route">
                      {post.from}{owner !== undefined && owner !== post.from ? ` → ${owner}` : ''}
                    </span>
                    <CommentButton kind="board" id={String(post.id)} name={`Board #${post.id} · ${post.title}`} />
                    <span className="brnet-chat-state" data-state={post.status === 'done' ? 'done' : post.status === 'claimed' ? 'active' : 'needs-you'}>{post.status}</span>
                  </div>
                  <div className="brnet-chat-line">{post.title}</div>
                  <div className="brnet-board-meta">last: {post.lastActor} · {age(now - post.lastActedAt)} ago</div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      {inWindow.length === 0 && posts.length === 0 ? (
        <p className="brnet-rail-empty">No chat in the last 7 days. Add the hook of the tracker to Claude Code (see README.md of the tracker bundle).</p>
      ) : recent.length === 0 && posts.length === 0 ? (
        <div className="brnet-rail-empty">
          <p className="brnet-rail-empty-text">No {statusFilter === 'open' ? 'open' : 'done'} chats in the last 7 days.</p>
          <button type="button" className="brnet-link" onClick={onShowAll}>Show all</button>
        </div>
      ) : recent.length > 0 && (
        <>
          {posts.length > 0 && (
            <div className="brnet-rail-section-head">
              <MessageCircle className="brnet-icon" aria-hidden="true" />
              <span>Sessions</span>
              <span className="brnet-muted">{recent.length}</span>
            </div>
          )}
          <ul className="brnet-list">
            {recent.map((chat) => {
              const Tool = TOOL_ICON[chat.tool]
              const marked = markedChats?.has(chat.id) === true || hoverChat === chat.id
              const dimmed = markedChats !== undefined && !markedChats.has(chat.id)
              return (
                <li
                  key={chat.id}
                  className="brnet-chat"
                  data-brne="tracker-chat"
                  data-chat={chat.id}
                  data-marked={marked ? 'true' : 'false'}
                  data-dimmed={dimmed ? 'true' : 'false'}
                  onMouseEnter={() => { onHover(chat.id) }}
                  onMouseLeave={() => { onHover(undefined) }}
                >
                  <div className="brnet-chat-head">
                    <Tool className="brnet-icon" aria-hidden="true" />
                    <span className="brnet-chat-title">{chat.title}</span>
                    <CommentButton kind="chat" id={chat.id} name={chat.title} />
                    <span className="brnet-chat-state" data-state={chat.state}>{STATE_LABEL[chat.state]}</span>
                  </div>
                  <div className="brnet-chat-line">{chat.needsYou !== undefined ? `${chat.state === 'stale' ? 'STALE' : 'NEEDS YOU'}: ${chat.needsYou}` : chat.statusLine ?? `${chat.status} · ${age(now - chat.lastAt)} ago`}</div>
                  <Actions actions={chat.actions} onRun={onRun} compact />
                </li>
              )
            })}
          </ul>
        </>
      )}
    </aside>
  )
}

function Header({
  view,
  onRefresh,
  busy,
  onFolder,
  showChats,
  onToggleChats,
  chatCount,
  needsYouChats,
}: {
  view: TrackerView
  onRefresh: () => void
  busy: boolean
  onFolder: () => void
  showChats: boolean
  onToggleChats: () => void
  chatCount: number
  needsYouChats: number
}) {
  const sources: SourceName[] = ['docs', 'prs', 'issues', 'events', 'sessions', 'board', 'machine']
  return (
    <header className="brnet-head" data-brne="tracker-head">
      <div className="brnet-head-top">
        <Network className="brnet-icon" aria-hidden="true" />
        <strong className="brnet-title">Tracker</strong>
        <button type="button" className="brnet-repo brnet-muted" title="Change the folder of the repository" onClick={onFolder} data-brne="tracker-folder">{view.repo ?? 'no repository'}</button>
        <button
          type="button"
          className="brnet-head-btn"
          onClick={onToggleChats}
          aria-expanded={showChats}
          data-brne="tracker-toggle-chats"
          title={showChats ? 'Hide the Chats side panel' : 'Show the Chats side panel'}
        >
          {showChats ? <PanelRightClose className="brnet-icon" aria-hidden="true" /> : <PanelRightOpen className="brnet-icon" aria-hidden="true" />}
          <span>{showChats ? 'Hide chats' : 'Show chats'}</span>
          {!showChats && chatCount > 0 && (
            <span className={needsYouChats > 0 ? 'brnet-head-badge brnet-head-badge--needs' : 'brnet-head-badge'}>{chatCount}</span>
          )}
        </button>
        <button type="button" className="brnet-refresh" onClick={onRefresh} disabled={busy} data-brne="tracker-refresh"><RefreshCw className="brnet-icon" aria-hidden="true" />Refresh</button>
      </div>
      <div className="brnet-sources">
        {sources.map((source) => {
          const error = view.errors[source]
          const at = view.readAt[source]
          // A network failure shows once, in the quiet line under the header, not as an error of each source.
          const loud = error !== undefined && view.offline?.sources.includes(source) !== true
          return (
            <span key={source} className="brnet-source" data-brne="tracker-source" data-source={source} data-error={loud ? 'true' : 'false'} title={error === undefined ? '' : `${error.error} (since ${age(view.now - error.since)})`}>
              {SOURCE_LABEL[source]} {at === undefined ? '–' : age(view.now - at)}{loud ? ' !' : ''}
            </span>
          )
        })}
        {view.freeBytes !== undefined && <span className="brnet-source">{(view.freeBytes / 1e9).toFixed(0)} GB free</span>}
        {view.lock && <span className="brnet-source" data-brne="tracker-lock"><Lock className="brnet-icon" aria-hidden="true" />lock</span>}
      </div>
    </header>
  )
}

/** One quiet line when GitHub can not be reached: the tree keeps the data of its last good read. */
function OfflineLine({ view }: { view: TrackerView }) {
  if (view.offline === undefined) return null
  const detail = view.offline.sources.map((source) => view.errors[source]?.error ?? '').join('\n')
  return <div className="brnet-offline" role="status" data-brne="tracker-offline" title={detail}>GitHub unreachable, data from {clock(view.offline.dataFrom, view.now)}</div>
}

/** The form of the folder of the repository. An empty folder clears it: the tracker then reads nothing. */
function FolderForm({ repo, onSet, onCancel }: { repo: string | null, onSet: (folder: string) => Promise<string | undefined>, onCancel: (() => void) | undefined }) {
  const [text, setText] = useState(repo ?? DEFAULT_REPO)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)
  const submit = (folder: string): void => {
    setBusy(true)
    void onSet(folder).then((refusal) => { setBusy(false); setError(refusal) })
  }
  return (
    <form className="brnet-setup" data-brne="tracker-setup" onSubmit={(event) => { event.preventDefault(); submit(text) }}>
      <label htmlFor="brnet-folder"><strong>The folder of the repository</strong></label>
      <span className="brnet-muted">The tracker reads docs/ of origin/main and the PRs of this folder with git and gh.</span>
      <span className="brnet-formrow">
        <input id="brnet-folder" className="brnet-input" value={text} onChange={(event) => { setText(event.target.value) }} spellCheck={false} data-brne="tracker-folder-input" />
        <button type="submit" className="brnet-refresh" disabled={busy} data-brne="tracker-folder-set">Set</button>
        {repo !== null && <button type="button" className="brnet-link" disabled={busy} onClick={() => { submit('') }} data-brne="tracker-folder-clear">Clear</button>}
        {onCancel !== undefined && <button type="button" className="brnet-link" disabled={busy} onClick={onCancel}>Cancel</button>}
      </span>
      {error !== undefined && <span className="brnet-error" role="alert">{error}</span>}
    </form>
  )
}

export function TrackerPage({ view: raw, rerun }: { view: unknown, rerun: () => void }) {
  const call = useCall()
  const visible = usePageVisible()
  const view = asView(raw)
  const [open, setOpen] = useState<Set<string> | undefined>(undefined)
  const [selected, selectNode] = useState<string | undefined>(undefined)
  const [panel, setPanel] = useState<CommentTarget>()
  const setSelected = (id: string | undefined): void => {
    setPanel(undefined)
    selectNode(id)
  }
  const commentContext = useMemo(() => ({ repo: view?.repo ?? '', open: setPanel }), [view?.repo])
  useEffect(() => { setPanel(undefined) }, [view?.repo])
  const [hoverNode, setHoverNode] = useState<string | undefined>(undefined)
  const [hoverChat, setHoverChat] = useState<string | undefined>(undefined)
  const [hoverBoard, setHoverBoard] = useState<number | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('tree')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open')
  const [showChats, setShowChats] = useState(true)
  // The order is in the widget state, so it stays across a reload and an agent can set it. The pick shows at once.
  const [orderPick, setOrderPick] = useState<'map' | 'recent' | undefined>(undefined)
  useEffect(() => { setOrderPick(undefined) }, [view?.order])
  const byRecency = (orderPick ?? view?.order ?? 'map') === 'recent'

  const rerunRef = useRef(rerun)
  rerunRef.current = rerun
  useEffect(() => {
    if (!visible) return undefined
    const timer = setInterval(() => { rerunRef.current() }, POLL_MS)
    return () => { clearInterval(timer) }
  }, [visible])

  const index = useMemo(() => (view?.root == null ? undefined : indexTree(view.root)), [view?.root])
  const chats = useMemo(() => new Map((view?.chats ?? []).map((chat) => [chat.id, chat])), [view?.chats])
  const counts = useMemo(() => {
    if (view?.root == null) return { open: 0, all: 0, done: 0 }
    const cards = collectKanbanCards(view.root)
    let openCount = 0
    let doneCount = 0
    for (const card of cards) {
      if (card.column === 'done') doneCount += 1
      else if (card.column !== 'parked') openCount += 1
    }
    return { open: openCount, all: cards.length, done: doneCount }
  }, [view?.root])

  // At the first view, the root, the facets, and the path to each open item (active or needs you) are open.
  const firstOpen = useMemo(() => {
    if (view?.root == null || index === undefined) return new Set<string>()
    const ids = new Set<string>([view.root.id, ...view.root.children.filter((child) => child.kind === 'facet').map((child) => child.id)])
    for (const node of index.byId.values()) {
      if (node.kind === 'chat' || (node.state !== 'active' && node.state !== 'needs-you')) continue
      for (const above of withAncestors(index, node.id)) if (above !== node.id) ids.add(above)
    }
    return ids
  }, [view?.root, index])
  const openSet = open ?? firstOpen
  // The search lives in the page: no host call per key. An agent can set it with `setSearch`.
  const [query, setQuery] = useState('')
  // It runs only when the agent text changes, so a text that the operator typed stays until then.
  useEffect(() => { setQuery(view?.search ?? '') }, [view?.search])
  const search = useMemo(() => (view?.root == null ? undefined : searchTree(view.root, chats, query)), [view?.root, chats, query])
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
      if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') || (event.key === '/' && !typing)) {
        event.preventDefault()
        searchRef.current?.focus()
        searchRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [])

  const markedChats = useMemo(() => (hoverNode === undefined ? undefined : new Set(index?.byId.get(hoverNode)?.chats ?? [])), [hoverNode, index])
  const markedNodes = useMemo(() => {
    if (index === undefined) return undefined
    if (hoverChat !== undefined) {
      const marked = new Set<string>()
      for (const id of index.chatNodes.get(hoverChat) ?? []) for (const above of withAncestors(index, id)) marked.add(above)
      return marked
    }
    if (hoverBoard !== undefined) {
      const post = view?.boardActivity?.find((item) => item.id === hoverBoard)
      if (post === undefined || post.nodes.length === 0) return undefined
      const marked = new Set<string>()
      for (const id of post.nodes) for (const above of withAncestors(index, id)) marked.add(above)
      return marked
    }
    return undefined
  }, [hoverChat, hoverBoard, index, view?.boardActivity])

  if (raw === null || raw === undefined) return <div className="brnet-loading" aria-busy="true" data-brne="tracker-loading">Loading the tracker…</div>
  if (view === undefined) return <div className="brnet-problem" role="alert">The host gave a view of another form.</div>

  const onRefresh = (): void => {
    setBusy(true)
    void call('refresh', {}).then(() => { setTimeout(() => { rerun(); setBusy(false) }, 1500) })
  }
  const onOpen = (target: string): void => {
    void call('open', { target }).then((answer) => { setNotice(answer.ok ? undefined : answer.message) })
  }
  const onRun: RunAction = async (action, why) => {
    const answer = action.kind === 'open' ? await call('open', { target: action.target })
      : action.kind === 'dismiss' ? await call('dismiss', { chats: action.chats })
        : action.kind === 'drop-pr' ? await call('dropPr', { pr: action.pr, why: why ?? '' })
          : await call('setSpecState', { spec: action.spec, state: action.state, ...(why === undefined ? {} : { why }) })
    const refusal = answer.ok ? undefined : [answer.message, answer.nextStep].filter((text) => text !== undefined).join('. ')
    setNotice(refusal)
    if (answer.ok && action.kind !== 'open') rerun()
    return refusal
  }
  const onSetFolder = async (folder: string): Promise<string | undefined> => {
    const answer = await call('setRepo', { repo: folder })
    if (!answer.ok) return answer.message
    setEditing(false)
    setOpen(undefined)
    setSelected(undefined)
    rerun()
    return undefined
  }
  const onToggle = (node: TrackerNode): void => {
    setSelected(node.id)
    if (shownChildren(node, statusFilter, byRecency, search).length === 0) return
    const next = new Set(openSet)
    if (next.has(node.id)) next.delete(node.id)
    else next.add(node.id)
    setOpen(next)
  }
  const onToggleOrder = (): void => {
    const next = byRecency ? 'map' : 'recent'
    setOrderPick(next)
    void call('setOrder', { order: next }).then((answer) => { if (!answer.ok) setNotice(answer.message); rerun() })
  }

  const rootHasVisible = view.root !== null && shownChildren(view.root, statusFilter, byRecency, search).length > 0
  const boardActivity = view.boardActivity ?? []
  const recentChats = view.chats.filter((chat) => view.now - chat.lastAt <= RAIL_MS && matchesChatFilter(chat, statusFilter))
  const filteredBoard = boardActivity.filter((post) => matchesBoardFilter(post, statusFilter))
  const needsYouChats = recentChats.filter((chat) => chat.state === 'needs-you').length + filteredBoard.filter((post) => post.status === 'open' && (post.kind === 'handoff' || post.kind === 'review')).length
  const onToggleChats = (): void => {
    setShowChats((prev) => {
      if (prev) { setHoverChat(undefined); setHoverBoard(undefined) }
      return !prev
    })
  }

  return (
    <div className="brnet-root" data-brne="tracker">
      <Header
        view={view}
        onRefresh={onRefresh}
        busy={busy}
        onFolder={() => { setEditing(true) }}
        showChats={showChats}
        onToggleChats={onToggleChats}
        chatCount={recentChats.length + filteredBoard.length}
        needsYouChats={needsYouChats}
      />
      <OfflineLine view={view} />
      {notice !== undefined && <div className="brnet-notice" role="status">{notice}</div>}
      <CommentContext.Provider value={commentContext}>
      <div className="brnet-body">
        <div className="brnet-left">
          {view.repo === null || editing
            ? <FolderForm repo={view.repo} onSet={onSetFolder} onCancel={view.repo === null ? undefined : () => { setEditing(false) }} />
            : view.root === null || index === undefined
              ? <div className="brnet-setup" data-brne="tracker-reading" aria-busy="true">Reading {view.repo}…</div>
              : (
                <>
                  <div className="brnet-toolbar" data-brne="tracker-toolbar">
                    <div className="brnet-toolbar-row">
                      <div className="brnet-search" data-brne="tracker-search">
                        <Search className="brnet-icon" aria-hidden="true" />
                        <input
                          ref={searchRef}
                          type="search"
                          className="brnet-search-input"
                          data-brne="tracker-search-input"
                          placeholder="Search names, PRs, issues, chats  ( / or ⌘F )"
                          aria-label="Search the tracker"
                          value={query}
                          onChange={(event) => { setQuery(event.target.value) }}
                          onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); setQuery('') } }}
                        />
                        {search !== undefined && <span className="brnet-count" data-brne="tracker-search-count">{search.matched.size === 1 ? '1 match' : `${String(search.matched.size)} matches`}</span>}
                      </div>
                      <div className="brnet-seg" role="group" aria-label="View mode" data-brne="tracker-view-toggle">
                        <button
                          type="button"
                          className="brnet-seg-btn"
                          aria-pressed={viewMode === 'tree'}
                          data-brne="tracker-view-tree"
                          title="Hierarchy tree view"
                          onClick={() => { setPanel(undefined); setViewMode('tree') }}
                        >
                          <ListTree className="brnet-icon" aria-hidden="true" />
                          <span>Tree</span>
                        </button>
                        <button
                          type="button"
                          className="brnet-seg-btn"
                          aria-pressed={viewMode === 'kanban'}
                          data-brne="tracker-view-kanban"
                          title="Kanban board grouped by status"
                          onClick={() => { setPanel(undefined); setViewMode('kanban') }}
                        >
                          <SquareKanban className="brnet-icon" aria-hidden="true" />
                          <span>Kanban</span>
                        </button>
                      </div>
                      <CommentButton kind="view" id={viewMode} name={viewMode === 'tree' ? 'Tree view' : 'Kanban board'} />
                    </div>
                    <div className="brnet-toolbar-row">
                      <div className="brnet-seg" role="group" aria-label="Filter items by status" data-brne="tracker-status-filter">
                        <button
                          type="button"
                          className="brnet-seg-btn"
                          aria-pressed={statusFilter === 'open'}
                          data-brne="tracker-filter-open"
                          title="Show items that are not done (needs you, active, blocked, to do)"
                          onClick={() => { setStatusFilter('open') }}
                        >
                          <span>Not done</span>
                          <span className="brnet-seg-count">{counts.open}</span>
                        </button>
                        <button
                          type="button"
                          className="brnet-seg-btn"
                          aria-pressed={statusFilter === 'all'}
                          data-brne="tracker-filter-all"
                          title="Show all items, including done, deferred, and dropped"
                          onClick={() => { setStatusFilter('all') }}
                        >
                          <span>All</span>
                          <span className="brnet-seg-count">{counts.all}</span>
                        </button>
                        <button
                          type="button"
                          className="brnet-seg-btn"
                          aria-pressed={statusFilter === 'done'}
                          data-brne="tracker-filter-done"
                          title="Show completed items only"
                          onClick={() => { setStatusFilter('done') }}
                        >
                          <span>Done</span>
                          <span className="brnet-seg-count">{counts.done}</span>
                        </button>
                      </div>
                      {search !== undefined && statusFilter !== 'all' && (
                        <span className="brnet-muted brnet-search-note">Search includes all states</span>
                      )}
                      <button
                        type="button"
                        className="brnet-link brnet-order-btn"
                        onClick={onToggleOrder}
                        aria-pressed={byRecency}
                        data-brne="tracker-order"
                        title={byRecency ? 'The newest update first. Click for the order of the map.' : 'The order of the map. Click for the newest update first.'}
                      >
                        {byRecency ? 'Order: recent' : 'Order: map'}
                      </button>
                    </div>
                  </div>
                  {search !== undefined && search.matched.size === 0
                    ? <div className="brnet-empty" data-brne="tracker-no-match">No match</div>
                    : viewMode === 'kanban'
                      ? (
                        <KanbanBoard
                          root={view.root}
                          statusFilter={statusFilter}
                          byRecency={byRecency}
                          now={view.now}
                          search={search}
                          selected={selected}
                          markedNodes={markedNodes}
                          onSelect={setSelected}
                          onHover={setHoverNode}
                          onShowAll={() => { setStatusFilter('all') }}
                        />
                      )
                      : !rootHasVisible && search === undefined
                        ? (
                          <div className="brnet-empty" data-brne="tracker-tree-empty">
                            <span>{statusFilter === 'open' ? 'Everything is done.' : statusFilter === 'done' ? 'Nothing done yet.' : 'No tracked items yet.'}</span>
                            {statusFilter !== 'all' && <button type="button" className="brnet-link" onClick={() => { setStatusFilter('all') }}>Show all</button>}
                          </div>
                        )
                        : (
                          <nav className="brnet-tree" data-brne="tracker-tree" aria-label="The work">
                            <ul className="brnet-list">
                              <NodeRow node={view.root} depth={0} props={{ index, chats, open: openSet, selected, hoverNode, markedNodes, onToggle, onHover: setHoverNode, statusFilter, byRecency, now: view.now, ...(search === undefined ? {} : { search }) }} />
                            </ul>
                          </nav>
                        )}
                </>
              )}
          {index !== undefined && !editing && (panel
            ? <CommentPanel target={panel} onClose={() => setPanel(undefined)} />
            : <Card key={selected} onSelect={setSelected} node={selected === undefined ? undefined : index.byId.get(selected)} index={index} chats={chats} now={view.now} onOpen={onOpen} onRun={onRun} />)}
        </div>
        {showChats && (
          <Rail
            chats={view.chats}
            boardActivity={boardActivity}
            now={view.now}
            statusFilter={statusFilter}
            markedChats={markedChats}
            hoverChat={hoverChat}
            hoverBoard={hoverBoard}
            onHover={setHoverChat}
            onHoverBoard={setHoverBoard}
            onSelectNode={setSelected}
            onRun={onRun}
            onShowAll={() => { setStatusFilter('all') }}
            onClose={onToggleChats}
          />
        )}
      </div>
      </CommentContext.Provider>
    </div>
  )
}
