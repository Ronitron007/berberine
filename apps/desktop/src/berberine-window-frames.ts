/**
 * berberine window frames: the parse of one frame of the events stream `GET /api/widgets/events` of the Host
 * (`widget_mvp.runtime.routes`, `main_widget.window_state`, `window_manager.data`). `berberine-windows.ts` reads the
 * stream and makes each window match its frame.
 * @module berberine-window-frames
 */
import { isWidgetSlug } from './berberine-origin.ts'
import { parseWindowData, type HostWindowData } from './berberine-window-place.ts'

/** One slug of a frame and its window data. */
export interface WidgetFrameItem {
  readonly slug: string
  readonly data: HostWindowData
}

/** One frame of `GET /api/widgets/events` (`widget_mvp.runtime.routes`, `main_widget.window_state`, `window_manager.data`). */
export type WidgetEvent =
  | { readonly type: 'hello'; readonly slugs: readonly WidgetFrameItem[] }
  | ({ readonly type: 'added' | 'window' } & WidgetFrameItem)
  /** `front`: an agent asked for a window that is on screen (`agent_fixes.app`). */
  | { readonly type: 'removed' | 'front'; readonly slug: string }

/**
 * Check one slug against the Host pattern. An invalid slug writes one warning.
 * @param slug - slug from a frame.
 */
function validSlug(slug: unknown): slug is string {
  if (isWidgetSlug(slug)) return true
  console.warn('berberine-windows: dropped an invalid slug', JSON.stringify(slug))
  return false
}

/**
 * Parse one frame at the boundary. An unknown frame gives `undefined`. Invalid slugs are dropped.
 * @param data - the `data` field of one server-sent event.
 */
export function parseWidgetEvent(data: string): WidgetEvent | undefined {
  let value: unknown
  try { value = JSON.parse(data) } catch { return undefined }
  if (typeof value !== 'object' || value === null) return undefined
  type Frame = Partial<Record<'type' | 'slug' | 'slugs' | 'window' | 'windows' | 'chip' | 'chips', unknown>>
  const frame = value as Frame
  const record = (field: unknown): Record<string, unknown> => typeof field === 'object' && field !== null ? field as Record<string, unknown> : {}
  if (frame.type === 'hello' && Array.isArray(frame.slugs)) {
    const windows = record(frame.windows)
    const chips = record(frame.chips)
    return { type: 'hello', slugs: frame.slugs.filter(validSlug).map(slug => ({ slug, data: parseWindowData(windows[slug], chips[slug]) })) }
  }
  if ((frame.type === 'added' || frame.type === 'window') && validSlug(frame.slug)) {
    return { type: frame.type, slug: frame.slug, data: parseWindowData(frame.window, frame.chip) }
  }
  if ((frame.type === 'removed' || frame.type === 'front') && validSlug(frame.slug)) return { type: frame.type, slug: frame.slug }
  return undefined
}
