import { outputTypes } from './output-schema.ts'

const [, , tsconfig, sourceDir] = process.argv
if (tsconfig === undefined || sourceDir === undefined) throw new Error('usage: output-child.js <tsconfig> <source folder>')
process.stdout.write(`RESULT ${JSON.stringify(outputTypes(tsconfig, sourceDir))}\n`)
