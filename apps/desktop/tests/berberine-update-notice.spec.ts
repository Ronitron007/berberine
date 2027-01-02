import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { DockNativeItem } from '../src/berberine-dock.ts'
import { DesktopUpdateNotice, UP_TO_DATE_MS, UPDATE_ITEM } from '../src/berberine-update-notice.ts'
import type { DesktopUpdateState } from '../src/ipc.ts'
import { en } from '../src/locale.ts'
import type { UpdateDialogOptions } from '../src/update-dialog.ts'

beforeEach(() => { vi.useFakeTimers({ now: 1_000 }) })
afterEach(() => { vi.useRealTimers() })

const version = '0.4.0'
const tick = () => vi.advanceTimersByTimeAsync(0)

function make() {
  let items: readonly DockNativeItem[] = []
  let state: DesktopUpdateState = { phase: 'idle' }
  let shown: { options: UpdateDialogOptions; answer: (response: number) => void } | undefined
  const pending = { check: Promise.withResolvers<DesktopUpdateState>(), download: Promise.withResolvers<DesktopUpdateState>(), install: Promise.withResolvers<DesktopUpdateState>() }
  const owner = {
    state: () => state,
    check: vi.fn(() => pending.check.promise),
    download: vi.fn((_version: string) => pending.download.promise),
    install: vi.fn((_version: string) => pending.install.promise),
    messages: () => en, appVersion: () => '0.3.19',
    dock: (next: readonly DockNativeItem[]) => { items = next },
    show: (options: UpdateDialogOptions) => {
      shown?.answer(options.cancelId ?? 0)
      const { promise, resolve } = Promise.withResolvers<{ response: number }>()
      shown = { options, answer: (response) => { shown = undefined; resolve({ response }) } }
      return promise
    },
    focus: vi.fn(),
    cancel: () => { shown?.answer(-1) },
  }
  const notice = new DesktopUpdateNotice(owner)
  const publish = (next: DesktopUpdateState) => { state = next; notice.observe(next) }
  const end = async (step: keyof typeof pending, next: DesktopUpdateState) => {
    publish(next)
    pending[step].resolve(next)
    pending[step] = Promise.withResolvers()
    await tick()
  }
  return { notice, owner, publish, end, item: () => items[0], card: () => shown?.options, press: async (button: number) => { shown!.answer(button); await tick() } }
}

async function readyNotice() {
  const all = make()
  all.notice.start()
  await all.end('check', { phase: 'available', version })
  await all.end('download', { phase: 'ready', version })
  return all
}

it('goes from the click to the dock prompt with no question, and shows the progress', async () => {
  const { notice, owner, publish, end, item, card } = make()
  notice.start()
  expect(item()).toMatchObject({ slug: UPDATE_ITEM, value: '…', attentionAt: undefined })
  await end('check', { phase: 'available', version })
  expect(owner.download).toHaveBeenCalledExactlyOnceWith(version)
  publish({ phase: 'downloading', version, percent: 41.8 })
  expect(item()?.value).toBe('41%')
  await end('download', { phase: 'ready', version })
  expect(item()).toMatchObject({ value: version, attentionAt: 1_000 })
  expect(card()).toBeUndefined()
  expect(owner.install).not.toHaveBeenCalled()
})

it('restarts on the first button, and closing the card keeps the item', async () => {
  const { owner, item, card, press, notice } = await readyNotice()
  item()!.open()
  expect(card()).toMatchObject({ buttons: [en.updateRestart, en.later], beside: UPDATE_ITEM })
  expect(item()?.attentionAt).toBeUndefined()
  await press(-1)
  expect(card()).toBeUndefined()
  expect(item()?.value).toBe(version)
  expect(owner.install).not.toHaveBeenCalled()
  item()!.open()
  await press(0)
  expect(owner.install).toHaveBeenCalledExactlyOnceWith(version)
  expect(notice.confirmedRestart(version)).toBe(true)
  expect(notice.confirmedRestart('0.5.0')).toBe(false)
  expect(card()?.message).toBe(en.updateInstalling)
})

it('goes after Later, and the menu bar opens the card again with no new check', async () => {
  const { notice, owner, item, card, press } = await readyNotice()
  item()!.open()
  await press(1)
  expect(item()).toBeUndefined()
  expect(notice.active).toBe(false)
  notice.start()
  expect(card()?.buttons).toEqual([en.updateRestart, en.later])
  expect(owner.check).toHaveBeenCalledOnce()
})

it('says up to date, then goes by itself', async () => {
  const { notice, end, item, card } = make()
  notice.start()
  await end('check', { phase: 'idle' })
  expect(card()).toMatchObject({ message: en.updateCurrent, quiet: true })
  expect(item()?.value).toBe('✓')
  await vi.advanceTimersByTimeAsync(UP_TO_DATE_MS)
  expect(item()).toBeUndefined()
  expect(card()).toBeUndefined()
})

it.each(['check', 'download', 'install'] as const)('keeps a failed %s and runs the same step again', async (step) => {
  const all = step === 'install' ? await readyNotice() : make()
  const { notice, owner, end, item, card, press } = all
  if (step === 'install') { item()!.open(); await press(0) }
  else notice.start()
  if (step === 'download') await end('check', { phase: 'available', version })
  await end(step, { phase: 'error', failedOperation: step, message: 'broken', ...(step === 'check' ? {} : { version }) })
  expect(item()?.value).toBe('!')
  if (card() === undefined) item()!.open()
  expect(card()).toMatchObject({ buttons: [en.updateTryAgain, en.later], technicalDetails: 'broken' })
  await press(0)
  expect(owner[step]).toHaveBeenCalledTimes(2)
})

it('shows an install that fails after the hand-off, and a thrown error', async () => {
  const late = await readyNotice()
  late.item()!.open()
  await late.press(0)
  await late.end('install', { phase: 'installing', version })
  late.publish({ phase: 'error', failedOperation: 'install', version, message: 'signature' })
  expect(late.card()?.technicalDetails).toBe('signature')

  vi.spyOn(console, 'error').mockImplementation(() => {})
  const thrown = make()
  thrown.owner.check.mockRejectedValueOnce(new Error('polling is disposed'))
  thrown.notice.start()
  await tick()
  expect(thrown.item()?.value).toBe('!')
})

it('makes no item for a check in the background, and joins a second click', async () => {
  const { notice, owner, publish, item, card } = make()
  publish({ phase: 'available', version })
  expect(item()).toBeUndefined()
  notice.start()
  notice.start()
  expect(owner.check).toHaveBeenCalledOnce()
  expect(card()?.message).toBe(en.updateChecking)
})
