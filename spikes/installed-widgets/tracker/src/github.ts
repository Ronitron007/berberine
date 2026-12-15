/**
 * The source `prs` of the collector (`tracker.collector`): one `gh api graphql` query for the open PRs, and one paged
 * query for each merged PR. A merged PR is the proof that its unit is done, at any age (`tracker.states`). `gh` fills `{owner}` and `{repo}` from the remote of the folder. The PR body stays
 * here: only its chat links go on (`tracker.chats.other`).
 * @module
 */
import { z } from 'zod'
import type { Issue, PullRequest } from './model'
import { run } from './run'

/** The most pages of 100 merged PRs that one read gets. Each page costs 1 point. */
export const MERGED_PAGES = 20

const FIELDS = 'number title url headRefName isDraft body updatedAt mergedAt reviewDecision mergeable author { login } assignees(first: 5) { nodes { login } } comments(last: 1) { nodes { author { login } updatedAt } } commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }'

/** The query of the open PRs. It costs 1 point. */
export const OPEN_QUERY = `query($owner: String!, $repo: String!) { repository(owner: $owner, name: $repo) { pullRequests(states: OPEN, first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { ${FIELDS} } } } }`
/**
 * The query of one page of merged PRs, newest first. The order is by creation, so a PR that changes during the read
 * does not move to another page. `$after` is the cursor of the page before, or null for the first page.
 */
export const MERGED_QUERY = `query($owner: String!, $repo: String!, $after: String) { repository(owner: $owner, name: $repo) { pullRequests(states: MERGED, first: 100, after: $after, orderBy: {field: CREATED_AT, direction: DESC}) { nodes { ${FIELDS} } pageInfo { hasNextPage endCursor } } } }`

const actorSchema = z.object({ login: z.string() }).nullable().optional()
const assigneesSchema = z.object({ nodes: z.array(z.object({ login: z.string() }).nullable()) }).nullable().optional()
const commentsSchema = z.object({ nodes: z.array(z.object({ author: actorSchema, updatedAt: z.string().optional() }).nullable()) }).nullable().optional()

const nodeSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  url: z.string(),
  headRefName: z.string(),
  isDraft: z.boolean().optional(),
  body: z.string().nullable().optional(),
  updatedAt: z.string(),
  mergedAt: z.string().nullable().optional(),
  reviewDecision: z.string().nullable().optional(),
  mergeable: z.string().nullable().optional(),
  author: actorSchema,
  assignees: assigneesSchema,
  comments: commentsSchema,
  commits: z.object({ nodes: z.array(z.object({ commit: z.object({ statusCheckRollup: z.object({ state: z.string() }).nullable().optional() }) }).nullable()) }).optional(),
})
const pageInfoSchema = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable().optional() })
const answerSchema = z.object({ data: z.object({ repository: z.object({ pullRequests: z.object({ nodes: z.array(nodeSchema.nullable()), pageInfo: pageInfoSchema.optional() }) }) }) })

/** A link in a `Chats:` line: an http or app URL, up to a space, a comma, or a closing bracket. */
const LINK = /\b(?:https?|claude|cursor|vscode|codex):\/\/[^\s,<>)\]"']+/g
/** The agent link of a Cursor background agent in the footer of its PR (`tracker.open.cursor_link`). */
const CURSOR_AGENT = /https:\/\/cursor\.com\/agents\/bc-[\w-]+/

/**
 * The chat links of a PR body: each link of each line that starts with `Chats:`, and, for a branch `cursor/...`, the
 * agent link of the footer that Cursor writes.
 */
export function chatLinks(body: string, branch: string): string[] {
  const links: string[] = []
  for (const line of body.split(/\r?\n/)) {
    const match = /^\s*(?:[-*]\s*)?(?:\*\*)?Chats:(?:\*\*)?\s*(.*)$/i.exec(line)
    if (match === null) continue
    for (const link of (match[1] ?? '').matchAll(LINK)) links.push(link[0].replace(/[.;:]+$/, ''))
  }
  if (branch.startsWith('cursor/')) {
    const agent = CURSOR_AGENT.exec(body)?.[0]
    if (agent !== undefined) links.push(agent)
  }
  return [...new Set(links)]
}

