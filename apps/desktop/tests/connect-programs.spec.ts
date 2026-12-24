import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { connectActions } from '../../../berberine/widget-main/src/connect/actions.ts'
import { connectWriters, isOpen, runningPrograms, type ConnectEnv, type RunResult } from '../../../berberine/widget-main/src/connect/index.ts'

const PS = [
  '/Applications/Cursor.app/Contents/MacOS/Cursor',
  '/Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper.app/Contents/MacOS/Code Helper',
  '/Users/me/Library/Application Support/Claude/claude-code/2.1.355/claude.app/Contents/MacOS/claude',
  '-zsh',
  '',
].join('\n')

const envWith = (result: RunResult): ConnectEnv => ({ home: '/Users/me', appRoots: [], path: '', run: () => Promise.resolve(result) })

function actionsWith(running: readonly string[] | undefined) {
  const refuse = (): never => { throw new Error('refused') }
  return connectActions({
    writers: connectWriters(envWith({ code: 0, output: '' })),
    adapterPath: () => '/Users/me/.berberine/bin/berberine-mcp',
    lastRequests: () => ({}),
    running: () => Promise.resolve(running),
    logger: new Context().logger,
    busy: refuse,
    customFile: () => '/Users/me/no-such-folder/agents.json',
    refuse,
  })
}

describe('setup_flow.open: is the chat app open', () => {
  it('finds an app by its bundle and a command-line app by its name, and not by a helper or by other capitals', async () => {
    const env = envWith({ code: 0, output: PS })
    const running = await runningPrograms(env.run)
    if (running === undefined) throw new Error('the process list was not read')
    const open = Object.values(connectWriters(env)).filter((writer) => isOpen(running, writer.programs)).map((writer) => writer.id)
    expect(open).toEqual(['claude-code', 'cursor'])
  })

  it('gives no answer for a command-line app that it does not see, because such an app can run as node', async () => {
    const env = envWith({ code: 0, output: '/usr/local/bin/node' })
    const running = await runningPrograms(env.run) ?? []
    const writers = connectWriters(env)
    expect([writers['gemini-cli'], writers['claude-code'], writers.cursor].map((writer) => isOpen(running, writer.programs))).toEqual([undefined, undefined, false])
  })

  it('puts the answer and the words for after the add in the rows of the page', async () => {
    const rowsWith = async (output: string | undefined) => {
      const { apps } = await actionsWith(output === undefined ? undefined : output.split('\n')).connectApps()
      return Object.fromEntries(apps.map((row) => [row.id, row]))
    }
    const seen = await rowsWith(PS)
    expect([seen.cursor?.open, seen.vscode?.open, 'open' in (seen['gemini-cli'] ?? {})]).toEqual([true, false, false])
    expect(Object.values(seen).filter((row) => row.noRestart === true).map((row) => row.id).sort()).toEqual(['codex', 'hermes', 'vscode', 'zed'])
    expect(seen.cursor?.noCall).toContain('Customize')
    const unseen = await rowsWith(undefined)
    expect(Object.values(unseen).some((row) => 'open' in row)).toBe(false)
  })

  it('gives no answer when the process list can not be read', async () => {
    expect(await runningPrograms(envWith({ code: null, output: '', error: 'ENOENT' }).run)).toBeUndefined()
  })

  it('reads the process list of this computer', async ({ skip }) => {
    if (process.platform !== 'darwin') skip()
    const { runCommand } = await import('../../../berberine/widget-main/src/connect/cli.ts')
    expect((await runningPrograms(runCommand))?.some((path) => path.startsWith('/'))).toBe(true)
  })
})
