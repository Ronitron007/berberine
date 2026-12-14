/**
 * The host part of `tools/widgets-main.mjs` for the custom agents of the Connect tab (spec `first_run`, part
 * `first_run.agents.custom`, unit first_run.custom).
 * - addCustomAgent of two names gives two IDs, and the record `$DSH_HOME/berberine/custom-agents.json` holds both.
 *   The name of a named agent gives agent-id-taken, and a name with no letter or digit gives bad-agent-name.
 * - tools/list through the real adapter with the ID of one agent gives that agent a call time in connectApps. The other
 *   agent has no time.
 * - forgetCustomAgent removes the record of each agent. A record that does not parse shows its problem in connectApps,
 *   and addCustomAgent refuses with custom-agents-unreadable and does not change the file.
 * This module is not a check by itself: `tools/widgets-main.mjs` calls it with the helpers of its host.
 * @module tools/widgets-main-custom
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const ADAPTER = join(ROOT, 'berberine/mcp/lib/adapter.js')

/**
 * Start the adapter with `--app <app>`, send initialize and tools/list, and give the names of the listed tools.
 * @param {string} home - the DSH_HOME of the host.
 * @param {string} app
 * @returns {Promise<string[] | string>} the tool names, or the reason of a failure.
 */
function listTools(home, app) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [ADAPTER, '--app', app], { env: { ...process.env, BERBERINE_HOME: home, DSH_HOME: home }, stdio: ['pipe', 'pipe', 'pipe'] })
    let stderr = ''
    let done = false
    const finish = (value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      child.stdin.end()
      child.kill()
      resolve(value)
    }
    const timer = setTimeout(() => { finish(`no answer in 15 s; standard error: ${stderr}`) }, 15_000)
    const send = (message) => { child.stdin.write(`${JSON.stringify(message)}\n`) }
    child.stdin.on('error', () => undefined)
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
    child.on('close', (code) => { finish(`the adapter exited with ${String(code)}; standard error: ${stderr}`) })
    createInterface({ input: child.stdout }).on('line', (line) => {
      let answer
      try {
        answer = JSON.parse(line)
      } catch {
        finish(`a line that is not JSON: ${line}`)
        return
      }
      if (answer.id === 1) {
        send({ jsonrpc: '2.0', method: 'notifications/initialized' })
        send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })
      } else if (answer.id === 2) {
        finish(answer.result?.tools?.map((tool) => tool.name) ?? `no tools: ${line}`)
      }
    })
    send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'widgets-main', version: '0' } } })
  })
}

/**
 * @param {{ route: (slug: string, action: string, args?: object) => Promise<{ status: number, body: any }>,
 *   check: (name: string, ok: boolean, detail?: string) => void, home: string }} host
 */
export async function customAgentsPart({ route, check, home }) {
  const record = join(home, 'berberine', 'custom-agents.json')
  const fixedPath = join(home, 'bin', 'berberine-mcp')
  const custom = async () => (await route('main', 'connectApps')).body?.result?.custom
  const add = async (name) => (await route('main', 'addCustomAgent', { name })).body?.result
  const readRecord = () => existsSync(record) ? JSON.parse(readFileSync(record, 'utf8')) : undefined
  rmSync(record, { force: true })

  const empty = await custom()
  check('first_run.agents.custom: connectApps gives no custom agent and the fixed path with no record',
    empty?.adapterPath === fixedPath && Array.isArray(empty.agents) && empty.agents.length === 0 && empty.problem === undefined, JSON.stringify(empty))
  const first = await add('My Agent')
  const second = await add('  Other Tool! ')
  check('first_run.agents.custom: addCustomAgent of two names gives two IDs',
    first?.ok === true && first.agent?.id === 'my-agent' && first.existed === false && second?.ok === true && second.agent?.id === 'other-tool' && second.agent.name === 'Other Tool!',
    JSON.stringify({ first, second }))
  const again = await add('my agent')
  check('first_run.agents.custom: addCustomAgent of a name with the same ID keeps the record', again?.ok === true && again.existed === true && again.agent?.addedAt === first?.agent?.addedAt, JSON.stringify(again))
  const taken = await add('Cursor')
  const check2 = await add('Berberine Check')
  const bad = await add('!!!')
  check('first_run.agents.custom: the ID of a named agent and of the check gives agent-id-taken, and a name with no letter gives bad-agent-name',
    taken?.code === 'agent-id-taken' && check2?.code === 'agent-id-taken' && bad?.code === 'bad-agent-name', JSON.stringify({ taken, check2, bad }))
  const kept = readRecord()
  check('first_run.agents.custom: the record holds the two agents with their names and times',
    JSON.stringify(kept?.agents?.map((agent) => [agent.id, agent.name])) === JSON.stringify([['my-agent', 'My Agent'], ['other-tool', 'Other Tool!']])
      && kept.agents.every((agent) => Number.isFinite(agent.addedAt)), JSON.stringify(kept))

  const tools = await listTools(home, 'my-agent')
  check('first_run.agents.custom: tools/list through the adapter with the ID my-agent lists widget_list', Array.isArray(tools) && tools.includes('widget_list'), JSON.stringify(tools))
  const called = await custom()
  const mine = called?.agents?.find((agent) => agent.id === 'my-agent')
  const other = called?.agents?.find((agent) => agent.id === 'other-tool')
  check('first_run.agents.custom: connectApps gives my-agent a call time after its add, and other-tool no time',
    called?.agents?.length === 2 && typeof mine?.lastRequestAt === 'number' && mine.lastRequestAt >= mine.addedAt && other !== undefined && other.lastRequestAt === undefined,
    JSON.stringify(called))

  const forgot = (await route('main', 'forgetCustomAgent', { id: 'my-agent' })).body?.result
  const left = readRecord()
  const afterForget = await custom()
  check('first_run.agents.custom: Forget removes the record of my-agent, and keeps other-tool',
    forgot?.ok === true && forgot.forgotten === true && JSON.stringify(left?.agents?.map((agent) => agent.id)) === '["other-tool"]'
      && JSON.stringify(afterForget?.agents?.map((agent) => agent.id)) === '["other-tool"]', JSON.stringify({ forgot, left, afterForget }))
  const forgotOther = (await route('main', 'forgetCustomAgent', { id: 'other-tool' })).body?.result
  check('first_run.agents.custom: Forget of the last agent leaves an empty record', forgotOther?.forgotten === true && readRecord()?.agents?.length === 0, JSON.stringify({ forgotOther, record: readRecord() }))

  writeFileSync(record, '{ not json')
  const broken = await custom()
  const refused = await add('New Agent')
  check('first_run.agents.custom: a record that does not parse shows its problem, and addCustomAgent refuses and keeps the file',
    typeof broken?.problem === 'string' && broken.agents?.length === 0 && refused?.code === 'custom-agents-unreadable' && readFileSync(record, 'utf8') === '{ not json',
    JSON.stringify({ broken, refused }))
  rmSync(record, { force: true })
}
