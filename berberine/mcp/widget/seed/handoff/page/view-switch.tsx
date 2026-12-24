import { useState } from 'react'

const VIEWS = [{ value: 'all', label: 'All' }, { value: 'open', label: 'Open to-dos' }] as const
export type View = (typeof VIEWS)[number]['value']
const STORED = 'sync.view'

function storedView(): View {
  try {
    return localStorage.getItem(STORED) === 'open' ? 'open' : 'all'
  } catch {
    return 'all'
  }
}

function storeView(view: View): void {
  try {
    localStorage.setItem(STORED, view)
  } catch (error) {
    console.warn('sync: the view was not stored', error)
  }
}

export function useView(): [View, (view: View) => void] {
  const [view, setView] = useState(storedView)
  return [view, (next) => { setView(next); storeView(next) }]
}

export function ViewSwitch({ view, onView }: { view: View, onView: (view: View) => void }) {
  return (
    <div role="group" aria-label="Show" className="view">
      {VIEWS.map(({ value, label }) => <button key={value} type="button" aria-pressed={value === view} onClick={() => { onView(value) }}>{label}</button>)}
    </div>
  )
}
