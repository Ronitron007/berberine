#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { createWriteStream, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { homedir, tmpdir, userInfo } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const OLD = 'deepwidgets'
const OLD_COMMIT = process.env.RENAME_MIGRATION_OLD_COMMIT ?? '59c6c5d36d'
const requireFromMcp = createRequire(join(ROOT, 'berberine/mcp/package.json'))
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(requireFromMcp.resolve('@modelcontextprotocol/client')).href)
const { migrateDataHome } = await import(pathToFileURL(join(ROOT, 'apps/desktop/src/berberine-migration.ts')).href)

const named = process.env.RENAME_MIGRATION_OLD_USER
const oldUser = named === '~' || named?.startsWith('~/') ? join(homedir(), named.slice(1)) : named
const real = (path) => { try { return realpathSync(path) } catch { return resolve(path) } }
if (oldUser !== undefined && [homedir(), userInfo().homedir].some((home) => real(home) === real(oldUser)) && process.env.RENAME_MIGRATION_ALLOW_REAL_HOME !== '1') {
  console.error(`rename-migration: RENAME_MIGRATION_OLD_USER is the home folder of this computer (${oldUser}). The check would move its data home. Set RENAME_MIGRATION_ALLOW_REAL_HOME=1 to do that.`)
  process.exit(2)
}
const work = realpathSync(mkdtempSync(join(process.env.RENAME_MIGRATION_TMP ?? tmpdir(), 'rename-migration-')))
const user = resolve(oldUser ?? join(work, 'user'))
const oldHome = join(user, `.${OLD}`)
const newHome = join(user, '.berberine')
const results = []
let oldTree

function check(name, ok, detail = '') {
  results.push({ name, ok: Boolean(ok) })
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail === '' ? '' : `: ${String(detail).slice(0, 1200)}`}`)
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

async function startHost(tree, home, log) {
  if (home !== undefined) mkdirSync(home, { recursive: true })
  const out = createWriteStream(join(work, log), { flags: 'a' })
  const port = await freePort()
  const env = { ...process.env, HOME: user, DSH_HOME: home, OPENUI_TELEMETRY_DISABLED: '1' }
  delete env.BERBERINE_HOME
  if (home === undefined) delete env.DSH_HOME
  const child = spawn(process.execPath, [join(tree, 'tools/fixtures/kit-host.mjs'), '--profile', 'web', '--host', '127.0.0.1', '--port', String(port), '--no-open'], { cwd: home ?? user, env, stdio: ['ignore', 'pipe', 'pipe'] })
  child.stderr.pipe(out)
  await new Promise((resolve, reject) => {
    let text = ''
    const timer = setTimeout(() => reject(new Error('the host did not print its URL in 120 s')), 120_000)
    child.stdout.on('data', (chunk) => { out.write(chunk); text += chunk; if (/token=\S+/.test(text)) { clearTimeout(timer); resolve() } })
    child.once('exit', (code) => { clearTimeout(timer); reject(Object.assign(new Error(`the host exited with ${String(code)}`), { exitCode: code })) })
  })
  const stop = async () => {
    if (child.exitCode !== null) return
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill('SIGTERM')
    const timer = setTimeout(() => child.kill('SIGKILL'), 10_000)
    await exited
    clearTimeout(timer)
  }
  return { port, stop }
}

async function connect(port, dataFolder) {
  const base = `http://127.0.0.1:${String(port)}`
  for (let i = 0; i < 120; i += 1) {
    const challenge = randomBytes(16).toString('base64url')
    const answer = await fetch(`${base}/mcp/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ agent: 'Rename Check', challenge }) }).catch(() => undefined)
    if (answer?.status === 200) {
      const issued = await answer.json()
      const { nonce } = JSON.parse(readFileSync(join(dataFolder, 'mcp.json'), 'utf8'))
      if (createHmac('sha256', nonce).update(challenge).digest('hex') !== issued.proof) throw new Error('the server did not prove the nonce of mcp.json')
      const client = new Client({ name: 'rename-migration-check', version: '0.0.0' })
      await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${issued.token}` } } }))
      const call = async (name, args = {}) => {
        const result = await client.callTool({ name, arguments: args })
        try { return result.structuredContent ?? JSON.parse(result.content?.[0]?.text ?? 'null') } catch { return null }
      }
      return { client, call }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('no token')
}

function writeFiles(dir, files) {
  for (const file of files) {
    mkdirSync(dirname(join(dir, file.path)), { recursive: true })
    writeFileSync(join(dir, file.path), file.text)
  }
  return dir
}

