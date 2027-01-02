import './scroll-thumb.css'

function indicator(axis: 'x' | 'y') {
  const thumb = document.createElement('div')
  thumb.className = 'brne-scroll-thumb'
  thumb.setAttribute('aria-hidden', 'true')
  thumb.popover = 'manual'
  let idle: number | undefined
  let scrolled: Element | undefined
  function hide() {
    window.clearTimeout(idle)
    scrolled = undefined
    thumb.classList.remove('brne-scroll-thumb-visible')
    if (thumb.isConnected) thumb.hidePopover()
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
    if (scrolled !== node) {
      scrolled = node
      thumb.style.color = getComputedStyle(node === document.scrollingElement ? document.body : node).color
      thumb.hidePopover()
      thumb.showPopover()
      thumb.classList.add('brne-scroll-thumb-visible')
    }
    window.clearTimeout(idle)
    idle = window.setTimeout(hide, 600)
  }
  return { show, hide }
}

const horizontal = indicator('x')
const vertical = indicator('y')

document.addEventListener('scroll', (event) => {
  const node = event.target === document ? document.scrollingElement : event.target
  if (!(node instanceof Element) || node instanceof HTMLInputElement) return
  const bounds = node === document.scrollingElement ? new DOMRect() : node.getBoundingClientRect()
  vertical.show(node, bounds)
  horizontal.show(node, bounds)
}, { capture: true, passive: true })
window.addEventListener('resize', () => {
  vertical.hide()
  horizontal.hide()
})
