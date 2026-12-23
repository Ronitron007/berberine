import type { Fiber, FiberState } from '@deepseek-ai/cordis'

const UNLOADING: FiberState.UNLOADING = 5

export function hostStopping(fiber: Fiber): boolean {
  let root = fiber
  while (root.runtime !== null) root = root.parent.fiber
  return root.state === UNLOADING
}

export function runtimeEnding(fiber: Fiber): boolean {
  for (let current = fiber; current.runtime !== null; current = current.parent.fiber) {
    if (current.uid === null || current.state === UNLOADING) return true
  }
  return hostStopping(fiber)
}
