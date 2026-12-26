/**
 * Persistent grants.json for data-provider bindings. No secrets.
 * @module @berberine/data-providers/grants-store
 */

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { assertNoSecretsInGrants, scrubForStorage } from './redact.ts'
import type { DeclaredOperations, GrantRecord, GrantStatus, RequesterKind } from './types.ts'

const operationSchema = z.literal('gmail.messages.list')

const grantSchema = z.object({
  requesterKind: z.enum(['first-party-widget', 'agent-widget', 'agent']),
  requesterId: z.string().min(1),
  pluginId: z.string().min(1),
  sourcePackage: z.string().min(1),
  operations: z.array(operationSchema),
  status: z.enum(['not_granted', 'needs_connection', 'connecting', 'ready', 'reauth_required', 'unavailable']),
  accountId: z.string().min(1).optional(),
  updatedAt: z.number().int().nonnegative(),
  createdAt: z.number().int().nonnegative(),
  lastError: z.string().optional(),
})

const fileSchema = z.object({
  version: z.literal(1),
  grants: z.array(grantSchema),
})

export function grantKey(kind: RequesterKind, id: string): string {
  return `${kind}:${id}`
}

function toGrantRecord(grant: z.infer<typeof grantSchema>): GrantRecord {
  return {
    requesterKind: grant.requesterKind,
    requesterId: grant.requesterId,
    pluginId: grant.pluginId,
    sourcePackage: grant.sourcePackage,
    operations: grant.operations,
    status: grant.status,
    updatedAt: grant.updatedAt,
    createdAt: grant.createdAt,
    ...(grant.accountId === undefined ? {} : { accountId: grant.accountId }),
    ...(grant.lastError === undefined ? {} : { lastError: grant.lastError }),
  }
}

/** Replace grants.json via an exclusive staging file in the same folder. */
async function replaceGrantsFile(path: string, text: string): Promise<void> {
  const folder = dirname(path)
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const staging = join(folder, `.grants-staging-${process.pid}-${Date.now()}.tmp`)
  try {
    await writeFile(staging, text, { mode: 0o600, flag: 'wx' })
    await rename(staging, path)
  } catch (error) {
    try {
      await rm(staging, { force: true })
    } catch (cleanupError) {
      void cleanupError
    }
    throw error
  }
}

export class GrantsStore {
  private readonly file: string
  private cache: Map<string, GrantRecord> = new Map()
  private loaded = false
  private writes: Promise<unknown> = Promise.resolve()

  constructor(file: string) {
    this.file = file
  }

  async load(): Promise<void> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        this.cache = new Map()
        this.loaded = true
        return
      }
      throw error
    }
    assertNoSecretsInGrants(text)
    const checked = fileSchema.safeParse(JSON.parse(text))
    if (!checked.success) throw new Error(`grants.json is invalid: ${z.prettifyError(checked.error)}`)
    this.cache = new Map(checked.data.grants.map((grant) => [grantKey(grant.requesterKind, grant.requesterId), toGrantRecord(grant)]))
    this.loaded = true
  }

  private async ensureLoaded(): Promise<void> {
    if (!this.loaded) await this.load()
  }

  async get(kind: RequesterKind, id: string): Promise<GrantRecord | undefined> {
    await this.ensureLoaded()
    return this.cache.get(grantKey(kind, id))
  }

  async set(record: GrantRecord): Promise<GrantRecord> {
    const run = async (): Promise<GrantRecord> => {
      await this.ensureLoaded()
      const cleaned = scrubForStorage(record) as GrantRecord
      this.cache.set(grantKey(cleaned.requesterKind, cleaned.requesterId), cleaned)
      await this.flush()
      return cleaned
    }
    const next = this.writes.then(run, run)
    this.writes = next.then(() => undefined, () => undefined)
    return next
  }

  async delete(kind: RequesterKind, id: string): Promise<void> {
    const run = async (): Promise<void> => {
      await this.ensureLoaded()
      this.cache.delete(grantKey(kind, id))
      await this.flush()
    }
    const next = this.writes.then(run, run)
    this.writes = next.then(() => undefined, () => undefined)
    await next
  }

  async list(): Promise<readonly GrantRecord[]> {
    await this.ensureLoaded()
    return [...this.cache.values()]
  }

  /** Snapshot text of the on-disk file after the last flush (for leakage tests). */
  async readRaw(): Promise<string> {
    try {
      return await readFile(this.file, 'utf8')
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
      throw error
    }
  }

  private async flush(): Promise<void> {
    const body = {
      version: 1 as const,
      grants: [...this.cache.values()].map((grant) => ({
        ...grant,
        operations: [...grant.operations],
      })),
    }
    const text = `${JSON.stringify(body, null, 2)}\n`
    assertNoSecretsInGrants(text)
    await replaceGrantsFile(this.file, text)
  }
}

export function viewOf(record: GrantRecord | undefined, declared: DeclaredOperations): {
  status: GrantStatus
  operations: DeclaredOperations
  accountId?: string
  lastError?: string
} {
  if (record === undefined) return { status: 'not_granted', operations: declared }
  return {
    status: record.status,
    operations: record.operations,
    ...(record.accountId === undefined ? {} : { accountId: record.accountId }),
    ...(record.lastError === undefined ? {} : { lastError: record.lastError }),
  }
}
