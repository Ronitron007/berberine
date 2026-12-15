#!/usr/bin/env node
/**
 * The Claude Code hook of the tracker (`tracker.chats.claude`). The operator adds it once to the user settings of
 * Claude Code for the events SessionStart, UserPromptSubmit, Notification, Stop, and SessionEnd (see README.md).
 *
 * For each event, it adds one JSON line to `<data home>/berberine/tracker/events.jsonl`: the session id, the event, the
 * time, the folder, and the branch of the folder. At Stop, the line also has the status line (the first line of the
 * last message) and the needs-you line (a line that starts with `NEEDS YOU:`) from the transcript. The line has no
 * other text of the chat. At Notification, the line also has the notification type, such as `permission_prompt` or
 * `idle_prompt`. At SessionStart, it also prints the rules of `tracker.rules`, so they go into the context.
 *
 * The hook is in the user settings, so it runs in each project. It does nothing and prints nothing unless the folder of
 * the chat is in the folder of the repository of the tracker widget, or in a folder below it. The widget writes that
 * folder to `<data home>/berberine/tracker/repo.json` when the page sets it.
 *
 * It must never stop or slow a chat: it ends within 1 s and exits with code 0, also when the write fails. It uses only
 * the built-in modules of Node, so it runs with no install.
 */
