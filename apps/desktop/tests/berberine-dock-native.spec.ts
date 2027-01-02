import { expect, it, vi } from 'vitest'
import { besideDock, dockLayout } from '../src/berberine-dock-place.ts'
import { fake } from './berberine-dock-electron.ts'
import { area, entry, lastMessage, make, OLD, START } from './berberine-dock-harness.ts'

vi.mock('electron', async () => (await import('./berberine-dock-electron.ts')).fakeElectron)

const native = (open = vi.fn()) => ({ ...entry('native:update', START), open })

it('keeps the native item through each widget change, and opens it with its own function', () => {
  const { dock, open, command, window, load } = make([entry('a', OLD)])
  load()
  const item = native()
  dock.setNative([item])
  dock.setItems([])
  expect(lastMessage(window)?.items.map(({ slug }) => slug)).toEqual(['native:update'])
  command({ open: 'native:update' })
  expect(item.open).toHaveBeenCalledOnce()
  expect(open).not.toHaveBeenCalled()
  dock.setNative([])
  command({ open: 'native:update' })
  expect(item.open).toHaveBeenCalledOnce()
})

it('has no Close in the menu of a native item', () => {
  const { dock, command } = make([entry('a', OLD)])
  dock.setNative([native()])
  command({ menu: 'native:update' })
  expect(fake.menus.at(-1)?.template.map(({ label }) => label)).toEqual(['Open'])
})

it('places the card left of the wide dock, in the screen', () => {
  const size = { width: 360, height: 170 }
  for (const [count, index] of [[1, 0], [3, 2], [60, 59]] as const) {
    const at = besideDock(area, count, index, size)
    expect(at.x + size.width).toBeLessThan(dockLayout(area, count, true).bounds.x)
    expect(at.y).toBeGreaterThanOrEqual(area.y)
    expect(at.y + size.height).toBeLessThanOrEqual(area.y + area.height)
  }
})
