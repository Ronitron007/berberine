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
    list.scrollTop = 100
    await pause(120)
    if (list.scrollTop <= 0 || positions() !== before || window.scrollY) return 'the list must scroll independently'
    if (system) return null
    if (list.offsetWidth !== list.clientWidth) return 'reserved scrollbar gutter'
    const thumb = document.querySelector('.brne-thumb-visible')
    if (!thumb || getComputedStyle(thumb).width !== '3px') return 'missing 3px thumb'
    await pause(800)
    if (getComputedStyle(thumb).opacity !== '0') return 'the thumb stayed visible'
    return null
  } finally {
    list.scrollTop = 0
  }
}
