/**
 * The component set `berberine-main@1` (`main_widget.catalog`): the parts of the page of the main widget. The root
 * `Panel` holds the tabs Widgets, Connect, and Settings, and Quit at the end of the tab bar (`main_widget.panel`).
 * `WidgetTable` is the Widgets tab (`main_widget.widgets`): the tiles, the cards, and the detail view. The status badge,
 * the state viewer, and the actions list are parts of the detail, and a program can also use each one alone.
 * `ModeSwitches`, `WidgetLooks`, `LaunchAtLogin`, `Shortcuts`, `McpPort`, `Advanced` (with `WidgetKit` and `ApprovedAgents`), and `QuitApp` are the
 * sections of the Settings tab (`main_widget.settings`, `dock.look.panel`, `kit.pane.view`, `window_manager.shortcuts.change`). `ConnectApps` is the Connect tab
 * (`connect.wizard`).
 * @module @berberine/shell/main-widget/library
 */
import { useEffect, useState, type ReactNode } from 'react'
import { Power } from 'lucide-react'
import { z } from 'zod'
import { action, createLibrary, defineComponent, useRendererQuery, useTriggerAction } from '@openuidev/react-lang'
import { Button } from '../ui/button.tsx'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs.tsx'
import { useAppQuit } from './call.tsx'
import { ConnectAppsView } from './connect.tsx'
import { ActionListView, StateView, StatusPill } from './parts.tsx'
import { LooksView } from './looks-section.tsx'
import { ActionSchema, StateSchema, StatusSchema, WidgetSchema } from './schema.ts'
import { AdvancedView, ApprovedAgentsView, LaunchAtLoginView, McpPortView, ModeSwitchesView, QuitAppView, WidgetKitView } from './settings.tsx'
import { ShortcutsView } from './shortcuts.tsx'
import { WidgetBoard } from './widget-board.tsx'

// action() gives a wider type than useTriggerAction takes under exactOptionalPropertyTypes; the values are the same.
type TriggerPlan = Parameters<ReturnType<typeof useTriggerAction>>[2]

/** The id of this component set. The page refuses a program of another set, and the default shell refuses this one. */
export const MAIN_CATALOG = 'berberine-main@1'

/** A failure of the page, in the style of the core state views. */
function Problem({ title, detail }: { title: string, detail: string }) {
  return (
    <div className="brne-state brne-state--error" role="alert" data-brne="main-problem">
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  )
}

const Note = defineComponent({
  name: 'Note',
  description: 'One line of muted text.',
  props: z.object({ text: z.string() }),
  component: ({ props }) => <p className="m-0 py-6 text-center text-muted-foreground" data-brne="note">{props.text}</p>,
})

const StatusBadge = defineComponent({
  name: 'StatusBadge',
  description: 'The status of one widget: live, failed, safe-mode, or turned-off.',
  props: z.object({ status: StatusSchema }),
  component: ({ props }) => {
    const status = StatusSchema.safeParse(props.status)
    return status.success ? <StatusPill status={status.data} /> : <Problem title="Unknown status" detail={JSON.stringify(props.status)} />
  },
})

const StateViewer = defineComponent({
  name: 'StateViewer',
  description: 'The state JSON of one widget and its rev. Each level folds and unfolds.',
  props: z.object({ state: StateSchema }),
  component: ({ props }) => {
    const state = StateSchema.safeParse(props.state)
    if (!state.success) return <Problem title="Unknown state" detail={z.prettifyError(state.error)} />
    return (
      <div className="flex flex-col gap-1.5">
        <span className="tabular-nums text-muted-foreground">rev {state.data.rev}</span>
        <StateView data={state.data.data} />
      </div>
    )
  },
})

const ActionList = defineComponent({
  name: 'ActionList',
  description: 'The actions of one widget: name, kind, args, and timeout.',
  props: z.object({ actions: z.array(ActionSchema) }),
  component: ({ props }) => {
    const actions = z.array(ActionSchema).safeParse(props.actions)
    return actions.success ? <ActionListView actions={actions.data} /> : <Problem title="Unknown actions" detail={z.prettifyError(actions.error)} />
  },
})

