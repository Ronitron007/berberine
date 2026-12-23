export const WINDOW_ERROR_STATUS = {
  'unknown-widget': 404,
  'no-window': 404,
  'not-resizable': 409,
  'window-locked': 409,
  'bad-request': 400,
} as const

export type WindowErrorCode = keyof typeof WINDOW_ERROR_STATUS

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
