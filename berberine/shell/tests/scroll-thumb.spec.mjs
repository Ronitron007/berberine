import { afterEach, expect, it, vi } from 'vitest'
import '../src/scroll-thumb.ts'

afterEach(() => {
  vi.runOnlyPendingTimers()
  vi.useRealTimers()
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
