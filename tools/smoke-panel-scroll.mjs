/** Check the real launcher layout and the native scroll event in the Connect fixture. */
export async function checkPanelScroll() {
  const list = document.querySelector('[data-brne="connect-apps"] > .brnem-settings-list')
  const search = document.querySelector('[data-brne="connect-search"]')
  const tabs = document.querySelector('.brnem-tabbar')
  if (!list || !search || !tabs) return 'missing list, search or tabs'
  const positions = () => [tabs, search].map(node => node.getBoundingClientRect().top).join(',')
  const before = positions()
  const system = matchMedia('(forced-colors: active)').matches || !matchMedia('(prefers-contrast: no-preference)').matches
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
  try {
    const scrolled = new Promise(resolve => list.addEventListener('scroll', () => resolve(true), { once: true }))
    const start = list.scrollTop
    list.scrollTop = start === 0 ? 100 : 0
    if (!await Promise.race([scrolled, pause(2000)])) return `no native scroll event (${document.visibilityState})`
    if (list.scrollTop === start || positions() !== before || window.scrollY) return 'the list must scroll independently'
    if (system) return null
    if (list.offsetWidth !== list.clientWidth) return 'reserved scrollbar gutter'
    const thumb = document.querySelector('.brne-thumb-visible')
    if (!thumb || getComputedStyle(thumb).width !== '3px') return `missing 3px thumb (${document.visibilityState}, ${thumb?.style.cssText ?? 'absent'}, ${list.clientWidth}/${list.scrollWidth})`
    await pause(800)
    if (getComputedStyle(thumb).opacity !== '0') return 'the thumb stayed visible'
    return null
  } finally {
    list.scrollTop = 0
  }
}
