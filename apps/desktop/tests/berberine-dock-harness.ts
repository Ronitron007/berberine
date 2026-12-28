import { afterEach, vi } from 'vitest'
import type { Mock } from 'vitest'
import { dockLayout } from '../src/berberine-dock-place.ts'
import { WIDGET_DOCK_IPC } from '../src/berberine-dock-protocol.ts'
import { WidgetDock } from '../src/berberine-dock.ts'
import { fake } from './berberine-dock-electron.ts'
import type { FakeWindow } from './berberine-dock-electron.ts'

afterEach(() => {
  vi.useRealTimers()
  fake.windows.length = 0
  fake.menus.length = 0
})

export const entry = (slug: string, minimisedAt: number, attentionAt?: number) => ({ slug, title: slug, value: '', look: undefined, minimisedAt, attentionAt })
export const START = 1_000_000
export const AWAY = { x: 0, y: 0 }
export const area = fake.area
export const edgeAt = (count: number) => ({ x: area.x + area.width - 1, y: dockLayout(area, count, false).bounds.y + 4 })
export const make = (entries: ReturnType<typeof entry>[], settings?: (slug: string) => void, hides = true) => {
  vi.useFakeTimers({ now: START })
  const open: Mock<(slug: string) => void> = vi.fn()
  const turnOff: Mock<(slug: string) => void> = vi.fn()
  let cursor = AWAY
  const dock = new WidgetDock({ open, turnOff, settings }, () => cursor, 'bar-preload.cjs')
  if (hides) dock.setHides(true)
  dock.setItems(entries)
  const window = fake.windows.at(-1)
  if (window === undefined) throw new Error('the dock made no window')
  const point = (at: { x: number; y: number }, ms: number) => { cursor = at; vi.advanceTimersByTime(ms) }
  const sender = window.webContents
  const command = (value: unknown, from: { sender: unknown; senderFrame: unknown } = { sender, senderFrame: sender.mainFrame }) => {
    fake.listeners.get(WIDGET_DOCK_IPC.command)?.(from, value)
  }
  return { dock, open, turnOff, window, point, command, load: () => { sender.emit('did-finish-load') } }
}
export const OLD = START - 60_000
type Message = { items: { slug: string }[]; hover: boolean; shown: boolean }
export const lastMessage = (window: FakeWindow) => window.webContents.send.mock.lastCall?.[1] as Message | undefined
