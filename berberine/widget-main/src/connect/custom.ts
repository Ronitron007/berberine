import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'
import type { AdapterCheck } from './actions.ts'
import { CHECK_AGENT } from './check.ts'
import { ANY_SAVE_PLACE, CHAT_APP_IDS } from './model.ts'

export const CUSTOM_AGENTS_RECORD = 'custom-agents.json'

export const CUSTOM_ID_MAX = 48

export const CUSTOM_NAME_MAX = 200

export function customAgentId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '')
}

export interface CustomAgent {
  id: string
  name: string
  addedAt: number
}

const recordSchema = z.object({
  agents: z.array(z.object({ id: z.string().min(1).max(CUSTOM_ID_MAX), name: z.string(), addedAt: z.number() })),
})

export type CustomAgentRefusal = 'bad-agent-name' | 'agent-id-taken' | 'custom-agents-unreadable' | 'custom-agents-write-failed'

export type CustomAgentsRead = { ok: true, agents: CustomAgent[] } | { ok: false, code: 'custom-agents-unreadable', message: string }

interface Refused { ok: false, code: CustomAgentRefusal, message: string }

type Changed<T> = ({ ok: true } & T) | Refused

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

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

function idProblem(id: string): Refused | undefined {
  if (id.length === 0 || id.length > CUSTOM_ID_MAX) {
    return { ok: false, code: 'bad-agent-name', message: `the ID of the name must have 1 to ${String(CUSTOM_ID_MAX)} characters a-z, 0-9, or -; it is ${JSON.stringify(id)}` }
  }
  if (id === CHECK_AGENT || (CHAT_APP_IDS as readonly string[]).includes(id)) {
    return { ok: false, code: 'agent-id-taken', message: `the ID ${id} is the ID of an agent of berberine; give another name` }
  }
  return undefined
}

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

export async function forgetCustomAgent(file: string, id: string): Promise<Changed<{ id: string, forgotten: boolean }>> {
  const read = await readCustomAgents(file)
  if (!read.ok) return read
  const kept = read.agents.filter((agent) => agent.id !== id)
  if (kept.length === read.agents.length) return { ok: true, id, forgotten: false }
  const written = await writeCustomAgents(file, kept)
  return written.ok ? { ok: true, id, forgotten: true } : written
}

export interface CustomAgentRow extends CustomAgent {
  lastRequestAt?: number
}

export interface CustomAgentsPart {
  adapterPath: string
  savePlace: string
  agents: CustomAgentRow[]
  problem?: string
  check?: AdapterCheck
}

export interface CustomActionsDeps {
  customFile: () => string
  refuse: (code: CustomAgentRefusal, message: string) => never
}

export function customActions(deps: CustomActionsDeps) {
  async function part(adapterPath: string, last: Record<string, number>): Promise<CustomAgentsPart> {
    const read = await readCustomAgents(deps.customFile())
    if (!read.ok) return { adapterPath, savePlace: ANY_SAVE_PLACE, agents: [], problem: read.message }
    const agents = read.agents.map((agent): CustomAgentRow => {
      const at = last[agent.id]
      return at === undefined ? agent : { ...agent, lastRequestAt: at }
    })
    return { adapterPath, savePlace: ANY_SAVE_PLACE, agents }
  }

  async function add(name: string): Promise<{ agent: CustomAgent, existed: boolean }> {
    const added = await addCustomAgent(deps.customFile(), name)
    return added.ok ? { agent: added.agent, existed: added.existed } : deps.refuse(added.code, added.message)
  }

  async function forget(id: string): Promise<{ id: string, forgotten: boolean }> {
    const forgot = await forgetCustomAgent(deps.customFile(), id)
    return forgot.ok ? { id: forgot.id, forgotten: forgot.forgotten } : deps.refuse(forgot.code, forgot.message)
  }

  return { part, add, forget }
}
