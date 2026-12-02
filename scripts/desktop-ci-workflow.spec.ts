import { readFileSync } from 'node:fs'
import { load } from 'js-yaml'
import { expect, it } from 'vitest'

// A missing fork workflow must fail this test even when the inherited DSH workflows are absent.
const workflow = load(readFileSync(new URL('../.github/workflows/desktop-ci.yml', import.meta.url), 'utf8')) as {
  on: Record<string, unknown>
  permissions: Record<string, string>
  jobs: Record<string, { name: string, 'runs-on': string, steps: Array<{ uses?: string, run?: string }> }>
}
const job = workflow.jobs.verify!

it('checks every proposed main merge on a read-only hosted runner', () => {
  expect(workflow.on).toEqual({ pull_request: { branches: ['main'] }, merge_group: { types: ['checks_requested'] }, push: { branches: ['main'] } })
  expect(workflow.permissions).toEqual({ contents: 'read' })
  expect(job.name).toBe('deepwidgets / verify')
  expect(job['runs-on']).toBe('ubuntu-24.04')
  expect(job).not.toHaveProperty('if')
  expect(job).not.toHaveProperty('continue-on-error')
  for (const step of job.steps) {
    expect(step).not.toHaveProperty('if')
    expect(step).not.toHaveProperty('continue-on-error')
    if (step.uses) expect(step.uses).toMatch(/^actions\/[\w-]+@[a-f0-9]{40}$/u)
  }
})

it('installs the lockfile before building and exercises the shipped behavior', () => {
  const commands = job.steps.map(step => step.run ?? '')
  const install = commands.indexOf('pnpm install --frozen-lockfile')
  const build = commands.indexOf('pnpm run build:artifacts')
  expect(install).toBeGreaterThanOrEqual(0)
  expect(build).toBeGreaterThan(install)
  expect(commands.indexOf('pnpm run build:check')).toBeGreaterThan(build)
  expect(commands.indexOf('pnpm run build:desktop')).toBeGreaterThan(build)
  for (const check of ['desktop-ci-workflow.spec.ts', 'desktop-build-version.spec.ts', 'packaged-runtime-verification.spec.ts',
    'runtime-tree.spec.ts', 'crash-report.spec.ts', 'deepwidgets-origin.spec.ts', 'connect-adapter.spec.ts',
    'deepwidgets-supervisor.spec.ts', 'deepwidgets-menu-bar.spec.ts', 'deepwidgets-windows.spec.ts',
    'tools/widget-kit-imports.mjs', '--root deepwidgets/shell', 'crash_lifecycle/replay',
    'tools/widgets-action-replay.mjs', 'tools/connect-adapter.mjs']) {
    expect(commands.findIndex(command => command.includes(check)), check).toBeGreaterThan(build)
  }
})
