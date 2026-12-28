import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { connectWriters, type ConnectEnv } from '../../../berberine/widget-main/src/connect/index.ts'

const homes: string[] = []
afterEach(async () => { for (const home of homes.splice(0)) await rm(home, { recursive: true, force: true }) })

async function homeEnv(): Promise<ConnectEnv> {
  const home = await mkdtemp(join(tmpdir(), 'connect-place-'))
  homes.push(home)
  await mkdir(join(home, '.codex'))
  return { home, appRoots: [], path: '', run: () => Promise.resolve({ code: 0, output: '' }) }
}

const file = (path: string): string =>
  `Save them in ${path}, in one part with the heading berberine. If that part is there already, replace it.`

const places = (env: ConnectEnv): Record<string, string> =>
  Object.fromEntries(Object.values(connectWriters(env)).map(writer => [writer.id, writer.savePlace()]))

describe('agent_memory.setup.place: where each app saves the rules', () => {
  it('gives each app its own sentence', async () => {
    const other = 'Save them in the place that each new chat of yours reads.'
    expect(places(await homeEnv())).toEqual({
      'claude-desktop': 'Save them in your memory, as if I said: remember this.',
      'claude-code': file('~/.claude/CLAUDE.md'),
      'codex': file('~/.codex/AGENTS.md'),
      'vscode': 'Save them in your memory, for all my projects.',
      'cursor': 'Give me the lines, and I paste them into Customize, Rules.',
      'hermes': other, 'gemini-cli': other, 'zed': other, 'windsurf': other, 'lm-studio': other,
    })
  })

  it('names the real folder of CODEX_HOME and CLAUDE_CONFIG_DIR, with ~ only for the home folder', async () => {
    const env = await homeEnv()
    const moved = places({ ...env, codexHome: '/Volumes/work/codex', claudeConfigDir: join(env.home, 'claude') })
    expect([moved.codex, moved['claude-code']]).toEqual([file('/Volumes/work/codex/AGENTS.md'), file('~/claude/CLAUDE.md')])
  })

  it('names AGENTS.override.md of Codex only while it has text, also when it comes later', async () => {
    const env = await homeEnv()
    const { codex } = connectWriters(env)
    const override = join(env.home, '.codex', 'AGENTS.override.md')
    await writeFile(override, ' \n')
    expect(codex.savePlace()).toBe(file('~/.codex/AGENTS.md'))
    await writeFile(override, 'Use short words.\n')
    expect(codex.savePlace()).toBe(file('~/.codex/AGENTS.override.md'))
  })
})
