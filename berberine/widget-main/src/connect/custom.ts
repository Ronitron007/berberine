/**
 * The custom agents of the Connect tab (`first_run.agents.custom` of `docs/specs/first-run.md`). A custom agent has no
 * writer: the operator copies its entry by hand, and the copy is the approval. The main widget keeps each custom agent
 * in the record `$DSH_HOME/berberine/custom-agents.json`, and it is the only writer of that record.
 * @module
 */
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'
import type { AdapterCheck } from './actions.ts'
import { CHECK_AGENT } from './check.ts'
import { CHAT_APP_IDS } from './model.ts'

/** The name of the record in `$DSH_HOME/berberine/`. */
export const CUSTOM_AGENTS_RECORD = 'custom-agents.json'

/** The most characters of the ID of a custom agent (`first_run.agents.custom`). */
export const CUSTOM_ID_MAX = 48

/** The most characters of the name of a custom agent. */
export const CUSTOM_NAME_MAX = 200

/**
 * The ID of a custom agent: the name in lower case, with each run of characters other than `a-z` and `0-9` as one `-`.
 * A `-` at the start or at the end goes away. The page of main has the same rule (`customAgentId` of the shell).
 */
export function customAgentId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '')
}

/** One custom agent in the record. `addedAt` is in ms since the epoch. */
export interface CustomAgent {
  id: string
  name: string
  addedAt: number
}

const recordSchema = z.object({
  agents: z.array(z.object({ id: z.string().min(1).max(CUSTOM_ID_MAX), name: z.string(), addedAt: z.number() })),
})

/**
 * Why an add or a Forget of a custom agent changed nothing:
 * - `bad-agent-name`: the ID of the name has no character, or more than {@link CUSTOM_ID_MAX}.
 * - `agent-id-taken`: the ID is the ID of a named agent, or the ID of the check of the adapter.
 * - `custom-agents-unreadable`: the record does not parse, so the main widget does not write it.
 * - `custom-agents-write-failed`: the file system refused the write of the record.
 */
export type CustomAgentRefusal = 'bad-agent-name' | 'agent-id-taken' | 'custom-agents-unreadable' | 'custom-agents-write-failed'

export type CustomAgentsRead = { ok: true, agents: CustomAgent[] } | { ok: false, code: 'custom-agents-unreadable', message: string }

interface Refused { ok: false, code: CustomAgentRefusal, message: string }

type Changed<T> = ({ ok: true } & T) | Refused

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** Read the record. A missing record has no agent. A record that does not parse gives `custom-agents-unreadable`. */
export async function readCustomAgents(file: string): Promise<CustomAgentsRead> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ok: true, agents: [] }
    return { ok: false, code: 'custom-agents-unreadable', message: `${file} can not be read: ${errorText(error)}` }
  }
  try {
    return { ok: true, agents: recordSchema.parse(JSON.parse(text)).agents }
  } catch (error) {
    return { ok: false, code: 'custom-agents-unreadable', message: `${file} does not parse, so berberine does not change it: ${errorText(error)}` }
  }
}

/** Write the record in one rename, so a reader sees the old record or the new one. */
async function writeCustomAgents(file: string, agents: readonly CustomAgent[]): Promise<{ ok: true } | Refused> {
  const temp = `${file}.${randomBytes(6).toString('hex')}.tmp`
  try {
    await mkdir(dirname(file), { recursive: true })
    await writeFile(temp, `${JSON.stringify({ agents }, null, 2)}\n`)
    await rename(temp, file)
    return { ok: true }
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined) // ignore-error: the answer already names the failed write
    return { ok: false, code: 'custom-agents-write-failed', message: `${file} was not written: ${errorText(error)}` }
  }
}

/** The problem of the ID of a custom agent, or undefined when the ID can be used (`first_run.agents.custom`). */
function idProblem(id: string): Refused | undefined {
  if (id.length === 0 || id.length > CUSTOM_ID_MAX) {
    return { ok: false, code: 'bad-agent-name', message: `the ID of the name must have 1 to ${String(CUSTOM_ID_MAX)} characters a-z, 0-9, or -; it is ${JSON.stringify(id)}` }
  }
  if (id === CHECK_AGENT || (CHAT_APP_IDS as readonly string[]).includes(id)) {
    return { ok: false, code: 'agent-id-taken', message: `the ID ${id} is the ID of an agent of berberine; give another name` }
  }
  return undefined
}

