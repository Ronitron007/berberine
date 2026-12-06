/**
 * The source `prs` of the collector (`tracker.collector`): one `gh api graphql` query for the open PRs, and one for the
 * PRs merged in the last 30 days. `gh` fills `{owner}` and `{repo}` from the remote of the folder. The PR body stays
 * here: only its chat links go on (`tracker.chats.other`).
 * @module
 */
import { z } from 'zod'
import type { PullRequest } from './model.ts'
import { run } from './run.ts'

/** The merged PRs that the query reads: the last 30 days. */
export const MERGED_DAYS = 30

const FIELDS = 'number title url headRefName isDraft body updatedAt mergedAt reviewDecision mergeable commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }'

/** The query of the open PRs. It costs 1 point. */
export const OPEN_QUERY = `query($owner: String!, $repo: String!) { repository(owner: $owner, name: $repo) { pullRequests(states: OPEN, first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { ${FIELDS} } } } }`
/** The query of the merged PRs, newest first. The collector keeps the ones of the last {@link MERGED_DAYS} days. */
export const MERGED_QUERY = `query($owner: String!, $repo: String!) { repository(owner: $owner, name: $repo) { pullRequests(states: MERGED, first: 100, orderBy: {field: UPDATED_AT, direction: DESC}) { nodes { ${FIELDS} } } } }`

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
  commits: z.object({ nodes: z.array(z.object({ commit: z.object({ statusCheckRollup: z.object({ state: z.string() }).nullable().optional() }) }).nullable()) }).optional(),
})
const answerSchema = z.object({ data: z.object({ repository: z.object({ pullRequests: z.object({ nodes: z.array(nodeSchema.nullable()) }) }) }) })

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

/** Parse the answer of one query. */
export function parsePulls(text: string, state: 'open' | 'merged'): PullRequest[] {
  let json: unknown
  try { json = JSON.parse(text) } catch (error) { throw new Error(`gh gave no JSON: ${error instanceof Error ? error.message : String(error)}`) }
  const checked = answerSchema.safeParse(json)
  if (!checked.success) throw new Error(`gh gave an answer of another form: ${z.prettifyError(checked.error).split('\n')[0] ?? ''}`)
  return checked.data.data.repository.pullRequests.nodes.flatMap((node): PullRequest[] => {
    if (node === null) return []
    const checks = node.commits?.nodes.at(-1)?.commit.statusCheckRollup?.state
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
    }]
  })
}

async function query(repo: string, text: string): Promise<string> {
  return await run('gh', ['api', 'graphql', '-f', `query=${text}`, '-F', 'owner={owner}', '-F', 'repo={repo}'], repo)
}

/**
 * Read the open PRs and the PRs merged in the last {@link MERGED_DAYS} days of the repository in the folder `repo`.
 * @throws {Error} when `gh` fails or gives an answer that does not parse.
 */
export async function readPulls(repo: string, now: number): Promise<PullRequest[]> {
  const [open, merged] = await Promise.all([query(repo, OPEN_QUERY), query(repo, MERGED_QUERY)])
  const since = now - MERGED_DAYS * 86_400_000
  return [
    ...parsePulls(open, 'open'),
    ...parsePulls(merged, 'merged').filter((pr) => pr.mergedAt !== undefined && Date.parse(pr.mergedAt) >= since),
  ]
}
