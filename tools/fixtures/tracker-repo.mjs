/**
 * The fixture of the tracker checks (`tracker.first.check`): a repository with a bare `origin` and a clone, a stub `gh`
 * that prints fixed GraphQL answers, and lines of the events file. `tools/tracker.mjs` and the `DSH_SMOKE_TRACKER` run
 * of `tools/smoke-desktop.mjs` use it.
 *
 * The fixture gives each state of `tracker.states` on at least one node:
 * - `alpha.one` is done: PR #1 merged, no open PR.
 * - `alpha.two` needs you: open PR #2 on the branch `rohan/odd-name`, which does not match the unit, and the chat `s1` on
 *   that branch has a needs-you line (join step 1). The PR body has a `Chats:` line with a Claude Code link and a Cursor
 *   link.
 * - `alpha.three` is active: the chat `s2` on `rohan/alpha.three`, with no PR, had an event 2 hours ago (join step 2).
 * - `alpha.four` is to do.
 * - `beta.one` is blocked: its cell Needs names `alpha.three`, which is not done. The spec `beta` waits for `alpha`.
 * The plan of `gamma` has a row of `alpha.one` too, so `alpha.one` has two nodes, `unit:alpha:alpha.one` and
 * `unit:gamma:alpha.one`, and each one is done.
 * Loose ends gets the spec `gamma` (the map does not name it), the map name `nothere` (no such spec), the open PR #3 with
 * a title that starts with no known name, and the chat `s3` on a random branch. The chat `s9` is in another folder, so
 * it is not a chat of this repository. The chat `s2` has an `idle_prompt` notification, which does not make it wait for the
 * operator. The chat `s4` in Loose ends has a `permission_prompt` notification, so it needs you. The chat `s5` on
 * `rohan/beta-first` goes under the spec `beta`: the plain name drops the last part `-first`.
 * @module
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MAP = `- facet: Alpha facet
  icon: cpu
  about: The first part of the fixture.
  parts:
    - spec: alpha
    - facet: Inner
      about: A facet in a facet.
      parts:
        - spec: beta
          waits: alpha
- facet: Other facet
  icon: plug
  about: A facet with a spec that does not exist.
  parts:
    - spec: nothere
`

const SPECS = {
  'alpha.md': '# Alpha spec `alpha`\n\nAlpha builds the first part of the fixture. It has four units.\n\n## Terms `alpha.terms`\n\nNone.\n',
  'beta.md': '# Beta spec `beta`\n\nBeta builds on [alpha](alpha.md) with **one** unit.\n',
  'gamma.md': '# Gamma spec `gamma`\n\nGamma is a spec that the map file does not name.\n',
  'product-direction.md': '# Product direction\n\nA spec with no name.\n',
}

const PLANS = {
  'alpha.md': `# Plan for alpha \`alpha.plan\`

## Units \`alpha.plan.units\`

| Unit | Change | Check | Mutant that must fail the check | Needs |
|---|---|---|---|---|
| \`alpha.one\` | Build the first part. Then more. | A check. | A mutant. | None |
| \`alpha.two\` | Build the second part with \`a | b\`. | A check. | A mutant. | \`alpha.one\` |
| \`alpha.three\` | Build the third part. | A check. | A mutant. | None |
| \`alpha.four\` | Build the fourth part. | A check. | A mutant. | None |

## Later \`alpha.plan.later\`

| Unit | Change |
|---|---|
| \`alpha.later\` | Not a unit of the table Units. |
`,
  'beta.md': `# Plan for beta \`beta.plan\`

## Units \`beta.plan.units\`

| Unit | Change | Check | Needs |
|---|---|---|---|
| \`beta.one\` | Build beta on alpha. | A check. | \`alpha.three\` |
`,
  // The real docs have unit rows in two plans, such as a row that says where the unit moved (widget.crash_records).
  'gamma.md': `# Plan for gamma \`gamma.plan\`

## Units \`gamma.plan.units\`

| Unit | Change | Check | Needs |
|---|---|---|---|
| \`alpha.one\` | Moved to the plan of alpha. | | |
`,
}

const TASKS = {
  'README.md': '# Task protocol `tasks.protocol`\n',
  'alpha-one.md': '# Task `alpha.one`\n\nThe task of alpha.one.\n',
}

/** The fixed GraphQL answers of the stub `gh`, at the time `now`. */
function answers(now) {
  const day = 86_400_000
  const iso = (ms) => new Date(ms).toISOString()
  const pr = (number, title, branch, extra = {}) => ({
    number, title, url: `https://github.com/fixture/repo/pull/${String(number)}`, headRefName: branch, isDraft: false, body: '',
    updatedAt: iso(now - 3_600_000), mergedAt: null, reviewDecision: null, mergeable: 'MERGEABLE',
    commits: { nodes: [{ commit: { statusCheckRollup: { state: 'SUCCESS' } } }] }, ...extra,
  })
  const wrap = (nodes) => JSON.stringify({ data: { repository: { pullRequests: { nodes } } } })
  return {
    open: wrap([
      pr(2, 'alpha.two: the second part', 'rohan/odd-name', {
        body: 'What\n\nThe second part.\n\nChats: claude://claude.ai/epitaxy/local_fixture1 https://cursor.com/agents/bc-fixture-2\n',
        reviewDecision: 'REVIEW_REQUIRED',
      }),
      pr(3, 'Fix a thing with no unit name', 'rohan/no-name-pr'),
    ]),
    merged: wrap([
      pr(1, 'alpha.one: the first part', 'rohan/alpha.one', { mergedAt: iso(now - 2 * day), updatedAt: iso(now - 2 * day) }),
      // Merged before the 30 days of the query: the collector drops it.
      pr(5, 'alpha.four: an old part', 'rohan/alpha.four', { mergedAt: iso(now - 40 * day), updatedAt: iso(now - 40 * day) }),
    ]),
  }
}