/** One parsed answer: its PRs, and the cursor of the next page when there is one. */
export interface PullPage {
  pulls: PullRequest[]
  next?: string
}

/** Parse the answer of one query. */
export function parsePulls(text: string, state: 'open' | 'merged'): PullRequest[] {
  return parsePage(text, state).pulls
}

/** Parse the answer of one query, with its page cursor. */
export function parsePage(text: string, state: 'open' | 'merged'): PullPage {
  let json: unknown
  try { json = JSON.parse(text) } catch (error) { throw new Error(`gh gave no JSON: ${error instanceof Error ? error.message : String(error)}`) }
  const checked = answerSchema.safeParse(json)
  if (!checked.success) throw new Error(`gh gave an answer of another form: ${z.prettifyError(checked.error).split('\n')[0] ?? ''}`)
  const { nodes, pageInfo } = checked.data.data.repository.pullRequests
  const next = pageInfo?.hasNextPage === true ? pageInfo.endCursor ?? undefined : undefined
  const pulls = nodes.flatMap((node): PullRequest[] => {
    if (node === null) return []
    const checks = node.commits?.nodes.at(-1)?.commit.statusCheckRollup?.state
    const author = node.author?.login
    const assignees = (node.assignees?.nodes ?? []).flatMap((a) => (a === null ? [] : [a.login]))
    const lastComment = node.comments?.nodes.at(-1)
    const lastCommentBy = lastComment?.author?.login
    const lastCommentAt = lastComment?.updatedAt
    return [{
      number: node.number,
      title: node.title,
      url: node.url,
      branch: node.headRefName,
      state,
      draft: node.isDraft === true,
      ...(node.reviewDecision == null ? {} : { review: node.reviewDecision }),
      ...(checks === undefined ? {} : { checks }),
      ...(node.mergeable == null ? {} : { mergeable: node.mergeable }),
      ...(node.mergedAt == null ? {} : { mergedAt: node.mergedAt }),
      updatedAt: node.updatedAt,
      chatLinks: chatLinks(node.body ?? '', node.headRefName),
      ...(author === undefined ? {} : { author }),
      ...(assignees.length === 0 ? {} : { assignees }),
      ...(lastCommentBy === undefined ? {} : { lastCommentBy }),
      ...(lastCommentAt === undefined ? {} : { lastCommentAt }),
    }]
  })
  return next === undefined ? { pulls } : { pulls, next }
}

async function query(repo: string, text: string, after?: string): Promise<string> {
  const args = ['api', 'graphql', '-f', `query=${text}`, '-F', 'owner={owner}', '-F', 'repo={repo}']
  if (after !== undefined) args.push('-f', `after=${after}`)
  return await run('gh', args, repo)
}

/** Each merged PR, page by page, up to {@link MERGED_PAGES} pages. */
async function readMerged(repo: string): Promise<PullRequest[]> {
  const pulls: PullRequest[] = []
  let after: string | undefined
  for (let page = 0; page < MERGED_PAGES; page += 1) {
    const got = parsePage(await query(repo, MERGED_QUERY, after), 'merged')
    pulls.push(...got.pulls.filter((pr) => pr.mergedAt !== undefined))
    if (got.next === undefined) break
    after = got.next
  }
  return pulls
}

/**
 * Read the open PRs and each merged PR of the repository in the folder `repo`.
 * @throws {Error} when `gh` fails or gives an answer that does not parse.
 */
export async function readPulls(repo: string): Promise<PullRequest[]> {
  const [open, merged] = await Promise.all([query(repo, OPEN_QUERY), readMerged(repo)])
  return [...parsePulls(open, 'open'), ...merged]
}

// ---- the source `issues`: the same queries and paging as the PRs ----

const ISSUE_FIELDS = 'number title url state body createdAt updatedAt closedAt author { login } assignees(first: 5) { nodes { login } } comments(last: 1) { nodes { author { login } updatedAt } } labels(first: 20) { nodes { name } }'

