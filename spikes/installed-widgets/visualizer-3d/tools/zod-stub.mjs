// The host gives the widget zod. The local tests call the handlers directly, so a schema here only has to exist.
const any = new Proxy(function () {}, { get: (_t, k) => (k === 'then' ? undefined : any), apply: () => any })
export const z = any
export default any
