/**
 * The fixture of the tracker checks (`tracker.first.check`): a repository with a bare `origin` and a clone, a stub `gh`
 * that prints fixed GraphQL answers, and lines of the events file. `check/tracker-check.mjs` uses it.
 *
 * The fixture gives each state of `tracker.states` on at least one node:
 * - `alpha.one` is done: PR #1 merged, no open PR.
 * - `alpha.two` needs you: open PR #2 on the branch `rohan/odd-name`, which does not match the unit, and the chat `s1` on
 *   that branch has a needs-you line (join step 1). The PR body has a `Chats:` line with a Claude Code link and a Cursor
 *   link.
 * - `alpha.three` is active: the chat `s2` on `rohan/alpha.three`, with no PR, had an event 2 hours ago (join step 2).
 * - `alpha.four` is to do.
 * - `beta.one` is blocked: its cell Needs names `alpha.three`, which is not done. The spec `beta` waits for `alpha`.
 * - `gamma.one` is done: PR #5 merged 40 days ago, on the second page of the merged PRs.
 * The folder `sessions` has the records of the Claude desktop app: `local_sA` with the merged PR #1 goes under PR #1, and
 * `local_sB` with no PR and a branch that matches nothing goes into Loose ends. `local_sG` is blocked with only a merged
 * PR, so it goes into Loose ends too. An archived record, a side chat, a record
 * in another folder, and a record of 8 days ago do not count.
 * The plan of `gamma` has a row of `alpha.one` too, so `alpha.one` has two nodes, `unit:alpha:alpha.one` and
 * `unit:gamma:alpha.one`, and each one is done.
 * `delta` is in progress: `delta.one` merged in PR #6, and `delta.two` is not started. The session `local_sH` asked a
 * question about PR #6 before it merged, so the chat is stale. `epsilon` has no plan, and the merged PR #7 `epsilon.all`
 * names it, so the spec is stale: the map gives done work no state.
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
    - spec: delta
    - spec: epsilon
      # This comment stays after a write of the state.
`

const SPECS = {
  'alpha.md': '# Alpha spec `alpha`\n\nAlpha builds the first part of the fixture. It has four units.\n\n## Terms `alpha.terms`\n\nNone.\n',
  'beta.md': '# Beta spec `beta`\n\nBeta builds on [alpha](alpha.md) with **one** unit.\n',
  'gamma.md': '# Gamma spec `gamma`\n\nGamma is a spec that the map file does not name.\n',
  'delta.md': '# Delta spec `delta`\n\nDelta is half done.\n',
  'epsilon.md': '# Epsilon spec `epsilon`\n\nEpsilon has no plan, and its work merged.\n',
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
| \`gamma.one\` | Build gamma. | A check. | |
`,
  'delta.md': `# Plan for delta \`delta.plan\`

## Units \`delta.plan.units\`

| Unit | Change | Check | Needs |
|---|---|---|---|
| \`delta.one\` | Build the first half. | A check. | |
| \`delta.two\` | Build the second half. | A check. | |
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
  const issue = (number, title, state, updated, extra = {}) => ({
    number, title, url: `https://github.com/fixture/repo/issues/${String(number)}`, state, body: '', createdAt: iso(updated - day),
    updatedAt: iso(updated), closedAt: null, labels: { nodes: [] }, ...extra,
  })
  const issueWrap = (nodes, pageInfo) => JSON.stringify({ data: { repository: { issues: { nodes, ...(pageInfo === undefined ? {} : { pageInfo }) } } } })
  const wrap = (nodes, pageInfo) => JSON.stringify({ data: { repository: { pullRequests: { nodes, ...(pageInfo === undefined ? {} : { pageInfo }) } } } })
  return {
    open: wrap([
      pr(2, 'alpha.two: the second part', 'rohan/odd-name', {
        body: 'What\n\nThe second part.\n\nChats: claude://claude.ai/epitaxy/local_fixture1 https://cursor.com/agents/bc-fixture-2\n',
        reviewDecision: 'REVIEW_REQUIRED',
      }),
      pr(3, 'Fix a thing with no unit name', 'rohan/no-name-pr', { author: { login: 'dave' } }),
    ]),
    merged: wrap([
      pr(7, 'epsilon.all: the work of epsilon', 'rohan/epsilon', { mergedAt: iso(now - day), updatedAt: iso(now - day) }),
      pr(6, 'delta.one: the first half', 'rohan/delta.one', { mergedAt: iso(now - 3_600_000), updatedAt: iso(now - 3_600_000) }),
      pr(1, 'alpha.one: the first part', 'rohan/alpha.one', { mergedAt: iso(now - 2 * day), updatedAt: iso(now - 2 * day) }),
    ], { hasNextPage: true, endCursor: 'page2' }),
    // The second page: an old merged PR is still the proof that its unit is done.
    // Issues: an open one of delta.two, updated 10 min ago, an open one with no name, a closed one of gamma.one, and a
    // closed one with no name, which shows nowhere.
    issuesOpen: issueWrap([
      issue(41, 'delta.two: a bug in the second half', 'OPEN', now - 600_000, {
        labels: { nodes: [{ name: 'bug' }] },
        body: '\n## What\n  The second half fails on a cold start.\nMore text.',
        author: { login: 'alice' },
        assignees: { nodes: [{ login: 'bob' }] },
        comments: { nodes: [{ author: { login: 'carol' }, updatedAt: iso(now - 300_000) }] },
      }),
      issue(42, 'A question with no unit name', 'OPEN', now - 2 * day, { author: { login: 'alice' } }),
    ]),
    issuesClosed: issueWrap([
      issue(43, 'gamma.one: an old bug', 'CLOSED', now - 5 * day, { closedAt: iso(now - 5 * day) }),
      issue(44, 'A closed thing with no name', 'CLOSED', now - 6 * day, { closedAt: iso(now - 6 * day) }),
    ], { hasNextPage: false, endCursor: 'issues-end' }),
    merged2: wrap([
      pr(5, 'gamma.one: an old part', 'rohan/gamma.one', { mergedAt: iso(now - 40 * day), updatedAt: iso(now - 40 * day) }),
    ], { hasNextPage: false, endCursor: 'page2end' }),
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

export function git(cwd, ...args) {
  gitAt(cwd, undefined, ...args)
}

/** Run git, with the commit time `at` (ms) when it is given. */
export function gitAt(cwd, at, ...args) {
  const time = at === undefined ? {} : { GIT_AUTHOR_DATE: new Date(at).toISOString(), GIT_COMMITTER_DATE: new Date(at).toISOString() }
  execFileSync('git', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...time, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.com', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.com' } })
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
  // The docs are 10 days old, so a PR or a chat of a unit is newer than its spec, plan, and task files.
  gitAt(repo, now - 10 * 86_400_000, 'commit', '--quiet', '-m', 'fixture docs')
  git(repo, 'push', '--quiet', 'origin', 'main')

  mkdirSync(bin, { recursive: true })
  const { open, merged, merged2, issuesOpen, issuesClosed } = answers(now)
  writeFileSync(join(dir, 'issues-open.json'), issuesOpen)
  writeFileSync(join(dir, 'issues-closed.json'), issuesClosed)
  writeFileSync(join(dir, 'open.json'), open)
  writeFileSync(join(dir, 'merged.json'), merged)
  writeFileSync(join(dir, 'merged2.json'), merged2)
  const ghMode = join(dir, 'gh-mode')
  const ghLog = join(dir, 'gh.log')
  writeFileSync(ghMode, 'ok\n')
  writeFileSync(join(bin, 'gh'), `#!/bin/sh
printf '%s\\n' "$*" >> ${JSON.stringify(ghLog)}
if [ "$(cat ${JSON.stringify(ghMode)})" = fail ]; then echo 'gh: the stub fails' >&2; exit 1; fi
if [ "$(cat ${JSON.stringify(ghMode)})" = dns ]; then echo 'error connecting to api.github.com' >&2; echo 'check your internet connection or https://githubstatus.com' >&2; exit 1; fi
case "$*" in
  *"issues(states: OPEN"*) cat ${JSON.stringify(join(dir, 'issues-open.json'))} ;;
  *"issues(states: CLOSED"*) cat ${JSON.stringify(join(dir, 'issues-closed.json'))} ;;
  *"states: OPEN"*) cat ${JSON.stringify(join(dir, 'open.json'))} ;;
  *"states: MERGED"*"after=page2"*) cat ${JSON.stringify(join(dir, 'merged2.json'))} ;;
  *"states: MERGED"*) cat ${JSON.stringify(join(dir, 'merged.json'))} ;;
  *) echo "gh: the stub does not know $*" >&2; exit 2 ;;
esac
`, { mode: 0o755 })
  const sessions = join(dir, 'sessions')
  const projects = join(dir, 'projects')
  writeFixtureSessions(sessions, repo, now, projects)
  const board = join(dir, 'board.json')
  const iso = (ms) => new Date(ms).toISOString()
  writeFileSync(board, JSON.stringify({
    tables: {
      state: {
        board: {
          rev: 1,
          data: {
            posts: [
              {
                id: 101, kind: 'handoff', status: 'open',
                from: { provider: 'gemini' }, to: 'claude',
                title: 'Investigate loose issue (#42)',
                refs: ['https://github.com/fixture/repo/issues/42'],
                replies: [],
                createdAt: iso(now - 900_000), updatedAt: iso(now - 900_000),
              },
              {
                id: 102, kind: 'handoff', status: 'claimed',
                from: { provider: 'gemini' }, to: 'codex',
                claimedBy: { provider: 'codex' }, claimedAt: iso(now - 600_000),
                title: 'Implement alpha.four unit',
                refs: ['docs/plans/alpha.md'],
                replies: [{ id: 1, from: { provider: 'codex' }, text: 'Working on alpha.four.', at: iso(now - 400_000) }],
                createdAt: iso(now - 1_200_000), updatedAt: iso(now - 400_000),
              },
              {
                id: 103, kind: 'note', status: 'open',
                from: { provider: 'gemini' }, to: 'any',
                title: 'Unrelated health coordination',
                refs: ['~/health/findings/state.md'],
                replies: [],
                createdAt: iso(now - 500_000), updatedAt: iso(now - 500_000),
              },
            ],
          },
        },
      },
    },
  }))
  return { dir, repo, bin, ghMode, ghLog, sessions, projects, board, events: fixtureEvents(repo, now), map: MAP }
}