/** The lines of the events file, at the time `now`, for the clone `repo`. */
export function fixtureEvents(repo, now) {
  const hour = 3_600_000
  const line = (session, event, at, branch, extra = {}) => ({ session, event, at, cwd: join(repo, '.worktrees', branch.replaceAll('/', '-')), branch, ...extra })
  return [
    line('s1', 'SessionStart', now - 3 * hour, 'rohan/odd-name'),
    line('s1', 'Stop', now - hour, 'rohan/odd-name', { status: 'The second part waits for a choice.', needsYou: 'Use plan A or plan B?' }),
    // A second chat on alpha.two that needs you: the roll-up counts the unit once.
    line('s6', 'SessionStart', now - 2 * hour, 'rohan/alpha.two'),
    line('s6', 'Stop', now - 90 * 60_000, 'rohan/alpha.two', { status: 'The second part has a second question.', needsYou: 'Keep the old name?' }),
    line('s2', 'SessionStart', now - 3 * hour, 'rohan/alpha.three'),
    line('s2', 'Stop', now - 2 * hour, 'rohan/alpha.three', { status: 'Alpha three is half done.' }),
    line('s2', 'Notification', now - 2 * hour + 60_000, 'rohan/alpha.three', { notificationType: 'idle_prompt' }),
    line('s3', 'SessionStart', now - 3 * hour, 'rohan/zzz-random'),
    // Two days old, so it does not make beta active. The plain name of beta-first is beta.
    line('s5', 'SessionStart', now - 48 * hour, 'rohan/beta-first'),
    line('s4', 'SessionStart', now - 3 * hour, 'rohan/yyy-random'),
    line('s4', 'Notification', now - 3 * hour + 60_000, 'rohan/yyy-random', { notificationType: 'permission_prompt' }),
    { session: 's9', event: 'SessionStart', at: now - hour, cwd: '/tmp/another-project', branch: 'rohan/alpha.three' },
  ]
}

function git(cwd, ...args) {
  execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.com', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.com' } })
}

/**
 * Make the fixture in the folder `dir`.
 * @returns the clone `repo`, the folder `bin` of the stub `gh`, the file `ghMode` (write `fail` to make the stub fail),
 *   the file `ghLog` of the stub calls, and `events`, the lines of the events file.
 */
export function makeTrackerFixture(dir, now = Date.now()) {
  const origin = join(dir, 'origin.git')
  const repo = join(dir, 'repo')
  const bin = join(dir, 'bin')
  mkdirSync(dir, { recursive: true })
  git(dir, 'init', '--quiet', '--bare', '--initial-branch=main', origin)
  git(dir, 'clone', '--quiet', origin, repo)
  git(repo, 'checkout', '--quiet', '-B', 'main')
  for (const [folder, files] of [['docs/specs', SPECS], ['docs/plans', PLANS], ['docs/tasks', TASKS]]) {
    mkdirSync(join(repo, folder), { recursive: true })
    for (const [name, text] of Object.entries(files)) writeFileSync(join(repo, folder, name), text)
  }
  writeFileSync(join(repo, 'docs/map.yml'), MAP)
  git(repo, 'add', '.')
  git(repo, 'commit', '--quiet', '-m', 'fixture docs')
  git(repo, 'push', '--quiet', 'origin', 'main')

  mkdirSync(bin, { recursive: true })
  const { open, merged } = answers(now)
  writeFileSync(join(dir, 'open.json'), open)
  writeFileSync(join(dir, 'merged.json'), merged)
  const ghMode = join(dir, 'gh-mode')
  const ghLog = join(dir, 'gh.log')
  writeFileSync(ghMode, 'ok\n')
  writeFileSync(join(bin, 'gh'), `#!/bin/sh
printf '%s\\n' "$*" >> ${JSON.stringify(ghLog)}
if [ "$(cat ${JSON.stringify(ghMode)})" = fail ]; then echo 'gh: the stub fails' >&2; exit 1; fi
case "$*" in
  *"states: OPEN"*) cat ${JSON.stringify(join(dir, 'open.json'))} ;;
  *"states: MERGED"*) cat ${JSON.stringify(join(dir, 'merged.json'))} ;;
  *) echo "gh: the stub does not know $*" >&2; exit 2 ;;
esac
`, { mode: 0o755 })
  return { repo, bin, ghMode, ghLog, events: fixtureEvents(repo, now) }
}

/** Write the lines `events` to the events file of the data home `home`. */
export function writeFixtureEvents(home, events) {
  const folder = join(home, 'deepwidgets', 'tracker')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'events.jsonl'), events.map((event) => `${JSON.stringify(event)}\n`).join(''))
}