/** The query of the open issues. It costs 1 point. */
export const OPEN_ISSUES_QUERY = `query($owner: String!, $repo: String!) { repository(owner: $owner, name: $repo) { issues(states: OPEN, first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { ${ISSUE_FIELDS} } } } }`
/** The query of one page of closed issues, newest first, as {@link MERGED_QUERY}. */
export const CLOSED_ISSUES_QUERY = `query($owner: String!, $repo: String!, $after: String) { repository(owner: $owner, name: $repo) { issues(states: CLOSED, first: 100, after: $after, orderBy: {field: CREATED_AT, direction: DESC}) { nodes { ${ISSUE_FIELDS} } pageInfo { hasNextPage endCursor } } } }`

const issueSchema = z.object({
  number: z.number().int(),
  title: z.string(),
  url: z.string(),
  state: z.string(),
  body: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  closedAt: z.string().nullable().optional(),
  author: actorSchema,
  assignees: assigneesSchema,
  comments: commentsSchema,
  labels: z.object({ nodes: z.array(z.object({ name: z.string() }).nullable()) }).nullable().optional(),
})
const issuesAnswerSchema = z.object({ data: z.object({ repository: z.object({ issues: z.object({ nodes: z.array(issueSchema.nullable()), pageInfo: pageInfoSchema.optional() }) }) }) })

/** The first line of a body that has text and is not a Markdown heading, at most 200 characters. */
function firstLine(body: string): string | undefined {
  const line = body.split(/\r?\n/).map((text) => text.trim()).find((text) => text !== '' && !text.startsWith('#'))
  return line === undefined ? undefined : line.slice(0, 200)
}

/** Parse the answer of one issues query, with its page cursor. */
export function parseIssuePage(text: string): { issues: Issue[], next?: string } {
  let json: unknown
  try { json = JSON.parse(text) } catch (error) { throw new Error(`gh gave no JSON: ${error instanceof Error ? error.message : String(error)}`) }
  const checked = issuesAnswerSchema.safeParse(json)
  if (!checked.success) throw new Error(`gh gave an answer of another form: ${z.prettifyError(checked.error).split('\n')[0] ?? ''}`)
  const { nodes, pageInfo } = checked.data.data.repository.issues
  const next = pageInfo?.hasNextPage === true ? pageInfo.endCursor ?? undefined : undefined
  const issues = nodes.flatMap((node): Issue[] => {
    if (node === null) return []
    const line = firstLine(node.body ?? '')
    const author = node.author?.login
    const assignees = (node.assignees?.nodes ?? []).flatMap((a) => (a === null ? [] : [a.login]))
    const lastComment = node.comments?.nodes.at(-1)
    const lastCommentBy = lastComment?.author?.login
    const lastCommentAt = lastComment?.updatedAt
    return [{
      number: node.number,
      title: node.title,
      url: node.url,
      state: node.state === 'OPEN' ? 'open' : 'closed',
      labels: (node.labels?.nodes ?? []).flatMap((label) => (label === null ? [] : [label.name])),
      createdAt: node.createdAt,
      updatedAt: node.updatedAt,
      ...(node.closedAt == null ? {} : { closedAt: node.closedAt }),
      ...(line === undefined ? {} : { firstLine: line }),
      ...(author === undefined ? {} : { author }),
      ...(assignees.length === 0 ? {} : { assignees }),
      ...(lastCommentBy === undefined ? {} : { lastCommentBy }),
      ...(lastCommentAt === undefined ? {} : { lastCommentAt }),
    }]
  })
  return next === undefined ? { issues } : { issues, next }
}

/**
 * Read the open issues and the closed issues of the repository in the folder `repo`, the closed ones page by page, up
 * to {@link MERGED_PAGES} pages.
 * @throws {Error} when `gh` fails or gives an answer that does not parse.
 */
export async function readIssues(repo: string): Promise<Issue[]> {
  const closed = async (): Promise<Issue[]> => {
    const out: Issue[] = []
    let after: string | undefined
    for (let page = 0; page < MERGED_PAGES; page += 1) {
      const got = parseIssuePage(await query(repo, CLOSED_ISSUES_QUERY, after))
      out.push(...got.issues)
      if (got.next === undefined) break
      after = got.next
    }
    return out
  }
  const [open, done] = await Promise.all([query(repo, OPEN_ISSUES_QUERY), closed()])
  return [...parseIssuePage(open).issues, ...done]
}
