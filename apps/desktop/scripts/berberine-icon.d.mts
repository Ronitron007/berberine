/** Colours of the berberine site mark. */
export const BERBERINE_MARK: Readonly<{ tile: string, capsule: string, divider: string }>
export function iconDifference(a: string | Buffer, b: string | Buffer): Promise<number>
export function iconColour(input: string | Buffer, x: number, y: number): Promise<string>
export function sameColour(a: string, b: string, tolerance?: number): boolean
export function markProblems(input: string | Buffer): Promise<readonly string[]>
export function packagedIconChecks(appPath: string, plist: { CFBundleIconFile?: string }): Promise<readonly [name: string, ok: boolean, detail: string][]>
