import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { type ScrollEnds, scrollEnds } from '../ui/scroll-ends.ts'

export function ScrollRegion({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState<ScrollEnds>('none')
  useLayoutEffect(() => {
    const element = ref.current
    if (element === null) return
    const update = (): void => { setFade(scrollEnds(element)) }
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
