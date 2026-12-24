import { describe, expect, it } from 'vitest'
import { connectWriters, isOpen, runningPrograms, type ConnectEnv, type RunResult } from '../../../berberine/widget-main/src/connect/index.ts'

const PS = [
  '/Applications/Cursor.app/Contents/MacOS/Cursor',
  '/Applications/Visual Studio Code.app/Contents/Frameworks/Code Helper.app/Contents/MacOS/Code Helper',
  '/Users/me/Library/Application Support/Claude/claude-code/2.1.355/claude.app/Contents/MacOS/claude',
  '-zsh',
  '',
].join('\n')

const envWith = (result: RunResult): ConnectEnv => ({ home: '/Users/me', appRoots: [], path: '', run: () => Promise.resolve(result) })

describe('setup_flow.open: is the chat app open', () => {
  it('finds an app by its bundle and a command-line app by its name, and not by a helper or by other capitals', async () => {
    const env = envWith({ code: 0, output: PS })
    const running = await runningPrograms(env.run)
    if (running === undefined) throw new Error('the process list was not read')
    const open = Object.values(connectWriters(env)).filter((writer) => isOpen(running, writer.programs)).map((writer) => writer.id)
    expect(open).toEqual(['claude-code', 'cursor'])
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
