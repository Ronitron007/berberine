import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it } from 'vitest'
import { gateNextStep } from '../src/gate-next-step.ts'
import { outputGate } from '../src/output-gate.ts'

const work = mkdtempSync(join(tmpdir(), 'output-gate-'))
afterAll(() => { rmSync(work, { recursive: true, force: true }) })

/** The gate with a process that runs `code` in place of the reader. */
function gate(name: string, code: string, gaps?: 'warn'): ReturnType<typeof outputGate> {
  const child = join(work, `${name}.mjs`)
  writeFileSync(child, code)
  return outputGate(work, 'tsconfig.json', child, gaps)
}

it.each([
  ['a result over the buffer limit', "process.stdout.write('RESULT {\"returns\":\"' + 'x'.repeat(70 * 1024 * 1024) + '\"}\\n')", 'maxBuffer'],
  ['a cut result', "process.stdout.write('RESULT {\"returns\":')", ''],
  ['a process that throws', "throw new Error('Invalid string length')", 'Invalid string length'],
])('output_parse_throws: %s is a refusal with a next step, not an error', async (name, code, reason) => {
  const { report, types } = await gate(name.replaceAll(' ', '-'), code)
  expect(types).toBeUndefined()
  expect(report).toMatchObject({ gate: 'output', ok: false })
  expect(report.diagnostics).toEqual([expect.stringMatching(/^the gate could not read the return types of the handlers: /)])
  expect(report.diagnostics[0]).toContain(reason)
  expect(gateNextStep('output', report.diagnostics)).toContain('Return a small object')
})

it('contract.existing: the same failure is a warning for the Reload of the operator', async () => {
  const { report, types } = await gate('warn', "process.stdout.write('RESULT {')", 'warn')
  expect([types, report.ok, report.diagnostics, report.warnings.length]).toEqual([undefined, true, [], 1])
})

it('keeps the next step of a refused type', () => {
  expect(gateNextStep('output', ['src/index.ts:1:1: action a: result is unknown'])).toContain('can not be or hold unknown or any')
})