function WidgetTableView({ widgets, refresh }: { widgets: unknown, refresh: TriggerPlan | undefined }) {
  const trigger = useTriggerAction()
  const query = useRendererQuery()
  // The default of the query is null: the list has not loaded yet. When the first query failed, the list stays null,
  // and the core shows the error with Retry, so the table shows nothing.
  if (widgets === null || widgets === undefined) {
    if (query.errors.length > 0) return null
    return <div className="flex flex-col gap-2 py-1" aria-busy="true" data-brne="widget-table-loading"><div className="brne-skeleton" /><div className="brne-skeleton" /></div>
  }
  if (!Array.isArray(widgets)) return <Problem title="Could not read the widget list" detail={`The host gave ${typeof widgets}, not a list.`} />
  const rows = widgets.map((item: unknown) => ({ item, parsed: WidgetSchema.safeParse(item) }))
  const good = rows.flatMap((row) => (row.parsed.success ? [row.parsed.data] : []))
  const onChanged = (): void => { if (refresh !== undefined) void trigger('', undefined, refresh) }
  const notices = rows.flatMap(({ item, parsed }, index) => parsed.success ? [] : [(
    <Problem key={`bad-${String(index)}`} title={`Could not read the row ${JSON.stringify((item as { slug?: unknown } | null)?.slug ?? index)}`} detail={z.prettifyError(parsed.error)} />
  )])
  return <WidgetBoard widgets={good} notices={notices.length === 0 ? undefined : notices} onChanged={onChanged} />
}

const WidgetTable = defineComponent({
  name: 'WidgetTable',
  description: 'The Widgets tab: one tile for each widget, with an eye for Show or Hide and a switch for Turn on or Turn off. A failed widget is a card with Reload. The body of a tile opens the detail, which reads the query widget for its state, program, actions, source, and rows. widgets is null while the query loads. refresh runs after a control changes a widget.',
  props: z.object({ widgets: z.array(WidgetSchema).nullable(), refresh: action().optional() }),
  component: ({ props }) => <WidgetTableView widgets={props.widgets} refresh={props.refresh as TriggerPlan | undefined} />,
})

/** Run the action plan `refresh` of a component, when the program gives one. */
function useRefresh(refresh: TriggerPlan | undefined): () => void {
  const trigger = useTriggerAction()
  return () => { if (refresh !== undefined) void trigger('', undefined, refresh) }
}

function ModeSwitchesPart({ modes, refresh }: { modes: unknown, refresh: TriggerPlan | undefined }) {
  return <ModeSwitchesView modes={modes} refresh={useRefresh(refresh)} />
}

const ModeSwitches = defineComponent({
  name: 'ModeSwitches',
  description: 'The MCP modes of the Settings tab: one switch for each gated mode, and interact as always on. modes is null while the query loads. refresh runs after a switch.',
  props: z.object({ modes: z.unknown(), refresh: action().optional() }),
  component: ({ props }) => <ModeSwitchesPart modes={props.modes} refresh={props.refresh as TriggerPlan | undefined} />,
})

function WidgetLooksPart({ widgets, refresh }: { widgets: unknown, refresh: TriggerPlan | undefined }) {
  return <LooksView widgets={widgets} refresh={useRefresh(refresh)} />
}

const WidgetLooks = defineComponent({
  name: 'WidgetLooks',
  description: 'The section Icons and colours of the Settings tab: one row for each widget, with its icon square, an icon picker, a colour picker, and Reset. widgets is the answer of the query widgets, null while it loads. refresh runs after each pick.',
  props: z.object({ widgets: z.unknown(), refresh: action().optional() }),
  component: ({ props }) => <WidgetLooksPart widgets={props.widgets} refresh={props.refresh as TriggerPlan | undefined} />,
})

function WidgetKitPart({ kit, refresh }: { kit: unknown, refresh: TriggerPlan | undefined }) {
  return <WidgetKitView kit={kit} refresh={useRefresh(refresh)} />
}

const WidgetKit = defineComponent({
  name: 'WidgetKit',
  description: 'The widget kit of the Settings tab: the status, the kit version, the core, the extras with Add and Remove, the last change, and the refused install scripts. kit is null while the query loads. refresh runs after each control, and each second while a change of the kit runs.',
  props: z.object({ kit: z.unknown(), refresh: action().optional() }),
  component: ({ props }) => <WidgetKitPart kit={props.kit} refresh={props.refresh as TriggerPlan | undefined} />,
})

const ApprovedAgents = defineComponent({
  name: 'ApprovedAgents',
  description: 'The approved agents of the Settings tab. It says that the consent server is not built yet.',
  props: z.object({}),
  component: () => <ApprovedAgentsView />,
})

