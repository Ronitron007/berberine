import { join } from 'node:path'
import type { TsdownPlugin } from 'tsdown'
import { clientLibrary } from '../../packages/client/tsdown.client.ts'
import { outputTypes } from './src/output-schema.ts'

const returnsFile = (packageDir: string): TsdownPlugin => ({
  name: 'berberine-returns',
  generateBundle() {
    const { returns, $defs, rest, diagnostics } = outputTypes(join(packageDir, 'tsconfig.host.json'), join(packageDir, 'src'))
    if (rest !== undefined) diagnostics.push('the name of an action has no literal type')
    if (diagnostics.length > 0) this.error(`contract.returns: ${diagnostics.join('\n')}`)
    this.emitFile({ type: 'asset', fileName: 'returns.json', source: JSON.stringify({ returns, $defs }) })
  },
})

export const builtInWidget = (packageDir: string): ReturnType<typeof clientLibrary> => (inline) =>
  clientLibrary(packageDir, ['lib/types/index.js'])(inline).map((config) => config.entry === '' ? config : { ...config, plugins: [config.plugins, returnsFile(packageDir)] })
