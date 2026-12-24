const ORIGINAL = Symbol.for('cordis.original')

export function serviceObject(service: object): object {
  return (service as Record<symbol, object | undefined>)[ORIGINAL] ?? service
}
