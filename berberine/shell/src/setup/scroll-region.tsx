/**
 * The part of a step that can scroll (`first_run.wizard.steps`): the list of agents, the row of the picked agent, or the
 * examples. The title of the step and its actions stay in place around it. When the content overflows, the region fades
 * at each edge that has more content, so the operator sees that it scrolls: the overlay scrollbar of macOS shows no cue.
 * @module @berberine/shell/setup/scroll-region
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** Which edges have more content: `none`, `top`, `bottom`, or `both`. */
type Fade = 'none' | 'top' | 'bottom' | 'both'

function fadeOf(element: HTMLElement): Fade {
  const top = element.scrollTop > 1
  const bottom = element.scrollTop + element.clientHeight < element.scrollHeight - 1
  return top && bottom ? 'both' : top ? 'top' : bottom ? 'bottom' : 'none'
}

/** The region. It reads its edges again after each render, at each scroll, and at each resize of the window. */
export function ScrollRegion({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState<Fade>('none')
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) return
    const update = (): void => { setFade(fadeOf(element)) }
    update()
    element.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      element.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  })
  return <div ref={ref} className="brnes-scroll" data-fade={fade} data-brne="setup-scroll">{children}</div>
}
