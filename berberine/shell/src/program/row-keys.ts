import { useState } from 'react'

export interface Rows { names: readonly string[], keys: readonly number[], next: number }
export const NO_ROWS: Rows = { names: [], keys: [], next: 0 }

export function follow(old: Rows, names: readonly string[]): Rows {
  const waiting = Map.groupBy(old.keys, (_key, at) => old.names[at])
  const found = names.map((name) => waiting.get(name)?.shift())
  const taken = new Set(found)
  let next = old.next
  const keys = found.map((key, at) => {
    const before = old.keys[at]
    return key ?? (before === undefined || taken.has(before) ? next++ : before)
  })
  return { names, keys, next }
}

const same = (one: readonly string[], two: readonly string[]) => one.length === two.length && one.every((name, at) => name === two[at])

export function useRowKeys(names: readonly string[]): readonly number[] {
  const [held, hold] = useState(NO_ROWS)
  if (same(held.names, names)) return held.keys
  const now = follow(held, names)
  hold(now)
  return now.keys
}
