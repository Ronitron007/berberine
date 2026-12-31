import { useState } from 'react'

export type RowNames = readonly [whole: string, ...others: string[]]
export interface Rows { rows: readonly RowNames[], keys: readonly number[], next: number }
export const NO_ROWS: Rows = { rows: [], keys: [], next: 0 }

export const wordsOf = (value: unknown): string => typeof value === 'object' && value !== null ? Object.values(value).map(wordsOf).join(' ') : String(value ?? '')
export const namesOf = (whole: string, first: string): RowNames => [whole, first, whole.replaceAll(/\d+/g, '0')]

export function follow(old: Rows, rows: readonly RowNames[]): Rows {
  const keys: (number | undefined)[] = rows.map(() => undefined)
  const free = new Set(old.keys)
  const were = new Map(old.keys.map((key, at) => [key, old.rows[at]]))
  const take = (at: number, key: number | undefined) => {
    if (key === undefined || !free.delete(key)) return
    keys[at] = key
  }
  for (const by of [0, 1, 2]) {
    const alone = [old.rows, rows].map((list) => Map.groupBy(list, (names) => names[by]))
    const before = Map.groupBy(old.keys.filter((key) => free.has(key)), (key) => were.get(key)?.[by])
    const now = Map.groupBy(rows.flatMap((_row, at) => keys[at] === undefined ? [at] : []), (at) => rows[at]?.[by])
    for (const [name, places] of now) {
      const waiting = before.get(name) ?? []
      if (by === 0 || alone.every((all) => all.get(name)?.length === 1)) places.forEach((at, nth) => { take(at, waiting[nth]) })
    }
  }
  keys.forEach((key, at) => { if (key === undefined) take(at, old.keys[at]) })
  let next = old.next
  const followed = keys.map((key) => key ?? next++)
  return { rows, keys: followed, next }
}

const same = (one: readonly RowNames[], two: readonly RowNames[]) => one.length === two.length && one.every(([whole], at) => whole === two[at]?.[0])

export function useRowKeys(rows: readonly RowNames[]): readonly number[] {
  const [held, hold] = useState(NO_ROWS)
  if (same(held.rows, rows)) return held.keys
  const now = follow(held, rows)
  hold(now)
  return now.keys
}
