/**
 * The end of the widget runtime that is not a removal of its widgets: a stop of the Host, as before an update, and a
 * reload of the runtime row. The pages keep their content, and their streams open again with the next runtime.
 *
 * A clean stop of the Host has 5 s (`PROCESS_SHUTDOWN_TIMEOUT_MS` of `apps/cli/src/process-shutdown.ts`), and an update
 * installs only after a clean stop. First the widget rows unload, then the runtime drains its calls. Thus the two limits
 * below together stay under that time.
 * @module @berberine/widgets/host-stop
 */
import type { Fiber, FiberState } from '@deepseek-ai/cordis'
import { DISPOSER_LIMIT_MS } from './watchdog.ts'

/** The time limit of each disposer of a widget or agent row while the Host stops. */
export const HOST_STOP_DISPOSER_MS = 1_500
/** The time limit of the drain of the admitted calls while the Host stops. */
export const HOST_STOP_DRAIN_MS = 2_000
/** The const enum value: Cordis exports no `FiberState` at run time. The type check fails when the value changes. */
const UNLOADING: FiberState.UNLOADING = 5
/** The key of the effect meta on a Cordis effect disposer (`symbols.effect` of vendor/cordis/src/utils.ts). */
const EFFECT_META = Symbol.for('cordis.effect')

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

/** The time limit of the drain in ms: `bound`, or less while the Host stops. */
export function drainBound(bound: number, stopping: boolean): number {
  return stopping ? Math.min(bound, HOST_STOP_DRAIN_MS) : bound
}

/**
 * Wait for one started disposer until its time limit.
 * @param stopping - true while the Host stops: the limit is then {@link HOST_STOP_DISPOSER_MS}.
 * @param hung - gets the label of the disposer and `stopping` when the limit passes.
 */
export function limitDisposer(task: Promise<void>, dispose: object, stopping: boolean, hung: (label: string, stopping: boolean) => void): Promise<void> {
  const label = (dispose as { [key: symbol]: { label?: unknown } | undefined })[EFFECT_META]?.label
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    task.finally(() => { clearTimeout(timer) }),
    new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        hung(typeof label === 'string' ? label : 'anonymous', stopping)
        resolve()
      }, stopping ? HOST_STOP_DISPOSER_MS : DISPOSER_LIMIT_MS)
    }),
  ])
}