async function makeOldHome() {
  oldTree = join(work, 'old-tree')
  const sh = (file, args, cwd = ROOT) => execFileSync(file, args, { cwd, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: '0', OPENUI_TELEMETRY_DISABLED: '1' } })
  console.log(`rename-migration: the old tree of ${OLD_COMMIT} in ${oldTree}`)
  sh('git', ['worktree', 'add', '--detach', oldTree, OLD_COMMIT])
  sh('corepack', ['pnpm', 'install', '--frozen-lockfile', '--offline'], oldTree)
  sh('corepack', ['pnpm', 'run', 'build:artifacts'], oldTree)
  const host = await startHost(oldTree, oldHome, 'old-host.log')
  try {
    const { client, call } = await connect(host.port, join(oldHome, OLD))
    const template = (await call('widget_template', { slug: 'old-page', title: 'Old page' })).files
    const page = (await call('library_template', { slug: 'old-page' })).files
    const source = template.find((file) => file.path === 'src/index.ts')
    source.text = source.text.replace("    title: 'Old page',", "    title: 'Old page',\n    catalog: 'old-page@1',")
    const pageInstall = await call('widget_install', { dir: writeFiles(join(user, 'agent', 'old-page'), [...template, ...page]) })
    const plainDir = writeFiles(join(user, 'agent', 'old-plain'), (await call('widget_template', { slug: 'old-plain', title: 'Old plain' })).files)
    await call('widget_install', { dir: plainDir })
    const second = await call('widget_install', { dir: plainDir })
    const add = await call('widget_call', { slug: 'old-plain', action: 'add', args: { by: 3 } })
    if (pageInstall?.application !== 'applied' || second?.application !== 'applied' || add?.result?.count !== 3) throw new Error(`the old host did not make the old widgets: ${JSON.stringify({ pageInstall, second, add }).slice(0, 600)}`)
    await client.close()
  } finally {
    await host.stop()
  }
  writeFileSync(join(oldHome, OLD, 'settings.json'), '{"modes":{"window":false}}\n')
  mkdirSync(join(user, '.cursor'), { recursive: true })
  writeFileSync(join(user, '.cursor', 'mcp.json'), JSON.stringify({ mcpServers: { [OLD]: { command: join(oldHome, 'bin', `${OLD}-mcp`), args: ['--app', 'cursor'] } } }))
}

function textFiles(folder) {
  const out = []
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('page-') && entry.name !== '.plugin-manager') out.push(...textFiles(path))
    else if (entry.isFile() && /\.(json|ya?ml)$/.test(entry.name)) out.push(path)
  }
  return out
}

