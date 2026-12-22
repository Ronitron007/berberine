/**
 * The process of the output gate (`contract.returns`): it reads the return types of the handlers. The TypeScript program
 * takes about 0.6 s of synchronous work, and that would stop each widget in the host process.
 *
 * Usage: `<node> output-child.js <tsconfig> <source folder>`. It prints one line, `RESULT ` and the JSON of an
 * {@link OutputTypes}.
 * @module @berberine/mcp/output-child
 */
import { outputTypes } from './output-schema.ts'

const [, , tsconfig, sourceDir] = process.argv
if (tsconfig === undefined || sourceDir === undefined) throw new Error('usage: output-child.js <tsconfig> <source folder>')
process.stdout.write(`RESULT ${JSON.stringify(outputTypes(tsconfig, sourceDir))}\n`)
