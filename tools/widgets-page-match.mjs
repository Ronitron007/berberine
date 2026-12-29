#!/usr/bin/env node
import { existsSync, mkdtempSync, readFileSync, readlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { agentDeps, checks, Host, ROOT, short } from '../.agents/skills/widget-state-models/widget_install/replay/lib.mjs'
import { code, filesOf, whenKitReady } from './fixtures/installed-widget.mjs'
import { NEXT_LIBRARY, pageSource, writePageWidget } from './fixtures/page-widget.mjs'

const SLUG = 'page-match'
const CUT = 'page-cut'
const MATCH_LIMIT_MS = 10_000
const FIRST = 'berberine-agent-page-match'
const SECOND = `${FIRST}.b`

const work = mkdtempSync(join(tmpdir(), 'berberine-page-match-'))
const host = new Host(work)
const { check, done } = checks('widgets-page-match')
const slugDir = join(host.home, 'profiles/web/berberine-widgets', SLUG)
const servesNext = () => Object.values(filesOf(join(slugDir, 'page'))).some((file) => file.includes('next: '))

async function untilNext(want) {
  const until = Date.now() + MATCH_LIMIT_MS
  while (servesNext() !== want && Date.now() < until) await sleep(100)
  return servesNext() === want
}

async function liveRow() {
  const ins = await host.inspector()
  try {
    const row = String((await ins.run(`return wc.ctx.get('widgetRecords').rowsOf('${SLUG}')`))?.live)
    return row.slice(row.lastIndexOf(':') + 1)
  } finally { ins.close() }
}

function lineOf(text) {
  const lines = readFileSync(join(ROOT, 'berberine/mcp/lib/index.js'), 'utf8').split('\n')
  const found = lines.flatMap((line, index) => line.includes(text) ? [index] : [])
  if (found.length !== 1) throw new Error(`${text} is on ${String(found.length)} lines of the built file`)
  return found[0]
}

async function dieAt(text, install) {
  const ins = await host.inspector()
  await ins.send('Debugger.enable')
  const set = await ins.send('Debugger.setBreakpointByUrl', { urlRegex: 'berberine/mcp/lib/index\\.js$', lineNumber: lineOf(text), condition: "process.kill(process.pid, 'SIGKILL'), false" })
  if (set.locations?.length !== 1) throw new Error(`no breakpoint at ${text}`)
  await install().catch(() => undefined) // ignore-error: the host dies during this call, so the call has no answer
  return (await host.exited).sig === 'SIGKILL'
}

try {
  await host.start()
  const old = writePageWidget(join(work, 'agent', 'old'), SLUG)
  const next = writePageWidget(join(work, 'agent', 'next'), SLUG, {
    'page/library.tsx': NEXT_LIBRARY,
    'src/index.ts': pageSource(SLUG).replace('  ctx.widgets.register({', "  if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PAGE_MATCH_FAULT === '1') throw new Error('the new version does not start')\n  ctx.widgets.register({"),
  })
  const install = (dir) => whenKitReady(() => host.call('widget_install', { dir }))
  const first = await install(old)
  check('the old version installs with its page', !first.isError && !servesNext(), short(first.body?.error))

  const died = await dieAt('const page = await this.linkPage(slug', () => install(next))
  check('the host dies after the code switch and before the page switch, so the old page is still linked', died && JSON.stringify(agentDeps(host.home, SLUG)) === JSON.stringify([SECOND]) && !servesNext())
  await host.start()
  check('the next start links the page of the code that runs', await untilNext(true) && await liveRow() === SECOND, readlinkSync(join(slugDir, 'page')))

  const back = await install(old)
  check('the old version installs again', !back.isError && !servesNext(), short(back.body?.error))
  const cut = await dieAt('const removal = await this.removeBundleOf(slug, old)', () => install(next))
  check('the host dies with both versions installed', cut && JSON.stringify(agentDeps(host.home, SLUG)) === JSON.stringify([FIRST, SECOND]), short(agentDeps(host.home, SLUG)))
  await host.start()
  check('with both installed, the next start links the page of the new version, which runs', await untilNext(true) && await liveRow() === SECOND)
  await host.stop()
  await host.start({ PAGE_MATCH_FAULT: '1' })
  check('when the new version does not start and the old one takes over, the page is the old one too', await untilNext(false) && await liveRow() === FIRST, await liveRow())

  const cutDir = join(slugDir, '..', CUT)
  const early = await dieAt('await this.services.pluginManager.installBundle(folder)', () => install(writePageWidget(join(work, 'agent', 'cut'), CUT)))
  check('the host dies after a new widget is written and before it is installed', early && existsSync(join(cutDir, 'berberine-widget.json')) && agentDeps(host.home, CUT).length === 0)
  await host.start()
  const afterMatch = code(await host.call('widget_reload', { slug: CUT }))
  check('the next start links no page for a widget that is not installed', afterMatch === 'not-installed' && !existsSync(join(cutDir, 'page')), afterMatch)
} catch (error) {
  check('the check runs to its end', false, error instanceof Error ? error.stack : String(error))
} finally { await host.stop() }
done(work)
