/**
 * The end of the widget runtime that is not a removal of its widgets: a stop of the Host, as before an update, and a
 * reload of the runtime row. The pages keep their content, and their streams open again with the next runtime.
 * @module @berberine/widgets/host-stop
 */
import type { Fiber, FiberState } from '@deepseek-ai/cordis'

/** The const enum value: Cordis exports no `FiberState` at run time. The type check fails when the value changes. */
const UNLOADING: FiberState.UNLOADING = 5

/** Whether the Host disposes its plugin tree: the root fiber above `fiber` unloads. */
export function hostStopping(fiber: Fiber): boolean {
  let root = fiber
  while (root.runtime !== null) root = root.parent.fiber
  return root.state === UNLOADING
}

/** Whether the runtime of `fiber` ends: its own fiber or a fiber above it unloads, or is disposed. */
export function runtimeEnding(fiber: Fiber): boolean {
  for (let current = fiber; current.runtime !== null; current = current.parent.fiber) {
    if (current.uid === null || current.state === UNLOADING) return true
  }
  return hostStopping(fiber)
}
