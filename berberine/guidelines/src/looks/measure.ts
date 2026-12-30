export interface Box { left: number; top: number; right: number; bottom: number }
export interface TextFact { text: string; box: Box; size: number; weight: number; lineHeight: number; lines: number; color: string; cut: boolean; told: boolean; off: boolean; starts: boolean; seen: boolean }
export interface ControlFact { name: string; box: Box; kind: string; group: number; layer: number; fill: string; off: boolean; reach: { width: number; height: number }; slowest: number; inText: boolean }
export interface PlateFact { name: string; box: Box; corners: number[]; line: boolean; fill: boolean; shadow: boolean; inside: number; levels: number; clips: boolean; starts: boolean }
export interface SpaceFact { name: string; size: number }
export interface Facts { window: { width: number; height: number; scrollWidth: number }; accent: string; texts: TextFact[]; controls: ControlFact[]; plates: PlateFact[]; spaces: SpaceFact[] }

const CONTROL = 'a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=checkbox], [role=switch], [role=slider], [role=tab], [role=radio], [role=option], [contenteditable=true]'
const GROUP = '[role=radiogroup], [role=tablist], [role=grid], [role=listbox], .brne-well'
const LAYER = '[popover], [role=dialog], [role=listbox], [data-brne$="-content"]'
const POPUP = 'body > [popover], body > [role=dialog], body > div[data-brne], body > [id^=radix-], body > [data-floating-ui-portal]'
const OFF = ':disabled, [aria-disabled=true], [data-disabled]'
const FARTHEST = 24
const UNSEEN_REACH = 99
const SMALLEST_PLATE = 12
const CORNERS = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'] as const
const SPACES = ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'rowGap', 'columnGap'] as const

type Paint = (color: string) => number[]

function painter(): Paint {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const paint = canvas.getContext('2d', { willReadFrequently: true })
  if (paint === null) throw new Error('this page has no canvas to read a colour with')
  const known = new Map<string, number[]>()
  return (color) => {
    const before = known.get(color)
    if (before !== undefined) return before
    paint.clearRect(0, 0, 1, 1)
    paint.fillStyle = 'transparent'
    paint.fillStyle = color
    paint.fillRect(0, 0, 1, 1)
    const value = [...paint.getImageData(0, 0, 1, 1).data]
    known.set(color, value)
    return value
  }
}

const px = (value: string): number => Number.parseFloat(value) || 0
const plain = (text: string | null): string => (text ?? '').trim().replaceAll(/\s+/gu, ' ')
const boxOf = ({ left, top, right, bottom }: DOMRect): Box => ({ left, top, right, bottom })
const isShown = (element: Element): boolean => element.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })

function isClippedAway(element: Element): boolean {
  const { width, height } = element.getBoundingClientRect()
  return width <= 1 || height <= 1
}

function named(element: Element): string {
  const part = element.getAttribute('data-brne') ?? element.getAttribute('data-slot') ?? element.closest('[data-brne], [data-slot]')?.getAttribute('data-brne') ?? element.tagName.toLowerCase()
  return `${part} "${plain(element.getAttribute('aria-label') ?? element.textContent).slice(0, 28)}"`
}

function centres(element: Element): boolean {
  const style = getComputedStyle(element)
  if (style.textAlign === 'center') return true
  if (style.display.includes('flex')) return (style.flexDirection.startsWith('row') ? style.justifyContent : style.alignItems) === 'center'
  return style.display.includes('grid') && (style.justifyItems === 'center' || style.placeContent.includes('center'))
}

function isCentred(element: Element): boolean {
  let at: Element | null = element
  for (let up = 0; at !== null && up < 4; up += 1) {
    if (centres(at)) return true
    at = at.parentElement
  }
  return false
}

function takesClick(element: Element, x: number, y: number): boolean {
  const hit = document.elementFromPoint(x, y)
  if (hit === null) return false
  const label = hit.closest('label')
  return element.contains(hit) || (hit.contains(element) && hit.matches('label')) || label?.control === element
}

function reachOf(element: Element, rect: DOMRect): { width: number; height: number } {
  const [x, y] = [rect.left + rect.width / 2, rect.top + rect.height / 2]
  const { clientWidth, clientHeight } = document.documentElement
  if (x <= 0 || y <= 0 || x >= clientWidth || y >= clientHeight || !takesClick(element, x, y)) return { width: UNSEEN_REACH, height: UNSEEN_REACH }
  const far = (dx: number, dy: number): number => {
    let reach = 0
    while (reach < FARTHEST && takesClick(element, x + dx * (reach + 1), y + dy * (reach + 1))) reach += 1
    return reach
  }
  return { width: far(-1, 0) + far(1, 0) + 1, height: far(0, -1) + far(0, 1) + 1 }
}

