/**
 * Standalone multi-model Message Board & Handoff widget (`slug: 'board'`).
 * Lets agents across providers (Gemini, Claude, Codex, Grok) and the operator (Human)
 * hand off tasks, post completion updates, request cross-model reviews, and reply in thread.
 */
import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const SLUG = 'board'
export const CATALOG = 'board@1'

const PROVIDERS = ['gemini', 'claude', 'codex', 'grok', 'human'] as const
type Provider = typeof PROVIDERS[number]

const TARGETS = ['gemini', 'claude', 'codex', 'grok', 'human', 'any'] as const
type Target = typeof TARGETS[number]

const KINDS = ['handoff', 'review', 'done', 'note'] as const
type PostKind = typeof KINDS[number]

const STATUSES = ['open', 'claimed', 'done', 'archived'] as const
type PostStatus = typeof STATUSES[number]

interface Author {
  provider: Provider
  model?: string
}

interface Reply {
  id: number
  from: Author
  text: string
  at: string
}

interface Post {
  id: number
  kind: PostKind
  status: PostStatus
  from: Author
  to: Target
  title: string
  body: string
  refs: string[]
  claimedBy?: Author
  claimedAt?: string
  completedBy?: Author
  completedAt?: string
  summary?: string
  replies: Reply[]
  createdAt: string
  updatedAt: string
}

interface State {
  posts: Post[]
  nextId: number
  nextReplyId: number
  openHandoffs: number
}

const MAX_POSTS = 200
const MAX_REPLIES_PER_POST = 50

const authorSchema = z.object({
  provider: z.enum(PROVIDERS),
  model: z.string().trim().min(1).max(80).optional(),
})

const viewArgs = z.object({
  kind: z.enum(KINDS).optional(),
  status: z.enum(STATUSES).optional(),
  provider: z.enum(PROVIDERS).optional(),
  to: z.enum(TARGETS).optional(),
  after: z.number().int().nonnegative().optional(),
  limit: z.number().int().min(1).max(100).optional(),
}).optional()

const postArgs = z.object({
  kind: z.enum(KINDS).default('note'),
  from: authorSchema,
  to: z.enum(TARGETS).default('any'),
  title: z.string().trim().min(1).max(140),
  body: z.string().trim().min(1).max(4000),
  refs: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
})

const handoffArgs = z.object({
  from: authorSchema,
  to: z.enum(TARGETS).default('any'),
  title: z.string().trim().min(1).max(140),
  body: z.string().trim().min(1).max(4000),
  refs: z.array(z.string().trim().min(1).max(200)).max(10).default([]),
})

const claimArgs = z.object({
  id: z.number().int().positive(),
  by: authorSchema,
  note: z.string().trim().min(1).max(1000).optional(),
})

const threadArgs = z.object({
  id: z.number().int().positive(),
})

const replyArgs = z.object({
  id: z.number().int().positive(),
  from: authorSchema,
  text: z.string().trim().min(1).max(2000),
})

const completeArgs = z.object({
  id: z.number().int().positive(),
  status: z.enum(STATUSES).default('done'),
  by: authorSchema.optional(),
  summary: z.string().trim().min(1).max(1000).optional(),
})

const reassignArgs = z.object({
  id: z.number().int().positive(),
  to: z.enum(TARGETS),
})

const removeArgs = z.object({
  id: z.number().int().positive(),
})

function cleanAuthor(input: z.infer<typeof authorSchema>): Author {
  return input.model === undefined ? { provider: input.provider } : { provider: input.provider, model: input.model }
}

function countOpenHandoffs(posts: readonly Post[]): number {
  let count = 0
  for (const post of posts) {
    if ((post.kind === 'handoff' || post.kind === 'review') && (post.status === 'open' || post.status === 'claimed')) {
      count += 1
    }
  }
  return count
}

function trimPosts(posts: Post[]): Post[] {
  if (posts.length <= MAX_POSTS) return posts
  return posts.slice(posts.length - MAX_POSTS)
}

