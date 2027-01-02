const LONG = '<p>A line</p>'.repeat(60)
const PLACES = {
  page: `<div style="height: 3000px"></div>`,
  box: `<style>[data-scroll=box] { scrollbar-width: thin !important }</style><div data-scroll="box" style="height: 120px; overflow: auto; scrollbar-gutter: stable; color: rgb(200, 30, 30)">${LONG}</div>`,
  dialog: `<style>[popover]:popover-open { opacity: 1; padding: 12px }</style><dialog data-scroll="dialog" style="height: 200px; overflow: auto">${LONG}</dialog>`,
}

const PUT = ({ name, html }) => {
  document.querySelector('[data-scroll-place]')?.remove()
  const place = Object.assign(document.createElement('div'), { innerHTML: html })
  place.dataset.scrollPlace = name
  document.body.prepend(place)
  window.scrollTo(0, 0)
  document.querySelector('dialog[data-scroll]')?.showModal()
  const scroller = document.querySelector('[data-scroll]')
  const { left, top, width, height } = (scroller ?? document.documentElement).getBoundingClientRect()
  return { x: left + width / 2, y: Math.min(top + height / 2, innerHeight / 2) }
}

const SEEN = () => {
  const scroller = document.querySelector('[data-scroll]') ?? document.scrollingElement
  const isPage = scroller === document.scrollingElement
  const thumb = document.querySelector('.brne-scroll-thumb-visible')
  const { x, y, width, height } = thumb?.getBoundingClientRect() ?? { x: 0, y: 0, width: 0, height: 0 }
  return {
    place: { x, y, width, height },
    system: getComputedStyle(isPage ? document.documentElement : scroller).scrollbarWidth,
    bar: isPage ? innerWidth - document.documentElement.clientWidth : scroller.offsetWidth - scroller.clientWidth - 2 * scroller.clientLeft,
    mark: width,
    isInkOfText: thumb !== null && getComputedStyle(thumb).backgroundColor === getComputedStyle(isPage ? document.body : scroller).color,
  }
}

const KEEP = (isKept) => {
  clearInterval(globalThis.kept)
  if (isKept) globalThis.kept = setInterval(() => { (document.querySelector('[data-scroll]') ?? document).dispatchEvent(new Event('scroll')) }, 50)
}
const isGone = () => [...document.querySelectorAll('.brne-scroll-thumb')].every((thumb) => getComputedStyle(thumb).display === 'none')

const happens = (page, test) => page.waitForFunction(test, undefined, { timeout: 3000 }).then(() => true, () => false)

export async function scrollPlaces(page) {
  const found = {}
  for (const [name, html] of Object.entries(PLACES)) {
    const { x, y } = await page.evaluate(PUT, { name, html })
    await page.mouse.move(x, y)
    await page.mouse.wheel(0, 90)
    const scrolled = await happens(page, () => (document.querySelector('[data-scroll]') ?? document.scrollingElement).scrollTop > 0)
    await page.evaluate(KEEP, true)
    const shows = await happens(page, () => document.querySelector('.brne-scroll-thumb-visible') !== null)
    const { place, ...seen } = await page.evaluate(SEEN)
    const picture = () => place.width === 0 ? undefined : page.screenshot({ clip: place })
    const during = await picture()
    await page.evaluate(KEEP, false)
    const fades = await happens(page, isGone)
    const after = await picture()
    found[name] = { ...seen, scrolled, shows, fades, isInPicture: during !== undefined && !during.equals(after) }
  }
  await page.evaluate(() => { document.querySelector('[data-scroll-place]')?.remove() })
  return found
}

export const isGoodScroll = ({ system, bar, scrolled, shows, mark, isInkOfText, fades, isInPicture }) => system === 'none' && bar === 0 && scrolled && shows && mark === 3 && isInkOfText && fades && isInPicture