function controlsIn(all: Element[], paint: Paint): ControlFact[] {
  const [groups, layers] = [[...document.querySelectorAll(GROUP)], [...document.querySelectorAll(LAYER)]]
  const placeIn = (list: Element[], element: Element | null): number => element === null ? -1 : list.indexOf(element)
  return all.filter((element) => element.matches(CONTROL) && !isClippedAway(element)).map((element) => {
    const [rect, style] = [element.getBoundingClientRect(), getComputedStyle(element)]
    return {
      name: named(element), box: boxOf(rect), kind: element.getAttribute('role') ?? element.tagName.toLowerCase(),
      group: placeIn(groups, element.closest(GROUP)), layer: placeIn(layers, element.closest(LAYER)),
      fill: paint(style.backgroundColor).join(','), off: element.matches(OFF), reach: reachOf(element, rect),
      slowest: Math.max(0, ...style.transitionDuration.split(',').map((time) => px(time) * (time.includes('ms') ? 1 : 1000))),
      inText: style.display === 'inline',
    }
  })
}

function isCut(element: Element): boolean {
  let holder: Element | null = element
  while (holder !== null && getComputedStyle(holder).display === 'inline') holder = holder.parentElement
  if (holder === null) return false
  const { overflowX, whiteSpace } = getComputedStyle(holder)
  return overflowX !== 'visible' && whiteSpace === 'nowrap' && holder.scrollWidth > holder.clientWidth + 1
}

function textFact(node: Node, element: Element, paint: Paint): TextFact | undefined {
  const range = document.createRange()
  range.selectNodeContents(node)
  const rects = [...range.getClientRects()].filter((rect) => rect.width > 0)
  const first = rects[0]
  if (first === undefined) return undefined
  const style = getComputedStyle(element)
  const top = document.elementFromPoint(first.left + first.width / 2, first.top + first.height / 2)
  return {
    text: plain(node.textContent).slice(0, 40), box: boxOf(range.getBoundingClientRect()), size: px(style.fontSize), weight: px(style.fontWeight),
    lineHeight: style.lineHeight === 'normal' ? px(style.fontSize) * 1.2 : px(style.lineHeight), lines: new Set(rects.map((rect) => Math.round(rect.top))).size,
    color: paint(style.color).join(','), cut: isCut(element), told: element.closest('[title], [aria-label]') !== null, off: element.closest(OFF) !== null, starts: !isCentred(element),
    seen: top !== null && (element.contains(top) || top.contains(element)),
  }
}

function textsIn(roots: Element[], paint: Paint): TextFact[] {
  const texts: TextFact[] = []
  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const element = node.parentElement
      if (element === null || plain(node.textContent) === '' || !isShown(element) || element.closest('svg, style, script') !== null || isClippedAway(element)) continue
      const fact = textFact(node, element, paint)
      if (fact !== undefined) texts.push(fact)
    }
  }
  return texts
}

function platesIn(all: Element[], paint: Paint): PlateFact[] {
  const isClear = (color: string): boolean => (paint(color)[3] ?? 0) < 8
  const plates: PlateFact[] = []
  const placeOf = new Map<Element, number>()
  for (const element of all) {
    const [rect, style] = [element.getBoundingClientRect(), getComputedStyle(element)]
    if (element.closest('svg') !== null || rect.width < SMALLEST_PLATE || rect.height < SMALLEST_PLATE) continue
    const line = (['Top', 'Right', 'Bottom', 'Left'] as const).every((side) => px(style[`border${side}Width`]) > 0 && style[`border${side}Style`] !== 'none' && !isClear(style[`border${side}Color`]))
    const [fill, shadow] = [!isClear(style.backgroundColor), style.boxShadow !== 'none']
    if (!line && !fill && !shadow) continue
    let outer = element.parentElement
    while (outer !== null && !placeOf.has(outer)) outer = outer.parentElement
    const inside = outer === null ? -1 : placeOf.get(outer) ?? -1
    placeOf.set(element, plates.length)
    plates.push({
      name: named(element), box: boxOf(rect), corners: CORNERS.map((corner) => Math.min(px(style[corner]), rect.width / 2, rect.height / 2)),
      line, fill, shadow, inside, levels: (plates[inside]?.levels ?? 0) + (line || shadow ? 1 : 0), clips: style.overflowX !== 'visible', starts: !isCentred(element),
    })
  }
  return plates
}

function spacesIn(all: Element[]): SpaceFact[] {
  return all.filter((element) => !(element instanceof SVGElement)).flatMap((element) => {
    const style = getComputedStyle(element)
    return SPACES.map((space) => px(style[space])).filter((size) => size > 1).map((size) => ({ name: named(element), size }))
  })
}

export function measure(rootSelector: string): Facts {
  const paint = painter()
  const roots = [...document.querySelectorAll(`${rootSelector}, ${POPUP}`)]
  const all = [...new Set(roots.flatMap((root) => [root, ...root.querySelectorAll('*')]))].filter((element) => isShown(element) && !(element instanceof SVGElement && element.tagName !== 'svg'))
  const { clientWidth, clientHeight, scrollWidth } = document.documentElement
  return {
    window: { width: clientWidth, height: clientHeight, scrollWidth }, accent: paint(getComputedStyle(document.body).getPropertyValue('--primary')).join(','),
    texts: textsIn(roots, paint), controls: controlsIn(all, paint), plates: platesIn(all, paint), spaces: spacesIn(all),
  }
}