/**
 * Add the custom agent of `name`. An agent with the same ID stays as it is, and the answer gives it with `existed`:
 * the two names give one ID, so they are one agent for the MCP server.
 */
export async function addCustomAgent(file: string, name: string): Promise<Changed<{ agent: CustomAgent, existed: boolean }>> {
  const trimmed = name.trim()
  const id = customAgentId(trimmed)
  const problem = idProblem(id)
  if (problem !== undefined) return problem
  const read = await readCustomAgents(file)
  if (!read.ok) return read
  const existing = read.agents.find((agent) => agent.id === id)
  if (existing !== undefined) return { ok: true, agent: existing, existed: true }
  const agent: CustomAgent = { id, name: trimmed, addedAt: Date.now() }
  const written = await writeCustomAgents(file, [...read.agents, agent])
  return written.ok ? { ok: true, agent, existed: false } : written
}

/** Forget the custom agent `id`: remove its record. The config of the agent stays. An ID with no record changes nothing. */
export async function forgetCustomAgent(file: string, id: string): Promise<Changed<{ id: string, forgotten: boolean }>> {
  const read = await readCustomAgents(file)
  if (!read.ok) return read
  const kept = read.agents.filter((agent) => agent.id !== id)
  if (kept.length === read.agents.length) return { ok: true, id, forgotten: false }
  const written = await writeCustomAgents(file, kept)
  return written.ok ? { ok: true, id, forgotten: true } : written
}

/** One custom agent in the answer of `connectApps` (`first_run.agents.custom`). */
export interface CustomAgentRow extends CustomAgent {
  /** The time of the last request with the ID of this agent at the MCP server (`first_run.connect.seen`). */
  lastRequestAt?: number
}

/**
 * The part `custom` of the answer of `connectApps`: the custom agents and the fixed path, which the page puts in the two
 * forms to copy. `problem` tells why the record can not be read: the list is then empty.
 */
export interface CustomAgentsPart {
  adapterPath: string
  agents: CustomAgentRow[]
  problem?: string
  /** The last check of the adapter since the host started, as in each named row (`first_run.connect.check`). */
  check?: AdapterCheck
}

/** What the actions of the custom agents need from main. */
export interface CustomActionsDeps {
  /** The record of the custom agents. */
  customFile: () => string
  /** Refuse an add or a Forget of a custom agent with its code. */
  refuse: (code: CustomAgentRefusal, message: string) => never
}

/** The actions of the custom agents of main: the part `custom` of `connectApps`, `addCustomAgent`, and `forgetCustomAgent`. */
export function customActions(deps: CustomActionsDeps) {
  /** Each custom agent of the record, with the time of its last request in `last`. */
  async function part(adapterPath: string, last: Record<string, number>): Promise<CustomAgentsPart> {
    const read = await readCustomAgents(deps.customFile())
    if (!read.ok) return { adapterPath, agents: [], problem: read.message }
    const agents = read.agents.map((agent): CustomAgentRow => {
      const at = last[agent.id]
      return at === undefined ? agent : { ...agent, lastRequestAt: at }
    })
    return { adapterPath, agents }
  }

  /** Keep the custom agent of `name`. The page calls it after the copy of its entry, which is the approval. */
  async function add(name: string): Promise<{ agent: CustomAgent, existed: boolean }> {
    const added = await addCustomAgent(deps.customFile(), name)
    return added.ok ? { agent: added.agent, existed: added.existed } : deps.refuse(added.code, added.message)
  }

  /** Forget removes the record of the custom agent `id`, and not its config. */
  async function forget(id: string): Promise<{ id: string, forgotten: boolean }> {
    const forgot = await forgetCustomAgent(deps.customFile(), id)
    return forgot.ok ? { id: forgot.id, forgotten: forgot.forgotten } : deps.refuse(forgot.code, forgot.message)
  }

  return { part, add, forget }
}
