/** Product version and macOS bundle build declared by deepWidgets. */
export interface DeepwidgetsRelease {
  version: string
  build: number
}
export function parseDeepwidgetsRelease(text: string, source: string): DeepwidgetsRelease
export function readDeepwidgetsRelease(): DeepwidgetsRelease