import { appendFile, mkdir, open, readFile, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'

/** The hook ends by this time in any case. */
const LIMIT_MS = 900
/** The hook reads at most this tail of the transcript. */
const TAIL_BYTES = 512 * 1024
/** The longest status line or needs-you line that the line keeps. */
const LINE_MAX = 300
const EVENTS = new Set(['SessionStart', 'UserPromptSubmit', 'Notification', 'Stop', 'SessionEnd'])

/** The rules of `tracker.rules`, for the context of the session. */
const RULES = `Tracker rules for this chat (berberine tracker):
- When you start a unit, work on the branch rohan/<unit name>, such as rohan/ui_sdk.existing.
- When you open a PR, start the title with "<unit name>:" and put the line "Chats: <link of this chat>" in the body. In the desktop app, get_session with self gives the link.
- When you end a turn, make the first line of your last message one plain sentence about where the work stands.
- When you need the operator, write one line "NEEDS YOU: <question>" in your last message.`

const timer = setTimeout(() => { process.exit(0) }, LIMIT_MS)
timer.unref()

/**
 * The data home, as `packages/util/home-paths` of berberine: `$BERBERINE_HOME`, then `$DSH_HOME`, then `~/.berberine`.
 * The old home `~/.deepwidgets` is a stop file after the migration of the app: the hook never writes under it.
 */
function dataHome() {
  const pick = (name) => { const value = process.env[name]; return value !== undefined && value.trim() !== '' ? value : undefined }
  const selected = pick('BERBERINE_HOME') ?? pick('DSH_HOME') ?? join(homedir(), '.berberine')
  return resolve(selected === '~' ? homedir() : selected.startsWith('~/') ? join(homedir(), selected.slice(2)) : selected)
}

/** The folder of the tracker data, or undefined when the home is the old home `~/.deepwidgets`. */
function trackerFolder() {
  const home = dataHome()
  if (home === join(homedir(), '.deepwidgets')) return undefined
  return join(home, 'berberine', 'tracker')
}

/** The real path of `path`, else the path as it is. */
async function real(path) {
  try { return await realpath(path) } catch { return resolve(path) }
}

/** Whether the folder `cwd` is in the folder of the repo file of the widget, or in a folder below it. */
async function inTrackerRepo(cwd) {
  let repo
  try {
    const folder = trackerFolder()
    if (folder === undefined) return false
    repo = JSON.parse(await readFile(join(folder, 'repo.json'), 'utf8'))?.repo
  } catch {
    return false
  }
  if (typeof repo !== 'string' || !isAbsolute(repo)) return false
  const path = relative(await real(repo), await real(cwd))
  return path === '' || (!path.startsWith('..') && !isAbsolute(path))
}

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

/** The branch of the folder `cwd`, from `.git/HEAD` (a worktree has a `.git` file that names its git folder). */
async function branchOf(cwd) {
  for (let folder = resolve(cwd); ; folder = dirname(folder)) {
    const dotGit = join(folder, '.git')
    let gitDir
    try {
      const info = await stat(dotGit)
      if (info.isDirectory()) gitDir = dotGit
      else {
        const pointer = /^gitdir:\s*(.+)$/m.exec(await readFile(dotGit, 'utf8'))?.[1]?.trim()
        if (pointer !== undefined) gitDir = isAbsolute(pointer) ? pointer : resolve(folder, pointer)
      }
    } catch {
      // No .git here.
    }
    if (gitDir !== undefined) {
      const head = (await readFile(join(gitDir, 'HEAD'), 'utf8')).trim()
      return /^ref:\s*refs\/heads\/(.+)$/.exec(head)?.[1]
    }
    if (dirname(folder) === folder) return undefined
  }
}

/** The text of the last assistant message of a transcript (JSON lines), from its tail. */
async function lastMessage(path) {
  const handle = await open(path, 'r')
  let text
  try {
    const { size } = await handle.stat()
    const start = Math.max(0, size - TAIL_BYTES)
    const buffer = Buffer.alloc(size - start)
    await handle.read(buffer, 0, buffer.length, start)
    text = buffer.toString('utf8')
  } finally {
    await handle.close()
  }
  const entries = []
  for (const line of text.split('\n')) {
    try { entries.push(JSON.parse(line)) } catch { /* a cut line at the start of the tail */ }
  }
  const texts = (entry) => {
    const content = entry?.message?.content
    if (typeof content === 'string') return [content]
    return Array.isArray(content) ? content.filter((block) => block?.type === 'text' && typeof block.text === 'string').map((block) => block.text) : []
  }
  const last = entries.findLast((entry) => entry?.type === 'assistant' && texts(entry).length > 0)
  if (last === undefined) return undefined
  // One message can come in several lines with the same message id.
  const id = last.message?.id
  const parts = id === undefined ? texts(last) : entries.filter((entry) => entry?.type === 'assistant' && entry.message?.id === id).flatMap(texts)
  return parts.join('\n')
}

/** The status line and the needs-you line of a message. */
function linesOf(message) {
  const lines = message.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== '')
  const status = lines[0]?.replace(/^#+\s*/, '').slice(0, LINE_MAX)
  const needs = lines.find((line) => /^(?:\*\*)?NEEDS YOU:/.test(line))
  return { status, needsYou: needs?.replace(/^\*\*NEEDS YOU:\*\*|^\*\*NEEDS YOU:|^NEEDS YOU:/, '').replace(/\*\*$/, '').trim().slice(0, LINE_MAX) }
}

async function main() {
  let input = {}
  try { input = JSON.parse(await readStdin()) } catch { /* no input: the line has only the event */ }
  const event = typeof input.hook_event_name === 'string' ? input.hook_event_name : process.argv[2]
  const cwd = typeof input.cwd === 'string' ? input.cwd : process.cwd()
  if (!await inTrackerRepo(cwd)) return
  if (event === 'SessionStart') process.stdout.write(`${RULES}\n`)
  if (!EVENTS.has(event) || typeof input.session_id !== 'string') return
  const line = { session: input.session_id, event, at: Date.now(), cwd }
  if (event === 'Notification' && typeof input.notification_type === 'string') line.notificationType = input.notification_type.slice(0, 40)
  try {
    const branch = await branchOf(cwd)
    if (branch !== undefined) line.branch = branch
  } catch { /* no branch */ }
  if (event === 'Stop') {
    try {
      const message = typeof input.last_assistant_message === 'string' ? input.last_assistant_message
        : typeof input.transcript_path === 'string' ? await lastMessage(input.transcript_path) : undefined
      if (message !== undefined) {
        const { status, needsYou } = linesOf(message)
        if (status !== undefined && status !== '') line.status = status
        if (needsYou !== undefined && needsYou !== '') line.needsYou = needsYou
      }
    } catch { /* no transcript: the line has no status */ }
  }
  const folder = trackerFolder()
  if (folder === undefined) return
  const file = join(folder, 'events.jsonl')
  await mkdir(dirname(file), { recursive: true })
  await appendFile(file, `${JSON.stringify(line)}\n`)
}

main().catch(() => undefined).finally(() => { process.exit(0) })
