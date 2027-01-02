import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

export interface MenuItem {
  id: string
  label: string
  run: () => void
  danger?: boolean
}

export interface MenuPlace { x: number, y: number }

const EDGE = 8

export function RowMenu({ label, items, place, onClose }: { label: string, items: MenuItem[], place: MenuPlace, onClose: () => void }) {
  const node = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(place)
  useLayoutEffect(() => {
    const box = node.current?.getBoundingClientRect()
    if (box === undefined) return
    setAt({
      x: Math.max(EDGE, Math.min(place.x, window.innerWidth - box.width - EDGE)),
      y: Math.max(EDGE, Math.min(place.y, window.innerHeight - box.height - EDGE)),
    })
    node.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
  }, [place])
  useEffect(() => {
    const press = (event: PointerEvent): void => { if (!node.current?.contains(event.target as Node)) onClose() }
    document.addEventListener('pointerdown', press, true)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('pointerdown', press, true)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])
  function keys(event: KeyboardEvent<HTMLDivElement>): void {
    const buttons = [...(node.current?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])]
    const index = buttons.indexOf(document.activeElement as HTMLElement)
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (event.key === 'Escape' || event.key === 'Tab') { event.preventDefault(); event.stopPropagation(); onClose(); return }
    if (move !== undefined) {
      event.preventDefault()
      buttons[(index + move + buttons.length) % buttons.length]?.focus()
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      buttons[event.key === 'Home' ? 0 : buttons.length - 1]?.focus()
    }
  }
  return createPortal(
    <div ref={node} className="brnem-menu brne-overlay" role="menu" aria-label={label} style={{ left: at.x, top: at.y }} onKeyDown={keys}
      onContextMenu={(event) => { event.preventDefault() }} data-brne="row-menu">
      {items.map((item) => (
        <button key={item.id} type="button" role="menuitem" tabIndex={-1} className="brnem-menu-item" data-danger={item.danger === true ? 'true' : 'false'}
          onClick={() => { onClose(); item.run() }} data-brne="row-menu-item" data-item={item.id}>
          {item.label}
        </button>
      ))}
    </div>,
    document.body,
  )
}
