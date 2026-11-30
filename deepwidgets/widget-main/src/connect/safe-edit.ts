/**
 * The safe edit of a JSON config (`connect.writers.safe_edit`): change one key, keep each other key, each comment, and
 * the format. Back up the file once, then write a temporary file and rename it over the config in one step.
 * @module
 */
import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { chmod, copyFile, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { applyEdits, modify, parse, type FormattingOptions, type ParseError } from 'jsonc-parser'
import type { ConnectOutcome } from './types.ts'

const errorText = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** The backup beside a config. The first change makes it, and a later change keeps it. */
export const backupPath = (file: string): string => `${file}.deepwidgets-backup`

/** The text of `file`, or undefined when it does not exist. */
async function readText(file: string): Promise<string | undefined> {
  try {
    return await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

/** The parsed object of a JSON config with comments, or undefined when it is not one JSON object. */
export function parseConfig(text: string): Record<string, unknown> | undefined {
  const errors: ParseError[] = []
  const value: unknown = parse(text, errors, { allowTrailingComma: true, disallowComments: false })
  if (errors.length > 0 || value === null || typeof value !== 'object' || Array.isArray(value)) return undefined
  return value as Record<string, unknown>
}

/** Read a JSON config. Undefined when the file does not exist or does not parse. */
export async function readConfig(file: string): Promise<Record<string, unknown> | undefined> {
  const text = await readText(file).catch(() => undefined)
  return text === undefined ? undefined : parseConfig(text)
}

/** The indent and the line end that the file already uses, so that an edit keeps its format. */
function formatOf(text: string): FormattingOptions {
  const indent = /\n([ \t]+)\S/u.exec(text)?.[1] ?? '  '
  return { insertSpaces: !indent.includes('\t'), tabSize: indent.includes('\t') ? 1 : indent.length, eol: text.includes('\r\n') ? '\r\n' : '\n' }
}

/**
 * Set `keys` in the JSON config `file` to `value`, or remove it when `value` is undefined. A missing file is made, with
 * its folder. A file that does not parse stays the same. Nothing is written when the edit changes nothing.
 */
export async function editConfig(file: string, keys: readonly string[], value: unknown): Promise<ConnectOutcome> {
  let text: string | undefined
  try {
    text = await readText(file)
  } catch (error) {
    return { ok: false, code: 'write-failed', message: `${file} could not be read: ${errorText(error)}` }
  }
  if (text === undefined && value === undefined) return { ok: true }
  const base = text ?? '{}\n'
  if (parseConfig(base) === undefined) return { ok: false, code: 'config-unreadable', message: `${file} is not a JSON object, so it was not changed` }
  const edits = modify(base, [...keys], value, { formattingOptions: formatOf(base) })
  if (edits.length === 0) return { ok: true }
  const next = applyEdits(base, edits)
  const temp = join(dirname(file), `.${basename(file)}.${randomBytes(6).toString('hex')}.tmp`)
  try {
    await mkdir(dirname(file), { recursive: true })
    let mode = 0o644
    if (text !== undefined) {
      mode = (await stat(file)).mode & 0o777
      // The first change keeps the file as it was; a later change keeps that first backup.
      await copyFile(file, backupPath(file), constants.COPYFILE_EXCL).catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      })
    }
    await writeFile(temp, next, { mode, flag: 'wx' })
    await chmod(temp, mode)
    await rename(temp, file)
    return { ok: true }
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined)
    return { ok: false, code: 'write-failed', message: `${file} was not written: ${errorText(error)}` }
  }
}
