/**
 * The check of the adapter (`first_run.connect.check` of `docs/specs/first-run.md`). It starts the fixed path with
 * `--app berberine-check`, sends `initialize` and `tools/list`, and stops the adapter. It answers in at most 15 s.
 * @module
 */
import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { createInterface } from 'node:readline'

/** The agent name of the check. It is `CHECK_AGENT` of `@berberine/mcp`: its requests get no time of the last call. */
export const CHECK_AGENT = 'berberine-check'

/** The time limit of the check (`first_run.connect.check`). */
export const CHECK_LIMIT_MS = 15_000

/** The most characters of standard error that a result keeps. */
const STDERR_LIMIT = 500

/**
 * Why the check failed (`first_run.connect.check`):
 * - `adapter-missing`: the fixed path does not exist.
 * - `adapter-not-executable`: the fixed path is not a file that the operator can run.
 * - `adapter-failed`: the adapter exited before it answered, did not start, or answered with a JSON-RPC error.
 * - `no-answer`: the adapter gave no answer to `tools/list` in the time limit.
 * - `bad-answer`: the answer to `tools/list` has no tool `widget_list`.
 */
export type AdapterCheckCode = 'adapter-missing' | 'adapter-not-executable' | 'adapter-failed' | 'no-answer' | 'bad-answer'

export type AdapterCheckResult = { ok: true } | { ok: false, code: AdapterCheckCode, message: string }

const failed = (code: AdapterCheckCode, message: string): AdapterCheckResult => ({ ok: false, code, message })

/** The fixed path is a file that the operator can run, or the failure that tells why not. */
async function runnable(path: string): Promise<AdapterCheckResult> {
  try {
    if (!(await stat(path)).isFile()) return failed('adapter-not-executable', `${path} is not a file. Start berberine again to write it.`)
    await access(path, constants.X_OK)
    return { ok: true }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT' || code === 'ENOTDIR') return failed('adapter-missing', `${path} does not exist. Start berberine again to write it.`)
    return failed('adapter-not-executable', `${path} can not be run: ${error instanceof Error ? error.message : String(error)}. Start berberine again to write it.`)
  }
}

/**
 * Check the adapter at the fixed path `path`. The result never throws.
 *
 * Text on standard error alone does not fail the check, because the runtime of the adapter can write a warning. The
 * text goes into the message of a failure: an exit, an error answer, or the time limit.
 */
export async function checkAdapter(path: string, limitMs: number = CHECK_LIMIT_MS): Promise<AdapterCheckResult> {
  const file = await runnable(path)
  return file.ok ? talk(path, limitMs) : file
}

/** Start the adapter, send `initialize`, then `tools/list`, and read the answers. */
function talk(path: string, limitMs: number): Promise<AdapterCheckResult> {
  return new Promise((resolve) => {
    const child = spawn(path, ['--app', CHECK_AGENT], { stdio: ['pipe', 'pipe', 'pipe'] })
    let stderr = ''
    let done = false
    const lines = createInterface({ input: child.stdout })
    const withStderr = (message: string): string => {
      const text = stderr.trim()
      return text === '' ? message : `${message} Standard error: ${text.slice(-STDERR_LIMIT)}`
    }
    const finish = (result: AdapterCheckResult): void => {
      if (done) return
      done = true
      clearTimeout(timer)
      lines.close()
      // The adapter stops when its standard input closes. The signal stops a program that does not read it.
      child.stdin.end()
      child.kill()
      resolve(result)
    }
    const timer = setTimeout(() => {
      finish(failed('no-answer', withStderr(`The adapter gave no answer to tools/list in ${String(limitMs / 1000)} s.`)))
    }, limitMs)
    const send = (message: object): void => { child.stdin.write(`${JSON.stringify(message)}\n`) }
    // A write after the adapter exited fails with EPIPE. The event `close` gives the result of that exit.
    child.stdin.on('error', () => undefined)
    child.stderr.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-4 * STDERR_LIMIT) })
    child.on('error', (error) => { finish(failed('adapter-failed', `The adapter did not start: ${error.message}`)) })
    child.on('close', (code, signal) => {
      finish(failed('adapter-failed', withStderr(`The adapter exited (${signal ?? `code ${String(code)}`}) before it answered.`)))
    })
    lines.on('line', (line) => {
      const answer = parse(line)
      if (answer === undefined) {
        finish(failed('bad-answer', `The adapter wrote a line that is not JSON-RPC: ${line.slice(0, STDERR_LIMIT)}`))
        return
      }
      if (answer.id !== 1 && answer.id !== 2) return
      if (answer.error !== undefined) {
        finish(failed('adapter-failed', withStderr(`The adapter answered with an error: ${errorText(answer.error)}`)))
        return
      }
      if (answer.id === 1) {
        send({ jsonrpc: '2.0', method: 'notifications/initialized' })
        send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
        return
      }
      finish(hasWidgetList(answer.result) ? { ok: true } : failed('bad-answer', 'The answer to tools/list has no tool widget_list.'))
    })
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: CHECK_AGENT, version: '0' } } })
  })
}

interface Answer { id?: unknown, result?: unknown, error?: unknown }

function parse(line: string): Answer | undefined {
  try {
    const value: unknown = JSON.parse(line)
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : undefined
  } catch {
    return undefined
  }
}

function errorText(error: unknown): string {
  const message: unknown = error !== null && typeof error === 'object' ? (error as { message?: unknown }).message : undefined
  return typeof message === 'string' ? message : JSON.stringify(error)
}

function hasWidgetList(result: unknown): boolean {
  const tools: unknown = result !== null && typeof result === 'object' ? (result as { tools?: unknown }).tools : undefined
  return Array.isArray(tools) && tools.some((tool: unknown) => tool !== null && typeof tool === 'object' && (tool as { name?: unknown }).name === 'widget_list')
}
