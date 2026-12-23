import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const HASH_FILE_LIMIT = 2_000

export type BlameMethod = 'store' | 'stack' | 'slot' | 'native-stack'

export interface CrashRecord {
  row: string | null
  slugs: string[]
  error: { name: string, message: string, stack: string }
  at: number
  event: 'uncaughtException' | 'unhandledRejection' | 'stall' | 'provisional-stall'
  method: BlameMethod | null
  root: string | null
  hash: string | null
  pid: number
  applied: boolean
}

export const BEAT_SLOT = 0
export const RUNNING_SLOT = 1
export const CALLS_SLOT = 2
export const PROVISIONAL_SLOT = 3
export const CRASH_SLOT = 4
export const SLOT_COUNT = 5

export interface WatchdogData {
  buffer: SharedArrayBuffer
  thresholdMs: number
  idleThresholdMs: number
  suspendGapMs: number
  disposeLimitMs: number
  pollMs: number
  crashFile: string
  provisionalFile: string
  nativeEntry: string | null
  mainThread: string
  testReadDelayMs: number
}

export interface WatchdogRowMessage {
  type: 'row'
  index: number
  row: string
  root: string | null
  slugs: string[]
}

export function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown
  } catch {
    return undefined
  }
}

export function writeJsonSync(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  const temp = `${file}.${String(process.pid)}.tmp`
  writeFileSync(temp, JSON.stringify(value, null, 2))
  renameSync(temp, file)
}

function packageFiles(root: string): string[] {
  const files: string[] = []
  const walk = (dir: string): void => {
    let names
    try {
      names = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const item of names) {
      if (files.length >= HASH_FILE_LIMIT) return
      if (item.name === 'node_modules' || item.name.startsWith('.')) continue
      const path = join(dir, item.name)
      if (item.isDirectory()) walk(path)
      else if (item.isFile()) files.push(path)
    }
  }
  walk(root)
  return files.sort()
}

export function packageHash(root: string): string {
  const hash = createHash('sha256')
  for (const file of packageFiles(root)) {
    hash.update(relative(root, file)).update('\0')
    try {
      hash.update(readFileSync(file))
    } catch {
      hash.update('unreadable')
    }
    hash.update('\0')
  }
  return hash.digest('hex')
}