const McpPort = defineComponent({
  name: 'McpPort',
  description: 'The MCP port of the Settings tab: the port and the path of mcp.json, read only, each with a copy button. port is null while the query loads.',
  props: z.object({ port: z.unknown() }),
  component: ({ props }) => <McpPortView port={props.port} />,
})

function LaunchAtLoginPart({ loginItem, refresh }: { loginItem: unknown, refresh: TriggerPlan | undefined }) {
  return <LaunchAtLoginView loginItem={loginItem} refresh={useRefresh(refresh)} />
}

const LaunchAtLogin = defineComponent({
  name: 'LaunchAtLogin',
  description: 'Launch at login in the Settings tab: one switch and the status from macOS. loginItem is null while the query loads. refresh runs after the switch.',
  props: z.object({ loginItem: z.unknown(), refresh: action().optional() }),
  component: ({ props }) => <LaunchAtLoginPart loginItem={props.loginItem} refresh={props.refresh as TriggerPlan | undefined} />,
})

function ShortcutsPart({ shortcuts, refresh }: { shortcuts: unknown, refresh: TriggerPlan | undefined }) {
  return <ShortcutsView shortcuts={shortcuts} refresh={useRefresh(refresh)} />
}

const Shortcuts = defineComponent({
  name: 'Shortcuts',
  description: 'The section Shortcuts of the Settings tab: Bring all to front and Minimise all, each with its key, Change, Turn off, and Reset. shortcuts is null while the query loads. refresh runs after each control.',
  props: z.object({ shortcuts: z.unknown(), refresh: action().optional() }),
  component: ({ props }) => <ShortcutsPart shortcuts={props.shortcuts} refresh={props.refresh as TriggerPlan | undefined} />,
})

function ConnectAppsPart({ apps, refresh }: { apps: unknown, refresh: TriggerPlan | undefined }) {
  return <ConnectAppsView apps={apps} refresh={useRefresh(refresh)} />
}

const ConnectApps = defineComponent({
  name: 'ConnectApps',
  description: 'The Connect tab: one row for each chat app, with its state, the exact entry or command that Connect writes, and Connect or Disconnect. apps is null while the query loads. refresh runs after each button, each second while a change runs, and each second while the panel shows a row that waits for the first call.',
  props: z.object({ apps: z.unknown(), refresh: action().optional() }),
  component: ({ props }) => <ConnectAppsPart apps={props.apps} refresh={props.refresh as TriggerPlan | undefined} />,
})

const Advanced = defineComponent({
  name: 'Advanced',
  description: 'The widget kit and the approved agents of the Settings tab, under one closed line, Advanced.',
  props: z.object({ children: z.array(z.union([WidgetKit.ref, ApprovedAgents.ref])) }),
  component: ({ props, renderNode }) => <AdvancedView>{renderNode(props.children)}</AdvancedView>,
})

const QuitApp = defineComponent({
  name: 'QuitApp',
  description: 'The last row of the Settings tab: Quit, with the quit path of the menu item of the menu bar icon.',
  props: z.object({}),
  component: () => <QuitAppView />,
})

const tabChildren = [WidgetTable.ref, Note.ref, StatusBadge.ref, StateViewer.ref, ActionList.ref, ModeSwitches.ref, WidgetLooks.ref, WidgetKit.ref, ApprovedAgents.ref, McpPort.ref, LaunchAtLogin.ref, Shortcuts.ref, ConnectApps.ref, Advanced.ref, QuitApp.ref]

const Tab = defineComponent({
  name: 'Tab',
  description: 'One tab of the Panel: its title and its content.',
  props: z.object({ title: z.string(), children: z.array(z.union(tabChildren)) }),
  component: () => null,
})

/**
 * The DOM event of Electron main that makes the panel show its first tab: a second launch opens the panel on the
 * Widgets tab (`main_widget.provisional`). Same name as `PANEL_FIRST_TAB_EVENT` of `apps/desktop/src/berberine-menu-bar.ts`.
 */
const FIRST_TAB_EVENT = 'berberine-panel-first-tab'

/**
 * The DOM event of Electron main that makes the panel show its Connect tab, at the first start of the app
 * (`connect.wizard.first_start`). Same name as `PANEL_CONNECT_TAB_EVENT` of `apps/desktop/src/berberine-menu-bar.ts`.
 */
const CONNECT_TAB_EVENT = 'berberine-panel-connect-tab'
/** The title of the Connect tab in the program of main. Electron main reads it in the active tab to see that the tab shows. */
const CONNECT_TAB_TITLE = 'Connect'

