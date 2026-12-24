import type { WidgetScope } from '../../widgets/src/index.ts'

export function scopeOf<S>(first: S): WidgetScope<S> {
  let state = first
  return {
    get state() { return state },
    update: (change) => Promise.resolve().then(() => { state = change(state); return state }),
    signal: new AbortController().signal,
    attention: () => {},
  }
}

export function named<A extends { name: string }, const N extends A['name']>(actions: readonly A[], name: N): Extract<A, { name: N }> {
  const found = actions.find((one): one is Extract<A, { name: N }> => one.name === name)
  if (found === undefined) throw new Error(`no action ${name}`)
  return found
}
