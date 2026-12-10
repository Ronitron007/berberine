/**
 * The quit path of the Quit control of the main panel (main_widget.panel): the request of the Host, parsed at the IPC
 * boundary, and the round trip through DesktopHostProcess. The Host asks with `berberine-quit`, Electron main calls
 * its quit function, and the Host gets the answer with the same id. A Host of an Electron main with no quit function
 * gets a refusal.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DesktopHostProcess } from '../src/host-process.ts'
import { parseQuitRequest, QUIT_MESSAGE, runQuit } from '../src/berberine-quit.ts'

const roots: string[] = []
const hosts: DesktopHostProcess[] = []

/** A Host that asks to quit right after it is ready, and writes the answer to `quit-answer.json` in its profile folder. */
const QUIT_HOST = `
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
process.on('message', (message) => {
  if (message.type === 'desktop-auth') {
    process.send({ type: 'ready', url: 'http://127.0.0.1:3080/' }, () => {
      process.send({ type: 'berberine-quit', callId: 7 })
    })
    return
  }
  if (message.type === 'berberine-quit') {
    writeFileSync(join(process.argv[3], 'quit-answer.json'), JSON.stringify(message))
    return
  }
  if (message.type === 'shutdown') process.send({ type: 'shutdown-complete' }, () => process.disconnect())
})
process.send({ type: 'starting', runId: 'c254ab28-97c9-4382-95e6-2db9c66f98c8' })
`

function projectWithHost(): string {
  const project = mkdtempSync(join(tmpdir(), 'dsh-desktop-quit-test-'))
  roots.push(project)
  const packageRoot = join(project, 'node_modules', '@deepseek-ai', 'dsh-desktop-host')
  mkdirSync(join(packageRoot, 'lib'), { recursive: true })
  writeFileSync(join(packageRoot, 'package.json'), '{"name":"@deepseek-ai/dsh-desktop-host","type":"module"}\n')
  writeFileSync(join(packageRoot, 'lib', 'index.js'), QUIT_HOST)
  return project
}

async function answerOf(onQuit: (() => void) | undefined): Promise<unknown> {
  const runtime = projectWithHost()
  const options = { environment: process.env, ...(onQuit === undefined ? {} : { onQuit }) }
  const host = new DesktopHostProcess(process.execPath, runtime, runtime, options)
  hosts.push(host)
  await host.start()
  const file = join(runtime, 'quit-answer.json')
  await vi.waitFor(() => { if (!existsSync(file)) throw new Error('no answer yet') }, { timeout: 10_000, interval: 50 })
  return JSON.parse(readFileSync(file, 'utf8')) as unknown
}

afterEach(async () => {
  await Promise.all(hosts.splice(0).map(host => host.stop()))
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('the quit request of the panel (main_widget.panel)', () => {
  it('reads a quit request and refuses a message that is not one', () => {
    expect(parseQuitRequest({ type: QUIT_MESSAGE, callId: 2 })).toEqual({ callId: 2 })
    expect(parseQuitRequest({ type: QUIT_MESSAGE, callId: 1.5 })).toBeUndefined()
    expect(parseQuitRequest({ type: QUIT_MESSAGE })).toBeUndefined()
    expect(parseQuitRequest({ type: 'berberine-login-item', callId: 2 })).toBeUndefined()
    expect(parseQuitRequest(null)).toBeUndefined()
  })

  it('runs the quit function, and refuses with none or when it throws', () => {
    const quit = vi.fn()
    expect(runQuit(quit)).toEqual({ ok: true })
    expect(quit).toHaveBeenCalledTimes(1)
    expect(runQuit(undefined)).toEqual({ ok: false, message: 'Electron main has no quit path' })
    expect(runQuit(() => { throw new Error('no quit now') })).toEqual({ ok: false, message: 'no quit now' })
  })

  it('calls the quit function of Electron main one time for a request of the Host, and answers with the same id', async () => {
    const quit = vi.fn()
    expect(await answerOf(quit)).toEqual({ type: QUIT_MESSAGE, callId: 7, ok: true })
    expect(quit).toHaveBeenCalledTimes(1)
  })

  it('answers a Host of an Electron main with no quit function with a refusal', async () => {
    expect(await answerOf(undefined)).toEqual({ type: QUIT_MESSAGE, callId: 7, ok: false, message: 'Electron main has no quit path' })
  })
})