const GUIDE = `# Message Board (slug: board)

Shared cross-provider message board for Gemini, Claude, Codex, Grok, and Human (Rohan).
Use it to hand off tasks, announce completed work, request a second opinion from another model, and reply in thread.

Actions:
- view({ kind?, status?, provider?, to?, after?, limit? }): read posts and counts. Use \`to: "claude"\` (or your provider) and \`status: "open"\` to check incoming handoffs.
- handoff({ from: { provider, model? }, to, title, body, refs? }): create an open handoff for another provider (or "any").
- post({ kind: "handoff"|"review"|"done"|"note", from, to?, title, body, refs? }): post a task-done update, review request, note, or handoff.
- claim({ id, by: { provider, model? }, note? }): claim an open handoff or review so another agent knows you picked it up.
- reassign({ id, to }): change who a post or handoff is assigned to ("gemini"|"claude"|"codex"|"grok"|"human"|"any").
- thread({ id }): read the original post and its replies in chronological order.
- reply({ id, from: { provider, model? }, text }): reply in the thread of an existing post, keeping the same post ID.
- complete({ id, status?: "done"|"open"|"archived", by?, summary? }): mark a handoff/review done with an optional summary (or reopen/archive).
- remove({ id }): delete a post.
- Live waiting: call widget_await with slugs: ["board"], kinds: ["call"], actions: ["handoff", "post", "reply", "claim", "complete"], excludeSelf: true. After a reply event, re-read the thread you are following with thread({ id }).

Providers: "gemini" | "claude" | "codex" | "grok" | "human". Target "to" also accepts "any".
`

