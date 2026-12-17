/**
 * The menu of a row of the Widgets tab (`main_widget.widgets.list`): a right click on a row, Shift+F10, or the context
 * menu key opens it at the pointer or under the row. It has Open or Minimise, Details, Change look, Turn off or Turn on,
 * and Remove. The items are flat until hover (`design.depth`). The arrow keys move the focus, Escape and a press outside
 * close it, and the focus goes back to the row.
 * The menu is not a part of UI SDK: the context trigger of UI SDK must wrap each row, so UI SDK would join the start
 * load of the panel (`tools/ui-sdk-load.mjs`).
 * @module @berberine/shell/main-widget/row-menu
 */
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

/** One item of the menu. */
export interface MenuItem {
  id: string
  label: string
  run: () => void
  /** A destructive item, such as Remove. */
  danger?: boolean
}

/** The place of an open menu, in the coordinates of the page. */
export interface MenuPlace { x: number, y: number }

/** The gap between the menu and the edge of the page. */
const EDGE = 8

/**
 * The open menu at `place`. It moves inside the page when it does not fit. `onClose` runs after a choice, Escape, a
 * press outside, or a loss of focus. It renders in the body: each row has its own layer, so the rows below would cover a
 * menu inside a row.
 */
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
    <div ref={node} className="brnem-menu" role="menu" aria-label={label} style={{ left: at.x, top: at.y }} onKeyDown={keys}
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
