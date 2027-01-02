import { afterEach, expect, it, vi } from 'vitest'
import '../src/scroll-thumb.ts'

const raised = vi.fn()
const open = new Set()
HTMLElement.prototype.hidePopover = function hidePopover() { open.delete(this) }
HTMLElement.prototype.showPopover = function showPopover() {
  if (open.has(this)) return
  open.add(this)
  raised()
}

afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
  raised.mockClear()
  document.body.replaceChildren()
})

function scroller(width, height, tag = 'div') {
  const node = document.createElement(tag)
  document.body.append(node)
  Object.defineProperties(node, {
    clientWidth: { value: 200 }, clientHeight: { value: 100 },
    scrollWidth: { value: width }, scrollHeight: { value: height },
  })
  return node
}

it('tracks a nested scroll without cancelling it and fades 600 ms after the last event', () => {
  vi.useFakeTimers()
  const node = scroller(200, 400)
  node.scrollTop = 300
  expect(node.dispatchEvent(new Event('scroll', { cancelable: true }))).toBe(true)
  const thumb = document.querySelector('.brne-scroll-thumb-visible')
  expect(raised).toHaveBeenCalledTimes(1)
  expect(thumb.getAttribute('aria-hidden')).toBe('true')
  expect(thumb.style.width).toBe('3px')
  expect(thumb.style.transform).toBe('translate3d(194px, 73px, 0)')
  vi.advanceTimersByTime(500)
  node.scrollTop = 0
  node.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(599)
  expect(document.querySelector('.brne-scroll-thumb-visible')).toBe(thumb)
  expect(thumb.style.transform).toBe('translate3d(194px, 4px, 0)')
  vi.advanceTimersByTime(1)
  expect(document.querySelector('.brne-scroll-thumb-visible')).toBeNull()
})

it('shows a horizontal indicator only for overflow and retires it on resize', () => {
  vi.useFakeTimers()
  scroller(200, 100).dispatchEvent(new Event('scroll'))
  expect(document.querySelector('.brne-scroll-thumb-visible')).toBeNull()
  scroller(500, 100).dispatchEvent(new Event('scroll'))
  expect(document.querySelector('.brne-scroll-thumb-visible').style.height).toBe('3px')
  window.dispatchEvent(new Event('resize'))
  expect(document.querySelector('.brne-scroll-thumb-visible')).toBeNull()
})

it('shows no indicator over the text of a one-line field', () => {
  vi.useFakeTimers()
  scroller(500, 100, 'input').dispatchEvent(new Event('scroll'))
  expect(document.querySelector('.brne-scroll-thumb-visible')).toBeNull()
})

it('has the colour of the text that scrolls, and is above a dialog each time it comes back', () => {
  vi.useFakeTimers()
  const node = scroller(200, 400)
  node.style.color = 'rgb(200, 30, 30)'
  node.dispatchEvent(new Event('scroll'))
  node.dispatchEvent(new Event('scroll'))
  const thumb = document.querySelector('.brne-scroll-thumb-visible')
  expect(thumb.popover ?? thumb.getAttribute('popover')).toBe('manual')
  expect(thumb.style.color).toBe('rgb(200, 30, 30)')
  expect(raised).toHaveBeenCalledTimes(1)
  scroller(200, 400).dispatchEvent(new Event('scroll'))
  expect(raised).toHaveBeenCalledTimes(2)
  vi.advanceTimersByTime(600)
  expect(open.size).toBe(0)
  node.dispatchEvent(new Event('scroll'))
  expect(raised).toHaveBeenCalledTimes(3)
})
