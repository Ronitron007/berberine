import { useSyncExternalStore } from 'react'

const values = new Map<string, unknown>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useShared<T>(name: string, start: T): [T, (value: T) => void] {
  const value = useSyncExternalStore(subscribe, () => values.has(name) ? values.get(name) as T : start)
  const change = (next: T) => {
    values.set(name, next)
    for (const listener of listeners) listener()
  }
  return [value, change]
}
