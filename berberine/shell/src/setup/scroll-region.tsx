import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

type Fade = 'none' | 'top' | 'bottom' | 'both'

function fadeOf(element: HTMLElement): Fade {
  const top = element.scrollTop > 1
  const bottom = element.scrollTop + element.clientHeight < element.scrollHeight - 1
  return top && bottom ? 'both' : top ? 'top' : bottom ? 'bottom' : 'none'
}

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
