/**
 * The tsdown config of a built-in widget package (`contract.returns`): the library build, and `lib/returns.json`, the
 * output types of its actions. An agent bundle gets the same file from its install. A return type that is or holds
 * `unknown` or `any` fails the build, as it fails an install.
 */
import { join } from 'node:path'
import type { TsdownPlugin } from 'tsdown'
import { clientLibrary } from '../../packages/client/tsdown.client.ts'
import { outputTypes } from './src/output-schema.ts'

const returnsFile = (packageDir: string): TsdownPlugin => ({
  name: 'berberine-returns',
  generateBundle() {
    const { returns, $defs, rest, diagnostics } = outputTypes(join(packageDir, 'tsconfig.host.json'), join(packageDir, 'src'))
    // No test run gives the names here, so each name must be in the types.
    if (rest !== undefined) diagnostics.push('the name of an action has no literal type')
    if (diagnostics.length > 0) this.error(`contract.returns: ${diagnostics.join('\n')}`)
    this.emitFile({ type: 'asset', fileName: 'returns.json', source: JSON.stringify({ returns, $defs }) })
  },
})

/** The config of the built-in widget package in `packageDir`, whose code is `lib/types/index.js`. */
export const builtInWidget = (packageDir: string): ReturnType<typeof clientLibrary> => (inline) =>
  clientLibrary(packageDir, ['lib/types/index.js'])(inline).map((config) => config.entry === '' ? config : { ...config, plugins: [config.plugins, returnsFile(packageDir)] })
