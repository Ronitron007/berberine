/**
 * The widget type file (`widget_phase2.creation.gates`): the API that a widget bundle sees.
 * A widget imports it with `import type { WidgetContext } from 'berberine:widget'`.
 * The types follow `@berberine/widgets` (the runtime) and the Cordis timer service.
 */
declare module 'berberine:widget' {
  import type { z } from 'zod'

  /** What a handler gets as `w`. */
  export interface WidgetScope<S> {
    /** The state of this call: the stored state with the changes of this call. */
    readonly state: S
    /**
     * Change the state of this call with a synchronous transform. Only a mutation can write. The runtime stores the
     * changes in one write when the handler ends with success. A throw or a timeout stores nothing.
     */
    update(fn: (state: S) => S): Promise<S>
    /** Aborted at the timeout of the call. */
    readonly signal: AbortSignal
    /**
     * spike data_identity: the data of this widget (Gmail and others), when the operator granted it. The runtime binds
     * it to this widget. A handler never names itself. The widget never sees a key or a token.
     */
    readonly data: {
      status(): Promise<unknown>
      requestGrant(operations: readonly string[]): Promise<unknown>
      read(operation: string, args?: unknown): Promise<unknown>
      revokeGrant(): Promise<unknown>
    } | undefined
    /**
     * Ask for the eye of the user. Only a mutation can ask: in a query it throws, as a write does. The runtime stores the
     * request with the changes of the call when the handler ends with success. A throw or a timeout stores nothing. The
     * request acts only while the window is minimised: its item in the dock jiggles one time and keeps a dot until the
     * window opens. While the dot shows, a request within 10 s of the last one does nothing. A window on screen
     * shows nothing. Ask for an event that needs the user, not for each state change.
     */
    attention(): void
  }

  /** One action. A user click and an agent call run the same action. */
  export interface WidgetAction<S, A = unknown> {
    /** Letters, digits, and `_`. It starts with a letter. */
    name: string
    kind: 'query' | 'mutation'
    /** The zod schema of the args. The runtime checks the args before the call. */
    args?: z.ZodType<A>
    /** The call limit in ms. The default is 5000. */
    timeoutMs?: number
    handler(args: A, w: WidgetScope<S>): unknown
  }

  /**
   * The first window data of a new widget. The operator can change the layer, the lock, the place, and a size of a
   * resizable window. A reinstall, a reload, or a Turn on keeps the window as it is: a change here applies only to a
   * slug that has no window yet. In the app, a header of 28 points with the title and the controls of the operator is
   * on top of the window. The page starts under the header, and the header never covers the page. `width` and `height`
   * are the size of the page. The header shows the title, so the page does not show the title again. The menu of the
   * header opens over the top-right corner of the page, 184 by 106 points. Its Minimise puts the window in the dock at
   * the right edge of the screen: on hover, its item shows the title and the value of the state key that `chip` names.
   */
  export interface WidgetWindow {
    /** 'top': above each app window, on each desktop. 'normal': on one desktop, and app windows can cover it. Default 'top'. */
    layer?: 'top' | 'normal'
    /** The width in points, a whole number from 80 to 4096. Default 320. */
    width?: number
    /** The height in points, a whole number from 80 to 4096. Default 300. */
    height?: number
    /** true: the operator can resize the window at its edges. Default false. */
    resizable?: boolean
    /**
     * The name of one key of the state, for example 'count'. While the window is minimised, its item in the dock
     * shows the live value of this key next to the title on hover. Without it, the item shows only the title. A
     * reinstall can change it.
     */
    chip?: string
    /**
     * The icon of the widget on its tile and in the dock: `{ lucide: 'bell' }` with the name of a Lucide icon (see
     * lucide.dev/icons), or `{ glyph: 'Q' }` with one or two characters of letters, digits, or marks, at most 8 code
     * points in all. An emoji is not a glyph. Default: a glyph of the first letter or digit of the title. A reinstall can
     * change it. The choice of the operator in the Settings tab wins over it.
     */
    icon?: { lucide: string } | { glyph: string }
    /**
     * The colour of the square under the icon, a hex colour '#RRGGBB'. The icon is Ink or Flashbang, the one with the
     * higher contrast. Default: a colour from a hash of the slug. A reinstall can change it. The choice of the operator
     * wins over it.
     */
    color?: string
  }

  /** A widget definition. */
  export interface WidgetDef<S, T extends readonly unknown[] = readonly unknown[]> {
    /** Lowercase letters, digits, and `-`. At most 63 characters. */
    slug: string
    title: string
    /** The seed OpenUI Lang text. See widget_guide. */
    program: string
    /**
     * The id of the component set of the program. The default is `shadcn-widgets@1`, the set of the shared page.
     * A widget with a page sets it to the `CATALOG_ID` of `page/child.tsx`. See widget_guide with mode "library".
     */
    catalog?: string
    /** The first window data of a new widget. A bad value fails the registration. */
    window?: WidgetWindow
    initialState: S
    timeoutMs?: number
    actions: { readonly [K in keyof T]: WidgetAction<S, T[K]> }
  }

  export interface Widgets {
    /** Register the one widget of this bundle. The registration ends when the widget stops. */
    register<S, const T extends readonly unknown[]>(def: WidgetDef<S, T>): () => Promise<void>
    /**
     * Write the state outside a call, for example from a timer. It waits behind the running mutations and stores at
     * once. In a handler, a write to the slug of the call changes the state of the call.
     */
    update<S>(slug: string, fn: (state: S) => S, options?: { by?: string }): Promise<S>
    /**
     * Ask for the eye of the user outside a call, for example from a timer. It stores at once. In a handler, a request
     * for the slug of the call is a part of the call, as w.attention() is. The limit of 10 s and the effect in the dock
     * are those of w.attention().
     */
    attention(slug: string): Promise<void>
  }

  export interface Logger {
    debug(...args: unknown[]): void
    info(...args: unknown[]): void
    warn(...args: unknown[]): void
    error(...args: unknown[]): void
  }

  /** The `ctx` of a widget bundle: inject `['widgets', 'timer']`. */
  export interface WidgetContext {
    readonly widgets: Widgets
    readonly logger: Logger
    /** Run `callback` once after `ms`. The timer stops with the widget. */
    timeout(callback: () => void, ms: number): () => void
    /** Run `callback` every `ms`. The timer stops with the widget. */
    interval(callback: () => void, ms: number): () => void
    /** Run `execute` now. Its disposer runs when the widget stops. */
    effect(execute: () => (() => void) | Promise<() => void>, label?: string): () => Promise<void>
  }
}