/** Write the lines `events` to the events file of the data home `home`. */
export function writeFixtureEvents(home, events) {
  const folder = join(home, 'berberine', 'tracker')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'events.jsonl'), events.map((event) => `${JSON.stringify(event)}\n`).join(''))
}

/**
 * Write the session records of the Claude desktop app for the clone `repo` into the folder `folder`, and the Claude Code
 * transcripts that they name into the folder `projects`.
 */
export function writeFixtureSessions(folder, repo, now, projects) {
  const hour = 3_600_000
  const place = join(folder, 'account', 'org')
  mkdirSync(place, { recursive: true })
  const record = (id, extra) => ({
    recordKind: 'ccd', sessionId: `local_${id}`, cliSessionId: `cli-${id}`, cwd: join(repo, '.claude', 'worktrees', id),
    title: `Session ${id}`, lastActivityAt: now - hour, lastTurnEdgeAt: now - hour, latestUserFrameAt: now - 2 * hour,
    isArchived: false, enabledMcpTools: '{"secret":true}', ...extra,
  })
  const records = [
    record('sA', { lastActivityAt: now - 3 * 24 * hour, lastTurnEdgeAt: now - 3 * 24 * hour, latestUserFrameAt: now - 3 * 24 * hour - hour, title: 'Build alpha one', prs: [{ prNumber: 1, branch: 'rohan/alpha.one', state: 'MERGED' }], workedBranches: '["rohan/alpha.one"]', postTurnSummary: { status_category: 'completed', status_detail: 'Alpha one merged.', asks_user: false } }),
    // review_ready with no question: the session does not wait for the operator.
    // It only mentions beta.one: a mention does not move it out of Loose ends or change beta.one.
    record('sB', { title: 'A research chat', workedBranches: ['rohan/zzz-none'], postTurnSummary: { status_category: 'review_ready', status_detail: 'The research on beta.one is ready to read.', asks_user: false } }),
    // A merge and a choice in one ask: PR #6 merged after it, but the choice is still open.
    record('sL', { title: 'A mixed ask', lastActivityAt: now - 3 * hour, lastTurnEdgeAt: now - 3 * hour, latestUserFrameAt: now - 4 * hour, prs: [{ prNumber: 2, branch: 'rohan/odd-name', state: 'OPEN' }], postTurnSummary: { status_category: 'review_ready', status_detail: 'Two things are open.', needs_action: 'Merge PR #6? Also pick plan A or plan B.', asks_user: true } }),
    // Blocked with no question: its action line says what to decide.
    record('sN', { title: 'A blocked run', lastActivityAt: now - 3 * hour, lastTurnEdgeAt: now - 3 * hour, latestUserFrameAt: now - 4 * hour, prs: [{ prNumber: 2, branch: 'rohan/odd-name', state: 'OPEN' }], postTurnSummary: { status_category: 'blocked', status_detail: 'smoke scripts wait on operator', needs_action: 'operator allows runs (smoke-queue allowed=false)', asks_user: null } }),
    // A question that the same line answers is not an ask.
    record('sO', { title: 'An answered question', lastActivityAt: now - 3 * hour, lastTurnEdgeAt: now - 3 * hour, latestUserFrameAt: now - 4 * hour, prs: [{ prNumber: 2, branch: 'rohan/odd-name', state: 'OPEN' }], postTurnSummary: { status_category: 'review_ready', status_detail: 'Root cause? A stale cache. Fixed.', needs_action: '', asks_user: false } }),
    // It asks to wait for a choice before a merge: PR #7 merged after it, but the choice is still open.
    record('sP', { title: 'A wait for a choice', lastActivityAt: now - 36 * hour, lastTurnEdgeAt: now - 36 * hour, latestUserFrameAt: now - 37 * hour, prs: [{ prNumber: 2, branch: 'rohan/odd-name', state: 'OPEN' }], postTurnSummary: { status_category: 'review_ready', status_detail: 'One choice is open.', needs_action: 'Do not merge #7 until you choose.', asks_user: true } }),
    // A question that ends with its choices in brackets is an ask.
    record('sQ', { title: 'A yes or no', lastActivityAt: now - 3 * hour, lastTurnEdgeAt: now - 3 * hour, latestUserFrameAt: now - 4 * hour, prs: [{ prNumber: 2, branch: 'rohan/odd-name', state: 'OPEN' }], postTurnSummary: { status_category: 'review_ready', status_detail: 'Proceed? (y/n)', needs_action: '', asks_user: false } }),
    // review_ready with no ask in the summary, but its last message ends with a call of the operator.
    record('sM', { title: 'A call in the last message', lastActivityAt: now - 3 * hour, lastTurnEdgeAt: now - 3 * hour, latestUserFrameAt: now - 4 * hour, prs: [{ prNumber: 2, branch: 'rohan/odd-name', state: 'OPEN' }], postTurnSummary: { status_category: 'review_ready', status_detail: 'Two tries ran.', needs_action: '', asks_user: false } }),
    // Blocked, with only the merged PR #1: the question is not about PR #1, so the chat goes into Loose ends.
    // It asked three days ago, and PR #1 merged two days ago: the question is not about the merge, so it still needs you.
    record('sG', { title: 'A blocked chat', lastActivityAt: now - 72 * hour, lastTurnEdgeAt: now - 72 * hour, latestUserFrameAt: now - 73 * hour, prs: [{ prNumber: 1, branch: 'rohan/alpha.one', state: 'MERGED' }], workedBranches: ['rohan/alpha.one'], postTurnSummary: { status_category: 'blocked', status_detail: 'Waits for a choice.', needs_action: 'Plan A or B?', asks_user: true } }),
    // Asked about PR #6 three hours ago, and PR #6 merged one hour ago: the question is stale.
    record('sH', { title: 'A review of delta one', lastActivityAt: now - 3 * hour, lastTurnEdgeAt: now - 3 * hour, latestUserFrameAt: now - 4 * hour, prs: [{ prNumber: 6, branch: 'rohan/delta.one', state: 'OPEN' }], workedBranches: ['rohan/delta.one'], postTurnSummary: { status_category: 'review_ready', status_detail: 'Delta one is ready.', needs_action: 'Merge PR #6?', asks_user: true } }),
    record('sC', { title: 'An archived chat', isArchived: true }),
    record('sD', { title: 'btw: a side question', btwLoweredFrom: 'high' }),
    record('sE', { title: 'Another project', cwd: '/tmp/another-project' }),
    record('sF', { title: 'An old chat', lastActivityAt: now - 8 * 24 * hour }),
  ]
  for (const item of records) writeFileSync(join(place, `${item.sessionId}.json`), JSON.stringify(item))
  // The transcript of sM: its last assistant message ends with "your call on ...".
  const sM = records.find((item) => item.sessionId === 'local_sM')
  const project = join(projects, sM.cwd.replace(/[^A-Za-z0-9]/g, '-'))
  mkdirSync(project, { recursive: true })
  writeFileSync(join(project, `${sM.cliSessionId}.jsonl`), [
    { type: 'user', message: { role: 'user', content: 'Run the check.' } },
    { type: 'assistant', message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: 'Both tries ran.\n- **Not posted:** the comment.' }] } },
    { type: 'assistant', message: { id: 'a1', role: 'assistant', content: [{ type: 'text', text: '- **Still open:** your call on `first_start_on_error_page`.' }] } },
  ].map((line) => JSON.stringify(line)).join('\n') + '\n')
}
