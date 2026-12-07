/** Product version and macOS bundle build declared by berberine. */
export interface BerberineRelease {
  version: string
  build: number
}
export function parseBerberineRelease(text: string, source: string): BerberineRelease
export function readBerberineRelease(): BerberineRelease
