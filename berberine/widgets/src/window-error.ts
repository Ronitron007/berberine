/**
 * The refusals of a change of the window data (`window_manager.errors`).
 * @module @berberine/widgets/window-error
 */

/**
 * The error codes of a change of the window data (`window_manager.errors`), each with its HTTP status. The route
 * `POST /api/widget-windows/<slug>` (`window_manager.route`) gives each code except `window-locked`: only an agent
 * change gives it (`window_manager.tools`).
 */
export const WINDOW_ERROR_STATUS = {
  'unknown-widget': 404,
  'no-window': 404,
  'not-resizable': 409,
  'window-locked': 409,
  'bad-request': 400,
} as const

/** One error code of the window route. */
export type WindowErrorCode = keyof typeof WINDOW_ERROR_STATUS

/** A refusal of a change of the window data (`window_manager.errors`). The route maps `status` to the HTTP status. */
export class WindowError extends Error {
  readonly code: WindowErrorCode
  readonly status: number

  constructor(code: WindowErrorCode, message: string) {
    super(message)
    this.name = 'WindowError'
    this.code = code
    this.status = WINDOW_ERROR_STATUS[code]
  }
}
