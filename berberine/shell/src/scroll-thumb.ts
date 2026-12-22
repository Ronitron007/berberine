/** One non-interactive overlay per axis for the most recently scrolled surface. */
import './scroll-thumb.css'

function indicator(axis: 'x' | 'y') {
  const thumb = document.createElement('div')
  thumb.className = 'brne-thumb'
  thumb.setAttribute('aria-hidden', 'true')
  let idle: number | undefined
  function hide() {
    window.clearTimeout(idle)
    thumb.classList.remove('brne-thumb-visible')
  }
  function show(node: Element, bounds: DOMRect) {
    const vertical = axis === 'y'
    const view = vertical ? node.clientHeight : node.clientWidth
    const total = vertical ? node.scrollHeight : node.scrollWidth
    if (view >= total || view < 12) { hide(); return }
    const span = view - 8
    const size = Math.min(span, Math.max(20, span * view / total))
    const offset = vertical ? node.scrollTop : node.scrollLeft
    const position = 4 + (span - size) * Math.min(1, Math.max(0, offset / (total - view)))
    const left = bounds.left + node.clientLeft + (vertical ? node.clientWidth - 6 : position)
    const top = bounds.top + node.clientTop + (vertical ? position : node.clientHeight - 6)
    thumb.style.transform = `translate3d(${left}px, ${top}px, 0)`
    thumb.style.width = vertical ? '3px' : `${size}px`
    thumb.style.height = vertical ? `${size}px` : '3px'
    if (!thumb.isConnected) document.body.append(thumb)
    thumb.classList.add('brne-thumb-visible')
    window.clearTimeout(idle)
    idle = window.setTimeout(hide, 600)
  }
  return { show, hide }
}

const horizontal = indicator('x')
const vertical = indicator('y')

// Capture also sees nested scrollers. Leave wheel, touch, key events and scroll positions to Chromium.
document.addEventListener('scroll', (event) => {
  const node = event.target === document ? document.scrollingElement : event.target
  if (!(node instanceof Element)) return
  const bounds = node === document.scrollingElement ? new DOMRect() : node.getBoundingClientRect()
  vertical.show(node, bounds)
  horizontal.show(node, bounds)
}, { capture: true, passive: true })
window.addEventListener('resize', () => {
  vertical.hide()
  horizontal.hide()
})