/** The Dose mark of the brand for a light surface (docs/brand/logos/logo-dose-scored.svg): an Ink tablet on Hive. */
function DoseMark() {
  return (
    <svg viewBox="0 0 256 256" className="size-[18px] shrink-0" aria-hidden="true" data-brne="dose-mark">
      <rect width="256" height="256" rx="36" className="fill-hive" />
      <rect x="56" y="72" width="144" height="112" rx="22" className="fill-ink" />
      <rect x="126" y="88" width="4" height="80" rx="1" className="fill-hive" />
    </svg>
  )
}

/**
 * The tabs of the Panel. The first tab opens first, and again at the event {@link FIRST_TAB_EVENT}. The event
 * {@link CONNECT_TAB_EVENT} opens the Connect tab. Quit sits at the end of the tab bar, and it is not a tab
 * (`main_widget.panel`).
 */
function PanelTabs({ title, tabs, render }: { title: string, tabs: { value: string, title: string, children: unknown }[], render: (children: unknown) => ReactNode }) {
  const [active, setActive] = useState('0')
  const appQuit = useAppQuit()
  const connectTab = tabs.find((tab) => tab.title === CONNECT_TAB_TITLE)?.value
  useEffect(() => {
    const first = (): void => { setActive('0') }
    const connect = (): void => { if (connectTab !== undefined) setActive(connectTab) }
    window.addEventListener(FIRST_TAB_EVENT, first)
    window.addEventListener(CONNECT_TAB_EVENT, connect)
    return () => {
      window.removeEventListener(FIRST_TAB_EVENT, first)
      window.removeEventListener(CONNECT_TAB_EVENT, connect)
    }
  }, [connectTab])
  return (
    <Tabs value={active} onValueChange={setActive} data-brne="main-panel">
      <div className="brnem-panel-head">
        <span className="flex items-center gap-2">
          <DoseMark />
          <strong className="font-brand text-[15px] leading-5 font-bold tracking-[-0.01em] text-foreground" data-brne="wordmark">{title}</strong>
        </span>
        <div className="brnem-tabbar">
          <TabsList className="brnem-tabs-list" aria-label={title}>
            {tabs.map((tab) => <TabsTrigger key={tab.value} value={tab.value} data-brne="tab">{tab.title}</TabsTrigger>)}
          </TabsList>
          <Button variant="outline" size="sm" className="brnem-quit" onClick={appQuit.quit} disabled={appQuit.busy} title="Quit berberine" data-brne="quit">
            <Power aria-hidden="true" />{appQuit.busy ? 'Quitting…' : 'Quit'}
          </Button>
        </div>
        {appQuit.error === undefined ? null : <p className="brnem-quit-error" role="alert" data-brne="control-error">{appQuit.error}</p>}
      </div>
      {/* Each tab stays mounted, so a switch of the tab keeps the open rows and a call that waits (main.css hides it). */}
      {tabs.map((tab) => <TabsContent key={tab.value} value={tab.value} forceMount className="brnem-tab-panel" data-brne="tab-panel">{render(tab.children)}</TabsContent>)}
    </Tabs>
  )
}

const Panel = defineComponent({
  name: 'Panel',
  description: 'The page of the main widget: a title, the tabs, and Quit at the end of the tab bar. The first tab opens first. A tab with the title Connect opens at the first start of the app.',
  props: z.object({ title: z.string(), tabs: z.array(Tab.ref) }),
  component: ({ props, renderNode }) => {
    // Each tab is a Tab element node; its props hold the title and the children.
    const tabs = (props.tabs as unknown[]).map((node, index) => {
      const tab = (node as { props?: { title?: unknown, children?: unknown } } | null)?.props
      return { value: String(index), title: typeof tab?.title === 'string' ? tab.title : `Tab ${String(index + 1)}`, children: tab?.children }
    })
    return <PanelTabs title={props.title} tabs={tabs} render={renderNode} />
  },
})

/** The library of `berberine-main@1`. The root is `Panel`. */
export const mainLibrary = createLibrary({
  root: 'Panel',
  components: [Panel, Tab, WidgetTable, Note, StatusBadge, StateViewer, ActionList, ModeSwitches, WidgetLooks, WidgetKit, ApprovedAgents, McpPort, LaunchAtLogin, Shortcuts, ConnectApps, Advanced, QuitApp],
})
