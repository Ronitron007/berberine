import { DOCK_URL } from './berberine-dock.ts'
import { causeWord } from './berberine-failures.ts'
import type { FailurePart, PageFailure } from './berberine-failures.ts'
import { PANEL_URL } from './berberine-menu-bar.ts'
import { slugOfHost } from './berberine-origin.ts'
import { RENDER_CHECK_HOST } from './berberine-render-check.ts'
import { SETUP_URL } from './berberine-setup-window.ts'
import { SWITCHER_URL } from './berberine-switcher.ts'
import { WIDGET_BAR_URL } from './berberine-window-bar.ts'

const REPLACED_LOAD = -3
const UNCAUGHT = /^Uncaught (?:\(in promise\) )?(\w*)/u
const placeOf = ({ host, pathname }: URL): string => host + pathname
const PART_OF_PAGE: ReadonlyMap<string, FailurePart> = new Map([
  [placeOf(new URL(DOCK_URL)), 'dock'], [placeOf(new URL(PANEL_URL)), 'panel'], [placeOf(new URL(SETUP_URL)), 'setup'], [placeOf(new URL(SWITCHER_URL)), 'switcher'],
])

export function pageOf(address: string): Pick<PageFailure, 'part' | 'widget'> | undefined {
  if (address === WIDGET_BAR_URL) return { part: 'header' }
  const url = URL.parse(address)
  if (url?.protocol !== 'dsh-app:' || url.host === RENDER_CHECK_HOST) return undefined
  const part = PART_OF_PAGE.get(placeOf(url))
  if (part !== undefined) return { part }
  const widget = slugOfHost(url.host)
  return widget === undefined ? { part: 'other' } : { part: 'widget', widget }
}

interface PageContents {
  getURL(): string
  on(event: 'render-process-gone', listener: (event: unknown, details: { readonly reason: string }) => void): unknown
  on(event: 'did-fail-load', listener: (event: unknown, code: number, description: string, address: string, isMainFrame: boolean) => void): unknown
  on(event: 'console-message', listener: (details: { readonly level: string, readonly message: string }) => void): unknown
}
export interface PageSource {
  on(event: 'will-quit', listener: () => void): unknown
  on(event: 'web-contents-created', listener: (event: unknown, contents: PageContents) => void): unknown
}

export function watchPages(app: PageSource, record: (failure: PageFailure) => void): void {
  let isQuitting = false
  app.on('will-quit', () => { isQuitting = true })
  app.on('web-contents-created', (_event, contents) => {
    const failed = (failure: PageFailure['failure'], cause: unknown, address = contents.getURL()): void => {
      const page = pageOf(address)
      if (page !== undefined && !isQuitting) record({ place: 'page', failure, cause: causeWord(cause), ...page })
    }
    contents.on('render-process-gone', (_gone, { reason }) => { if (reason !== 'clean-exit') failed('gone', reason) })
    contents.on('did-fail-load', (_failed, code, description, address, isMainFrame) => { if (isMainFrame && code !== REPLACED_LOAD) failed('load', description, address) })
    contents.on('console-message', ({ level, message }) => {
      const uncaught = level === 'error' ? UNCAUGHT.exec(message) : null
      if (uncaught !== null) failed('script', uncaught[1])
    })
  })
}
