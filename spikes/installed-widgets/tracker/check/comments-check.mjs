/** Exercise the real tracker page with synthetic issues in a disposable browser profile. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = process.env.TRACKER_DSH_ROOT ?? process.cwd()
const pageDir = fileURLToPath(new URL('../page/', import.meta.url))
const { build } = createRequire(join(root, 'berberine/mcp/package.json'))('esbuild')
const { chromium } = createRequire(join(root, 'apps/web/package.json'))('playwright')
const shell = join(root, 'berberine/shell')
const bundle = await build({
  stdin: { resolveDir: pageDir, loader: 'tsx', contents: `
    import { createRoot } from 'react-dom/client'
    import { CallProvider } from './call.tsx'
    import { TrackerPage } from './view.tsx'
    const node = (kind, name, children = []) => ({
      id: name, name, kind, children, what: name, icon: 'folder', links: [], chats: [], state: 'todo',
    })
    const root = createRoot(document.getElementById('app'))
    window.renderRepo = (repo) => {
      const issue = (number, what) => ({
        ...node('issue', '#' + number), id: 'issue:' + number, what, icon: 'circle-dot',
        links: [{ label: 'Issue #' + number, url: 'https://github.com/test/' + repo + '/issues/' + number }],
      })
      const tree = node('root', repo, [
        issue(12, 'Restore window position after restarting the desktop app'),
        issue(13, 'Keep the selected filter when reopening the tracker'),
        node('unit', 'Settings', [issue(14, 'Settings panel'), {
          ...node('pr', '#387'), id: 'pr:387', links: [{label:'PR #387', url:'https://github.com/test/' + repo + '/pull/387'}],
        }]),
        { ...node('chat', 'Planning'), chat: 'chat-1' },
      ])
      const view = { root: tree, repo, now: Date.now(), chats: [{ id: 'chat-1', title: 'Planning', tool: 'codex', state: 'active', lastAt: Date.now(), status: 'working' }],
        boardActivity: [{ id: 7, from: 'codex', title: 'Review', nodes: ['pr:387'], lastActor: 'codex', status: 'open', lastActedAt: Date.now() }], readAt: {}, errors: {} }
      root.render(<CallProvider tools={null}><TrackerPage view={view} rerun={() => {}} /></CallProvider>)
    }
    window.renderRepo('desktop')
  ` },
  nodePaths: [join(shell, 'node_modules')], bundle: true, write: false, jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
})
const css = ['node_modules/tailwindcss/preflight.css', 'dist/tokens/berberine-tokens.css']
  .map(file => readFileSync(join(shell, file), 'utf8')).join('\n') +
  readFileSync(join(pageDir, 'styles.css'), 'utf8').replace(/^@(?:import|source).*$/gm, '')
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({ viewport: { width: 760, height: 560 } })
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    if (route.request().resourceType() !== 'document') {
      errors.push(route.request().url())
      return route.abort()
    }
    return route.fulfill({ contentType: 'text/html', body: '<style>body{font-family:system-ui}' + css + '</style><div id="app"></div>' })
  })
  const mount = async () => {
    await page.goto('https://tracker.test/')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
  }
  const button = name => page.getByRole('button', { name, exact: true })
  const select = id => page.locator('button[data-id="' + id + '"]').click()
  const comments = () => page.locator('[data-brne="tracker-private-comments"]').click()
  const input = page.locator('textarea')
  const entries = page.locator('[data-brne="tracker-comments"] li p')
  await mount()
  await select('issue:12')
  await comments()
  await input.fill('  ')
  assert.ok(await button('Add comment').isDisabled())
  await input.fill('First line\n<script>second</script>')
  await page.evaluate(() => window.renderRepo('desktop'))
  await input.press('Meta+Enter')
  assert.deepEqual(await entries.allTextContents(), ['First line\n<script>second</script>'])
  await input.fill('Another thought')
  await button('Add comment').click()
  assert.equal(await entries.first().textContent(), 'Another thought')
  assert.equal(await page.locator('[data-id="issue:12"] [title="Private comments"]').textContent(), '2')
  await input.fill('Draft for twelve')
  await select('issue:13')
  await comments()
  assert.equal(await input.inputValue(), '')
  assert.equal(await entries.count(), 0)
  await input.fill('Thirteen')
  await button('Add comment').click()
  await page.locator('[data-brne="tracker-view-kanban"]').click()
  await select('issue:12')
  await comments()
  assert.equal(await input.inputValue(), 'Draft for twelve')
  await button('Edit').first().click()
  await input.fill('Updated')
  await button('Save changes').click()
  assert.equal(await input.inputValue(), 'Draft for twelve')
  assert.equal(await entries.first().textContent(), 'Updated')
  await button('Delete').first().click()
  await button('Cancel').click()
  assert.equal(await entries.count(), 2)
  await button('Delete').first().click()
  await button('Confirm delete').click()
  assert.equal(await entries.count(), 1)
  await select('Settings')
  const add = async text => {
    assert.equal(await entries.count(), 0)
    await input.fill(text)
    await button('Add comment').click()
    assert.equal(await entries.first().textContent(), text)
  }
  await comments()
  await add('Unit note')
  await button('Details').click()
  await button('PR #387').click()
  await comments()
  await add('Pull request note')
  for (const name of ['Todo column', 'Kanban board', 'Board #7 · Review', 'Planning']) {
    await button('Private comments on ' + name).click()
    await add(name)
  }
  await page.locator('[data-brne="tracker-view-tree"]').click()
  await select('Planning')
  await comments()
  assert.equal(await entries.first().textContent(), 'Planning')
  await button('Private comments on Tree view').click()
  await add('Tree note')
  await select('Settings')
  await comments()
  assert.equal(await entries.first().textContent(), 'Unit note')
  await button('Details').click()
  await button('#14').click()
  await comments()
  assert.equal(await entries.count(), 0)
  await mount()
  await select('issue:12')
  await comments()
  assert.deepEqual(await entries.allTextContents(), ['First line\n<script>second</script>'])
  await select('Settings')
  await select('pr:387')
  await comments()
  assert.equal(await entries.first().textContent(), 'Pull request note')
  await page.setViewportSize({ width: 360, height: 500 })
  assert.ok(await page.locator('.brnet-card').evaluate(card => card.scrollWidth <= card.clientWidth))
  await page.evaluate(() => window.renderRepo('mobile'))
  await page.waitForFunction(() => document.querySelector('.brnet-repo').textContent === 'mobile')
  assert.equal(await entries.count(), 0)
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error('quota') } })
  await input.fill('Keep this draft')
  await button('Add comment').click()
  assert.match(await page.getByRole('alert').textContent(), /Couldn’t save/)
  assert.equal(await input.inputValue(), 'Keep this draft')
  assert.equal(await entries.count(), 0)
  await mount()
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(key => key.endsWith('/issues/12'))
    localStorage.setItem(key, '{broken')
  })
  await select('issue:12')
  await comments()
  assert.match(await page.getByRole('alert').textContent(), /Can’t read/)
  assert.equal(await input.count(), 0)
  assert.deepEqual(errors, [])
  console.log('comments-check: pass')
} finally {
  await browser.close()
}