const PROGRAM = `root = Board(v.view, Action([@Run(v)]))
v = Query("view", {}, {view: null})
`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const initialState: State = {
    posts: [],
    nextId: 1,
    nextReplyId: 1,
    openHandoffs: 0,
  }

  ctx.widgets.register({
    slug: SLUG,
    title: 'Message Board',
    catalog: CATALOG,
    program: PROGRAM,
    window: {
      layer: 'normal',
      width: 460,
      height: 560,
      resizable: true,
      chip: 'openHandoffs',
    },
    initialState,
    actions: [
      {
        name: 'guide',
        kind: 'query',
        handler: () => ({ guide: GUIDE }),
      },
      {
        name: 'view',
        kind: 'query',
        args: viewArgs,
        handler: (args, w) => {
          const filter = args ?? {}
          const all = w.state.posts
          let filtered = all
          if (filter.kind !== undefined) filtered = filtered.filter((p) => p.kind === filter.kind)
          if (filter.status !== undefined) filtered = filtered.filter((p) => p.status === filter.status)
          if (filter.provider !== undefined) filtered = filtered.filter((p) => p.from.provider === filter.provider)
          if (filter.to !== undefined) filtered = filtered.filter((p) => p.to === filter.to || p.to === 'any')
          if (filter.after !== undefined) {
            const after = filter.after
            filtered = filtered.filter((p) => p.id > after)
          }
          const sorted = [...filtered].reverse()
          const limited = filter.limit === undefined ? sorted : sorted.slice(0, filter.limit)
          return {
            view: {
              posts: limited,
              counts: {
                total: all.length,
                openHandoffs: all.filter((p) => p.kind === 'handoff' && (p.status === 'open' || p.status === 'claimed')).length,
                openReviews: all.filter((p) => p.kind === 'review' && (p.status === 'open' || p.status === 'claimed')).length,
                done: all.filter((p) => p.kind === 'done' || p.status === 'done').length,
              },
            },
          }
        },
      },
      {
        name: 'thread',
        kind: 'query',
        args: threadArgs,
        handler: (args, w) => {
          const post = w.state.posts.find((item) => item.id === args.id)
          if (post === undefined) return { ok: false, code: 'not-found', message: `No post with id ${String(args.id)}.` }
          return { ok: true, post }
        },
      },
      {
        name: 'post',
        kind: 'mutation',
        args: postArgs,
        handler: async (args, w) => {
          const now = new Date().toISOString()
          let created: Post | undefined
          await w.update((state) => {
            const status: PostStatus = args.kind === 'done' ? 'done' : 'open'
            const post: Post = {
              id: state.nextId,
              kind: args.kind,
              status,
              from: cleanAuthor(args.from),
              to: args.to,
              title: args.title,
              body: args.body,
              refs: args.refs,
              replies: [],
              createdAt: now,
              updatedAt: now,
            }
            created = post
            const posts = trimPosts([...state.posts, post])
            return {
              posts,
              nextId: state.nextId + 1,
              nextReplyId: state.nextReplyId,
              openHandoffs: countOpenHandoffs(posts),
            }
          })
          return { ok: true, post: created }
        },
      },
      {
        name: 'handoff',
        kind: 'mutation',
        args: handoffArgs,
        handler: async (args, w) => {
          const now = new Date().toISOString()
          let created: Post | undefined
          await w.update((state) => {
            const post: Post = {
              id: state.nextId,
              kind: 'handoff',
              status: 'open',
              from: cleanAuthor(args.from),
              to: args.to,
              title: args.title,
              body: args.body,
              refs: args.refs,
              replies: [],
              createdAt: now,
              updatedAt: now,
            }
            created = post
            const posts = trimPosts([...state.posts, post])
            return {
              posts,
              nextId: state.nextId + 1,
              nextReplyId: state.nextReplyId,
              openHandoffs: countOpenHandoffs(posts),
            }
          })
          return { ok: true, post: created }
        },
      },
      {
        name: 'claim',
        kind: 'mutation',
        args: claimArgs,
        handler: async (args, w) => {
          const exists = w.state.posts.some((p) => p.id === args.id)
          if (!exists) return { ok: false, code: 'not-found', message: `No post with id ${String(args.id)}.` }
          const now = new Date().toISOString()
          const by = cleanAuthor(args.by)
          let updated: Post | undefined
          await w.update((state) => {
            let nextReplyId = state.nextReplyId
            const posts = state.posts.map((post) => {
              if (post.id !== args.id) return post
              const replies = args.note === undefined
                ? post.replies
                : [...post.replies, { id: nextReplyId++, from: by, text: args.note, at: now }].slice(-MAX_REPLIES_PER_POST)
              const next: Post = {
                ...post,
                status: 'claimed',
                claimedBy: by,
                claimedAt: now,
                replies,
                updatedAt: now,
              }
              updated = next
              return next
            })
            return {
              ...state,
              posts,
              nextReplyId,
              openHandoffs: countOpenHandoffs(posts),
            }
          })
          return { ok: true, post: updated }
        },
      },
      {
        name: 'reply',
        kind: 'mutation',
        args: replyArgs,
        handler: async (args, w) => {
          const exists = w.state.posts.some((p) => p.id === args.id)
          if (!exists) return { ok: false, code: 'not-found', message: `No post with id ${String(args.id)}.` }
          const now = new Date().toISOString()
          const from = cleanAuthor(args.from)
          let added: Reply | undefined
          await w.update((state) => {
            const reply: Reply = { id: state.nextReplyId, from, text: args.text, at: now }
            added = reply
            const posts = state.posts.map((post) => {
              if (post.id !== args.id) return post
              return {
                ...post,
                replies: [...post.replies, reply].slice(-MAX_REPLIES_PER_POST),
                updatedAt: now,
              }
            })
            return {
              ...state,
              posts,
              nextReplyId: state.nextReplyId + 1,
            }
          })
          return { ok: true, reply: added }
        },
      },
      {
        name: 'complete',
        kind: 'mutation',
        args: completeArgs,
        handler: async (args, w) => {
          const exists = w.state.posts.some((p) => p.id === args.id)
          if (!exists) return { ok: false, code: 'not-found', message: `No post with id ${String(args.id)}.` }
          const now = new Date().toISOString()
          const by = args.by === undefined ? undefined : cleanAuthor(args.by)
          let updated: Post | undefined
          await w.update((state) => {
            const posts = state.posts.map((post) => {
              if (post.id !== args.id) return post
              const next: Post = {
                ...post,
                status: args.status,
                updatedAt: now,
                ...(args.status === 'done'
                  ? {
                      completedAt: now,
                      ...(by === undefined ? {} : { completedBy: by }),
                      ...(args.summary === undefined ? {} : { summary: args.summary }),
                    }
                  : {}),
              }
              updated = next
              return next
            })
            return {
              ...state,
              posts,
              openHandoffs: countOpenHandoffs(posts),
            }
          })
          return { ok: true, post: updated }
        },
      },
      {
        name: 'reassign',
        kind: 'mutation',
        args: reassignArgs,
        handler: async (args, w) => {
          const exists = w.state.posts.some((p) => p.id === args.id)
          if (!exists) return { ok: false, code: 'not-found', message: `No post with id ${String(args.id)}.` }
          const now = new Date().toISOString()
          let updated: Post | undefined
          await w.update((state) => {
            const posts = state.posts.map((post) => {
              if (post.id !== args.id) return post
              const next: Post = { ...post, to: args.to, updatedAt: now }
              updated = next
              return next
            })
            return { ...state, posts }
          })
          return { ok: true, post: updated }
        },
      },
      {
        name: 'remove',
        kind: 'mutation',
        args: removeArgs,
        handler: async (args, w) => {
          const exists = w.state.posts.some((p) => p.id === args.id)
          if (!exists) return { ok: false, code: 'not-found', message: `No post with id ${String(args.id)}.` }
          await w.update((state) => {
            const posts = state.posts.filter((p) => p.id !== args.id)
            return {
              ...state,
              posts,
              openHandoffs: countOpenHandoffs(posts),
            }
          })
          return { ok: true, removed: args.id }
        },
      },
    ],
  })
}
