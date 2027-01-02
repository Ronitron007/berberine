import type { BrowserWindow, WebContentsView } from 'electron'
import type { WidgetPageMode } from './berberine-origin.ts'
import type { WidgetBack } from './berberine-window-back.ts'
import type { WidgetBar } from './berberine-window-bar.ts'

export interface LoadDocument {
  readonly url: string
  readonly processId: number
  readonly routingId: number
  done: boolean
}

export interface WidgetWindow {
  readonly window: BrowserWindow
  mode: WidgetPageMode
  stamp: string | undefined
  loads: number
  counted: number
  failures: number[]
  loaded?: true
  onScreen?: boolean
  readonly row: number
  readonly page: WebContentsView
  readonly bar: WidgetBar
  readonly back: WidgetBack
  nativeMove: boolean
  nativeMoving: boolean
  closing: boolean
  nativeMoveTimer?: ReturnType<typeof setTimeout>
  document?: LoadDocument | undefined
  settle?: (() => void) | undefined
}