async function main() {
  if (oldUser === undefined) await makeOldHome()
  check('the old home exists before the migration', existsSync(join(oldHome, OLD, 'mcp-tokens.json')) || existsSync(join(oldHome, OLD)), oldHome)

  const result = migrateDataHome(user, {}, newHome)
  for (const line of result.lines) console.log(`  migration: ${line}`)
  check('the migration moved ~/.deepwidgets to ~/.berberine', existsSync(join(newHome, 'berberine')) && !existsSync(join(newHome, OLD)), result.lines.join(' | '))
  check('a file with a note takes the old place of the home', lstatSync(oldHome, { throwIfNoEntry: false })?.isFile() === true && readFileSync(oldHome, 'utf8').includes('stops the app before the rename'))
  check('the settings stay', readFileSync(join(newHome, 'berberine', 'settings.json'), 'utf8').includes('"window":false'))
  check('the record for the chat apps exists', existsSync(join(newHome, 'berberine', 'rename-agents.json')))
  const profile = join(newHome, 'profiles', 'web')
  const outside = (text) => [realpathSync(user), user].reduce((rest, path) => rest.replaceAll(path, '<user>'), text)
  const stale = textFiles(profile).filter((file) => !file.endsWith('berberine-widget.json')).filter((file) => { const text = readFileSync(file, 'utf8'); return text.includes(oldHome) || /deepwidgets/i.test(outside(text)) })
  check('no profile file keeps an old name or the old home path', stale.length === 0, stale.join(', '))
  const manifest = JSON.parse(readFileSync(join(profile, 'package.json'), 'utf8'))
  const links = Object.entries(manifest.dependencies ?? {})
  const broken = links.filter(([name, spec]) => !existsSync(join(profile, 'node_modules', name)) || realpathSync(join(profile, 'node_modules', name)) !== realpathSync(String(spec).replace(/^link:/, '')))
  check('each link dependency of the profile resolves to its folder in berberine-widgets', links.length === 2 && broken.length === 0 && links.every(([, spec]) => String(spec).includes('/berberine-widgets/')), JSON.stringify({ links, broken }))
  check('the bundle list names the new packages', manifest.dsh.profile.bundles.includes('@berberine/widget-main') && manifest.dsh.profile.bundles.includes('berberine-agent-old-page'), JSON.stringify(manifest.dsh.profile.bundles))
  const kitVersion = join(newHome, 'berberine', 'kit', 'current')
  check('the kit names the new core', !readFileSync(join(kitVersion, 'package.json'), 'utf8').includes(OLD) && readFileSync(join(kitVersion, 'pnpm-lock.yaml'), 'utf8').includes('@berberine/shell'))
  const addAuthorLines = (file) => {
    const text = readFileSync(file, 'utf8')
    writeFileSync(file, text.replace(/^( *)title: '.*',$/m, "$&\n$1about: 'A widget of the old app.',").replace(/kind: '(?:query|mutation)',/g, "$& description: 'An old action.',"))
  }
  const sourceOf = (slug) => JSON.parse(readFileSync(join(profile, 'berberine-widgets', slug, 'berberine-widget.json'), 'utf8')).source
  const pageSource = sourceOf('old-page')
  check('the page sources of old-page import @berberine/*', readFileSync(join(pageSource, 'page', 'main.tsx'), 'utf8').includes('@berberine/widget-kit') && !/deepwidgets|dw-core/.test(readFileSync(join(pageSource, 'page', 'styles.css'), 'utf8')) && readFileSync(join(pageSource, 'src', 'index.ts'), 'utf8').includes("'berberine:widget'"))

  if (oldTree !== undefined) {
    let failure
    try {
      const old = await startHost(oldTree, undefined, 'old-host-after.log')
      await old.stop()
    } catch (error) {
      failure = error
    }
    check('a CLI host of the old commit with no home variable stops on the file, and the file stays',
      failure?.exitCode !== undefined && failure.exitCode !== 0 && lstatSync(oldHome).isFile(), failure instanceof Error ? failure.message : 'the old host started')
  }

  const host = await startHost(ROOT, newHome, 'new-host.log')
  try {
    const { client, call } = await connect(host.port, join(newHome, 'berberine'))
    const list = await call('widget_list')
    check('widget_list gives both old widgets', ['old-page', 'old-plain'].every((slug) => list?.widgets?.some((widget) => widget.slug === slug)), JSON.stringify(list))
    const got = await call('widget_call', { slug: 'old-plain', action: 'get' })
    check('old-plain keeps its count 3', got?.result?.count === 3, JSON.stringify(got))
    const old = await call('widget_describe', { slug: 'old-page' })
    check('widget_describe of old-page names each missing author line', old?.about === null && old.gaps?.includes('about') && old.gaps.length === old.actions.length + 1, JSON.stringify(old?.gaps ?? old))
    for (const slug of ['old-page', 'old-plain.b']) addAuthorLines(join(sourceOf(slug), 'src', 'index.ts'))
    let reload
    for (let i = 0; i < 60; i += 1) {
      reload = await call('widget_reload', { slug: 'old-page' })
      if (reload?.error?.code !== 'kit-unavailable') break
      await new Promise((resolve) => setTimeout(resolve, 2000))
    }
    const gates = reload?.gates?.map((gate) => `${gate.gate}:${String(gate.ok)}`).join(',') ?? ''
    check('widget_reload of old-page passes each gate on the migrated kit', reload?.application === 'applied' && reload.gates.every((gate) => gate.ok) && gates.includes('page-build:true'), JSON.stringify(reload).slice(0, 1200))
    const again = await call('widget_install', { dir: sourceOf('old-plain.b') })
    const after = await call('widget_call', { slug: 'old-plain', action: 'get' })
    check('a new install of old-plain applies and keeps its count', again?.application === 'applied' && after?.result?.count === 3, JSON.stringify({ again: again?.application ?? again, after }))
    let cursor
    for (let i = 0; i < 40; i += 1) {
      cursor = JSON.parse(readFileSync(join(user, '.cursor', 'mcp.json'), 'utf8')).mcpServers
      if (cursor.berberine !== undefined && !existsSync(join(newHome, 'berberine', 'rename-agents.json'))) break
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
    check('the Cursor entry is berberine with the new fixed path, and the record is gone',
      cursor?.berberine?.command === join(newHome, 'bin', 'berberine-mcp') && cursor?.[OLD] === undefined && !existsSync(join(newHome, 'berberine', 'rename-agents.json')), JSON.stringify(cursor))
    await client.close()
  } finally {
    await host.stop()
  }
}

try {
  await main()
} catch (error) {
  check('the check ran to its end', false, error instanceof Error ? error.stack : String(error))
} finally {
  if (oldTree !== undefined) {
    try { execFileSync('git', ['worktree', 'remove', '--force', oldTree], { cwd: ROOT, stdio: 'ignore' }) } catch { /* the folder goes below */ }
  }
  if (process.env.RENAME_MIGRATION_KEEP !== '1') rmSync(work, { recursive: true, force: true })
  else console.log(`rename-migration: work folder ${work}`)
}
const failed = results.filter((item) => !item.ok)
console.log(`rename-migration: ${String(results.length - failed.length)} passed, ${String(failed.length)} failed`)
process.exit(failed.length === 0 ? 0 : 1)
