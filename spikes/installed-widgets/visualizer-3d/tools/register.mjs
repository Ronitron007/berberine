// Lets node run the extensionless relative imports of src/ for the local tests.
import { registerHooks } from 'node:module'
registerHooks({
  resolve(specifier, context, next) {
    // The host gives zod. Outside the host, a stub stands in, because the tests call the handlers directly.
    if (specifier === 'zod') {
      try { return next(specifier, context) } catch { return next(new URL('./zod-stub.mjs', import.meta.url).href, context) }
    }
    if (/^\.\.?\//.test(specifier) && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(`${specifier}.ts`, context)
    return next(specifier, context)
  },
})
