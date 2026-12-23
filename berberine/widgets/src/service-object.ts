/**
 * The service object behind the proxy that Cordis gives to a caller context. A service keeps its host parts in a module
 * `WeakMap` by this object, not in a property, so widget code can not reach them (as_host_guard_bypass).
 * @module @berberine/widgets/service-object
 */

/** The symbol under which a Cordis proxy of a service gives the service object (`symbols.original` of Cordis). */
const ORIGINAL = Symbol.for('cordis.original')

/** The service object of `service`, the `this` of a service method. */
export function serviceObject(service: object): object {
  return (service as Record<symbol, object | undefined>)[ORIGINAL] ?? service
}
