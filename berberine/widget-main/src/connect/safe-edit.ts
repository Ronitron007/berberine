import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { chmod, copyFile, lstat, mkdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { applyEdits, modify, parse, type FormattingOptions, type ParseError } from 'jsonc-parser'
import type { ConnectOutcome } from './model.ts'

export const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)
const errorCode = (error: unknown): string | undefined => (error as NodeJS.ErrnoException | undefined)?.code

export const backupPath = (file: string): string => `${file}.berberine-backup`

export async function readText(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return undefined
    throw error
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

export function parseConfig(text: string): Record<string, unknown> | undefined {
  const errors: ParseError[] = []
  const value: unknown = parse(text, errors, { allowTrailingComma: true, disallowComments: false })
  return errors.length > 0 || !isObject(value) ? undefined : value
}

export async function readConfig(file: string): Promise<Record<string, unknown> | undefined> {
  const text = await readText(file).catch(() => undefined)
  return text === undefined ? undefined : parseConfig(text)
}

function formatOf(text: string): FormattingOptions {
  const indent = /\n([ \t]+)\S/u.exec(text)?.[1] ?? '  '
  return { insertSpaces: !indent.includes('\t'), tabSize: indent.includes('\t') ? 1 : indent.length, eol: text.includes('\r\n') ? '\r\n' : '\n' }
}

async function targetOf(file: string): Promise<string | undefined> {
  try {
    return await realpath(file)
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error
    const link = await lstat(file).catch(() => undefined)
    return link?.isSymbolicLink() === true ? undefined : file
  }
}

function parentsOk(config: Record<string, unknown>, keys: readonly string[]): boolean {
  let node: unknown = config
  for (const key of keys.slice(0, -1)) {
    if (!isObject(node)) return false
    node = node[key]
    if (node === undefined) return true
  }
  return isObject(node)
}

export type TextEdit = (text: string | undefined) => { ok: true, next: string | undefined } | Extract<ConnectOutcome, { ok: false }>

export function editConfig(file: string, keys: readonly string[], value: unknown): Promise<ConnectOutcome> {
  return editText(file, (text) => {
    if (text === undefined && value === undefined) return { ok: true, next: undefined }
    const base = text ?? '{}\n'
    const config = parseConfig(base)
    if (config === undefined) return { ok: false, code: 'config-unreadable', message: `${file} is not a JSON object, so it was not changed` }
    if (!parentsOk(config, keys)) return { ok: false, code: 'config-unreadable', message: `${keys.slice(0, -1).join('.')} in ${file} is not an object, so it was not changed` }
    try {
      const edits = modify(base, [...keys], value, { formattingOptions: formatOf(base) })
      return { ok: true, next: edits.length === 0 ? undefined : applyEdits(base, edits) }
    } catch (error) {
      return { ok: false, code: 'config-unreadable', message: `${file} could not be edited: ${errorText(error)}` }
    }
  })
}

export async function editText(file: string, edit: TextEdit, attempt = 0): Promise<ConnectOutcome> {
  let target: string | undefined
  let text: string | undefined
  try {
    target = await targetOf(file)
    if (target === undefined) return { ok: false, code: 'write-failed', message: `${file} is a link to a missing file, so it was not changed` }
    text = await readText(target)
  } catch (error) {
    return { ok: false, code: 'write-failed', message: `${file} could not be read: ${errorText(error)}` }
  }
  const step = edit(text)
  if (!step.ok) return step
  const next = step.next
  if (next === undefined) return { ok: true }
  const temp = join(dirname(target), `.${basename(target)}.${randomBytes(6).toString('hex')}.tmp`)
  try {
    await mkdir(dirname(target), { recursive: true })
    let mode = 0o644
    if (text !== undefined) {
      mode = (await stat(target)).mode & 0o777
      await copyFile(target, backupPath(file), constants.COPYFILE_EXCL).catch((error: unknown) => {
        if (errorCode(error) !== 'EEXIST') throw error
      })
    }
    await writeFile(temp, next, { mode, flag: 'wx' })
    await chmod(temp, mode)
    if (await readText(target) !== text) {
      await rm(temp, { force: true })
      if (attempt === 0) return await editText(file, edit, 1)
      return { ok: false, code: 'write-failed', message: `${file} changed during the edit two times, so it was not changed; try again` }
    }
    await rename(temp, target)
    return { ok: true }
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined)
    return { ok: false, code: 'write-failed', message: `${file} was not written: ${errorText(error)}` }
  }
}
