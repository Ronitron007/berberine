/**
 * The view of the tracker (`tracker.page`): the tree on the left, the chats rail on the right, and the card under the
 * tree. A hover links the tree and the rail in both directions: a hover on a node marks its chats in the rail and dims
 * the others, and a hover on a chat marks each node that the chat worked on, with each node above it, and dims the
 * others. A click on a node selects it for the card, and opens or closes a node with children.
 * @module @deepwidgets/shell/tracker/view
 */
import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import {
  Asterisk, ChevronRight, CircleCheck, CircleDashed, Cpu, FileText, Folder, GitFork, GitPullRequest, Hand,
  LayoutDashboard, LoaderCircle, Lock, MessageCircle, MousePointer2, Network, Package, Plug, RefreshCw, Terminal,
  Unlink, type LucideProps,
} from 'lucide-react'
import { usePageVisible } from '@deepwidgets/widget-kit'
import { useCall } from '../main-widget/call.tsx'
import { asView, type NodeState, type SourceName, type TrackerChat, type TrackerLink, type TrackerNode, type TrackerView } from './schema.ts'

type Icon = ComponentType<LucideProps>

/** The icons that a node or a facet of the map file can name. An unknown name shows `folder`. */
const ICONS: Record<string, Icon> = {
  'asterisk': Asterisk, 'circle-check': CircleCheck, 'circle-dashed': CircleDashed, 'cpu': Cpu, 'file-text': FileText,
  'folder': Folder, 'git-fork': GitFork, 'git-pull-request': GitPullRequest, 'hand': Hand, 'layout-dashboard': LayoutDashboard,
  'loader-circle': LoaderCircle, 'lock': Lock, 'message-circle': MessageCircle, 'mouse-pointer-2': MousePointer2,
  'network': Network, 'package': Package, 'plug': Plug, 'terminal': Terminal, 'unlink': Unlink,
}

/** The icon of each state (`tracker.states`). */
const STATE_ICON: Record<NodeState, Icon> = { 'done': CircleCheck, 'active': LoaderCircle, 'needs-you': Hand, 'blocked': Lock, 'todo': CircleDashed }
const STATE_LABEL: Record<NodeState, string> = { 'done': 'done', 'active': 'active', 'needs-you': 'needs you', 'blocked': 'blocked', 'todo': 'to do' }
const TOOL_ICON: Record<TrackerChat['tool'], Icon> = { claude: Asterisk, cursor: MousePointer2, codex: Terminal }

/** The rail shows the chats with an event in the last 7 days (`tracker.page`). */
const RAIL_MS = 7 * 24 * 3_600_000
/** The page runs the query again this often, so the age of each source stays current. */
const POLL_MS = 15_000

const SOURCE_LABEL: Record<SourceName, string> = { docs: 'docs', prs: 'PRs', events: 'chats', machine: 'disk' }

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
  const Kind = node.kind === 'unit' && node.state !== undefined ? STATE_ICON[node.state] : ICONS[node.icon] ?? Folder
  return <Kind className="dwt-icon" aria-hidden="true" />
}

function StateMark({ state }: { state: NodeState }) {
  const Mark = STATE_ICON[state]
  return (
    <span className="dwt-state" data-state={state} title={STATE_LABEL[state]}>
      <Mark className="dwt-icon" aria-hidden="true" />
      <span>{STATE_LABEL[state]}</span>
    </span>
  )
}

/** The roll-up of a facet, a spec, or the root (`tracker.states`): the bar, the done count, needs you, and chats. */
function RollupMarks({ node }: { node: TrackerNode }) {
  const rollup = node.rollup
  if (rollup === undefined) return null
  const share = (count: number): string => `${String(rollup.units === 0 ? 0 : (count / rollup.units) * 100)}%`
  return (
    <span className="dwt-rollup" data-dw="tracker-rollup">
      {rollup.units > 0 && (
        <span className="dwt-bar" aria-hidden="true">
          <span className="dwt-bar-done" style={{ width: share(rollup.done) }} />
          <span className="dwt-bar-active" style={{ width: share(rollup.active) }} />
          <span className="dwt-bar-blocked" style={{ width: share(rollup.blocked) }} />
        </span>
      )}
      {rollup.units > 0 && <span className="dwt-count" data-dw="tracker-done">{rollup.done}/{rollup.units}</span>}
      {rollup.needsYou > 0 && <span className="dwt-count dwt-needs" data-dw="tracker-needs" title="need you"><Hand className="dwt-icon" aria-hidden="true" />{rollup.needsYou}</span>}
      {rollup.chats > 0 && <span className="dwt-count" data-dw="tracker-chats" title="chats"><MessageCircle className="dwt-icon" aria-hidden="true" />{rollup.chats}</span>}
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
}

function NodeRow({ node, depth, props }: { node: TrackerNode, depth: number, props: TreeProps }) {
  const isOpen = props.open.has(node.id)
  const hasChildren = node.children.length > 0
  const marked = props.markedNodes?.has(node.id) === true
  const dimmed = props.markedNodes !== undefined && !marked
  const hovered = props.hoverNode === node.id
  const hoverChats = hovered ? node.chats.flatMap((id) => props.chats.get(id) ?? []) : []
  return (
    <li className="dwt-node" data-kind={node.kind}>
      <div className="dwt-rowwrap">
        <button
          type="button"
          className="dwt-row"
          style={{ paddingLeft: `${String(6 + depth * 14)}px` }}
          data-dw="tracker-node"
          data-id={node.id}
          data-kind={node.kind}
          data-marked={marked ? 'true' : 'false'}
          data-dimmed={dimmed ? 'true' : 'false'}
          data-selected={props.selected === node.id ? 'true' : 'false'}
          aria-expanded={hasChildren ? isOpen : undefined}
          onClick={() => { props.onToggle(node) }}
          onMouseEnter={() => { props.onHover(node.id) }}
          onMouseLeave={() => { props.onHover(undefined) }}
        >
          <ChevronRight className="dwt-chevron" data-open={isOpen ? 'true' : 'false'} style={{ visibility: hasChildren ? 'visible' : 'hidden' }} aria-hidden="true" />
          <NodeIcon node={node} />
          <span className="dwt-text">
            <span className="dwt-line">
              <span className="dwt-name">{node.name}</span>
              {node.state !== undefined && node.kind !== 'unit' && node.kind !== 'chat' && <StateMark state={node.state} />}
              {node.state !== undefined && (node.kind === 'unit' || node.kind === 'chat') && <span className="dwt-state-word" data-state={node.state}>{STATE_LABEL[node.state]}</span>}
              <RollupMarks node={node} />
            </span>
            <span className="dwt-what" data-dw="tracker-what">{node.what}</span>
          </span>
        </button>
        {hovered && hoverChats.length > 0 && (
          <div className="dwt-hoverbox" style={{ marginLeft: `${String(26 + depth * 14)}px` }} data-dw="tracker-hoverbox">
            {hoverChats.slice(0, 6).map((chat) => {
              const Tool = TOOL_ICON[chat.tool]
              return <span key={chat.id} className="dwt-hoverchat"><Tool className="dwt-icon" aria-hidden="true" />{chat.title}</span>
            })}
            {hoverChats.length > 6 && <span className="dwt-hoverchat">{hoverChats.length - 6} more</span>}
          </div>
        )}
      </div>
      {hasChildren && isOpen && (
        <ul className="dwt-list">
          {node.children.map((child) => <NodeRow key={child.id} node={child} depth={depth + 1} props={props} />)}
        </ul>
      )}
    </li>
  )
}

function LinkButton({ link, onOpen }: { link: TrackerLink, onOpen: (target: string) => void }) {
  const target = link.url ?? link.path
  if (target === undefined) return <span className="dwt-linktext" data-dw="tracker-link-text"><span className="dwt-linklabel">{link.label}</span> <code>{link.text}</code></span>
  return <button type="button" className="dwt-link" data-dw="tracker-link" onClick={() => { onOpen(target) }} title={target}>{link.label}</button>
}

function Card({ node, index, chats, onOpen }: { node: TrackerNode | undefined, index: TreeIndex, chats: Map<string, TrackerChat>, onOpen: (target: string) => void }) {
  if (node === undefined) return <section className="dwt-card dwt-card--empty" data-dw="tracker-card-empty">Click a node to see its card.</section>
  const path = withAncestors(index, node.id).reverse().map((id) => index.byId.get(id)?.name ?? id)
  const own = node.chats.flatMap((id) => chats.get(id) ?? [])
  return (
    <section className="dwt-card" data-dw="tracker-card" data-id={node.id}>
      <div className="dwt-path">{path.join(' / ')}</div>
      <div className="dwt-card-title"><NodeIcon node={node} /><strong>{node.name}</strong>{node.state !== undefined && <StateMark state={node.state} />}</div>
      <p className="dwt-card-line">{node.what}</p>
      {node.where !== undefined && <p className="dwt-card-line"><span className="dwt-key">Where</span> {node.where}</p>}
      {node.next !== undefined && <p className="dwt-card-line"><span className="dwt-key">Next</span> {node.next}</p>}
      {own.length > 0 && (
        <ul className="dwt-card-chats" data-dw="tracker-card-chats">
          {own.map((chat) => {
            const Tool = TOOL_ICON[chat.tool]
            return (
              <li key={chat.id} data-dw="tracker-card-chat" data-chat={chat.id}>
                <Tool className="dwt-icon" aria-hidden="true" />
                <span className="dwt-card-chat-title">{chat.title}</span>
                {chat.link !== undefined
                  ? <button type="button" className="dwt-link" onClick={() => { onOpen(chat.link ?? '') }}>Open</button>
                  : chat.resume !== undefined && <code className="dwt-resume" title={chat.folder}>{chat.resume}</code>}
              </li>
            )
          })}
        </ul>
      )}
      {node.links.length > 0 && <div className="dwt-links">{node.links.map((link) => <LinkButton key={`${link.label}:${link.url ?? link.path ?? link.text ?? ''}`} link={link} onOpen={onOpen} />)}</div>}
    </section>
  )
}

function Rail({ chats, now, markedChats, hoverChat, onHover }: { chats: TrackerChat[], now: number, markedChats: Set<string> | undefined, hoverChat: string | undefined, onHover: (id: string | undefined) => void }) {
  const recent = chats.filter((chat) => now - chat.lastAt <= RAIL_MS).sort((a, b) => b.lastAt - a.lastAt)
  return (
    <aside className="dwt-rail" data-dw="tracker-rail">
      <div className="dwt-rail-head">Chats <span className="dwt-muted">last 7 days</span></div>
      {recent.length === 0 && <p className="dwt-rail-empty">No chat in the last 7 days. Add the hook of the tracker to Claude Code (see the README of @deepwidgets/widget-tracker).</p>}
      <ul className="dwt-list">
        {recent.map((chat) => {
          const Tool = TOOL_ICON[chat.tool]
          const marked = markedChats?.has(chat.id) === true || hoverChat === chat.id
          const dimmed = markedChats !== undefined && !markedChats.has(chat.id)
          return (
            <li
              key={chat.id}
              className="dwt-chat"
              data-dw="tracker-chat"
              data-chat={chat.id}
              data-marked={marked ? 'true' : 'false'}
              data-dimmed={dimmed ? 'true' : 'false'}
              onMouseEnter={() => { onHover(chat.id) }}
              onMouseLeave={() => { onHover(undefined) }}
            >
              <div className="dwt-chat-head">
                <Tool className="dwt-icon" aria-hidden="true" />
                <span className="dwt-chat-title">{chat.title}</span>
                <span className="dwt-chat-state" data-state={chat.state}>{STATE_LABEL[chat.state]}</span>
              </div>
              <div className="dwt-chat-line">{chat.needsYou !== undefined ? `NEEDS YOU: ${chat.needsYou}` : chat.statusLine ?? `${chat.status} · ${age(now - chat.lastAt)} ago`}</div>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}

function Header({ view, onRefresh, busy }: { view: TrackerView, onRefresh: () => void, busy: boolean }) {
  const sources: SourceName[] = ['docs', 'prs', 'events', 'machine']
  return (
    <header className="dwt-head" data-dw="tracker-head">
      <Network className="dwt-icon" aria-hidden="true" />
      <strong className="dwt-title">Tracker</strong>
      <span className="dwt-muted dwt-repo" title={view.repo ?? ''}>{view.repo ?? 'no repository'}</span>
      <span className="dwt-sources">
        {sources.map((source) => {
          const error = view.errors[source]
          const at = view.readAt[source]
          return (
            <span key={source} className="dwt-source" data-dw="tracker-source" data-source={source} data-error={error === undefined ? 'false' : 'true'} title={error === undefined ? '' : `${error.error} (since ${age(view.now - error.since)})`}>
              {SOURCE_LABEL[source]} {at === undefined ? '–' : age(view.now - at)}{error === undefined ? '' : ' !'}
            </span>
          )
        })}
        {view.freeBytes !== undefined && <span className="dwt-source">{(view.freeBytes / 1e9).toFixed(0)} GB free</span>}
        {view.lock && <span className="dwt-source" data-dw="tracker-lock"><Lock className="dwt-icon" aria-hidden="true" />lock</span>}
      </span>
      <button type="button" className="dwt-refresh" onClick={onRefresh} disabled={busy} data-dw="tracker-refresh"><RefreshCw className="dwt-icon" aria-hidden="true" />Refresh</button>
    </header>
  )
}

export function TrackerPage({ view: raw, rerun }: { view: unknown, rerun: () => void }) {
  const call = useCall()
  const visible = usePageVisible()
  const view = asView(raw)
  const [open, setOpen] = useState<Set<string> | undefined>(undefined)
  const [selected, setSelected] = useState<string | undefined>(undefined)
  const [hoverNode, setHoverNode] = useState<string | undefined>(undefined)
  const [hoverChat, setHoverChat] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | undefined>(undefined)

  const rerunRef = useRef(rerun)
  rerunRef.current = rerun
  useEffect(() => {
    if (!visible) return undefined
    const timer = setInterval(() => { rerunRef.current() }, POLL_MS)
    return () => { clearInterval(timer) }
  }, [visible])

  const index = useMemo(() => (view?.root == null ? undefined : indexTree(view.root)), [view?.root])
  const chats = useMemo(() => new Map((view?.chats ?? []).map((chat) => [chat.id, chat])), [view?.chats])
  // At the first view, the root and the facets are open.
  const openSet = open ?? new Set(view?.root == null ? [] : [view.root.id, ...view.root.children.filter((child) => child.kind === 'facet').map((child) => child.id)])

  const markedChats = useMemo(() => (hoverNode === undefined ? undefined : new Set(index?.byId.get(hoverNode)?.chats ?? [])), [hoverNode, index])
  const markedNodes = useMemo(() => {
    if (hoverChat === undefined || index === undefined) return undefined
    const marked = new Set<string>()
    for (const id of index.chatNodes.get(hoverChat) ?? []) for (const above of withAncestors(index, id)) marked.add(above)
    return marked
  }, [hoverChat, index])

  if (raw === null || raw === undefined) return <div className="dwt-loading" aria-busy="true" data-dw="tracker-loading">Loading the tracker…</div>
  if (view === undefined) return <div className="dwt-problem" role="alert">The host gave a view of another form.</div>

  const onRefresh = (): void => {
    setBusy(true)
    void call('refresh', {}).then(() => { setTimeout(() => { rerun(); setBusy(false) }, 1500) })
  }
  const onOpen = (target: string): void => {
    void call('open', { target }).then((answer) => { setNotice(answer.ok ? undefined : answer.message) })
  }
  const onToggle = (node: TrackerNode): void => {
    setSelected(node.id)
    if (node.children.length === 0) return
    const next = new Set(openSet)
    if (next.has(node.id)) next.delete(node.id)
    else next.add(node.id)
    setOpen(next)
  }

  return (
    <div className="dwt-root" data-dw="tracker">
      <Header view={view} onRefresh={onRefresh} busy={busy} />
      {notice !== undefined && <div className="dwt-notice" role="status">{notice}</div>}
      <div className="dwt-body">
        <div className="dwt-left">
          {view.repo === null || view.root === null || index === undefined
            ? (
              <div className="dwt-setup" data-dw="tracker-setup">
                <strong>Set the folder of the repository.</strong>
                <span>Open the menu bar panel, then Settings, and fill in Tracker repository. The tracker reads nothing until then.</span>
              </div>
            )
            : (
              <nav className="dwt-tree" data-dw="tracker-tree" aria-label="The work">
                <ul className="dwt-list">
                  <NodeRow node={view.root} depth={0} props={{ index, chats, open: openSet, selected, hoverNode, markedNodes, onToggle, onHover: setHoverNode }} />
                </ul>
              </nav>
            )}
          {index !== undefined && <Card node={selected === undefined ? undefined : index.byId.get(selected)} index={index} chats={chats} onOpen={onOpen} />}
        </div>
        <Rail chats={view.chats} now={view.now} markedChats={markedChats} hoverChat={hoverChat} onHover={setHoverChat} />
      </div>
    </div>
  )
}
