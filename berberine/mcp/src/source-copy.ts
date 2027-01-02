import { cp, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'

export const SOURCE_COPY = '.source'

export interface SourceFolder {
  from: 'folder' | 'copy' | 'none'
  folder: string
  recorded: string
}

type SourcePart = 'src' | 'page'

const isThere = (path: string): Promise<boolean> => stat(path).then(() => true, () => false)

export async function isWidgetSource(dir: string): Promise<boolean> {
  return (await stat(join(dir, 'src', 'index.ts')).catch(() => undefined))?.isFile() === true // ignore-error: a folder that is gone or does not read is no source folder
}

export async function isInside(root: string, dir: string): Promise<boolean> {
  const real = (path: string): Promise<string> => realpath(path).catch(() => path) // ignore-error: a folder that is not there keeps its path, and the source check refuses it
  const path = relative(await real(root), await real(dir))
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

export async function hasPage(dir: string): Promise<boolean> {
  return (await stat(join(dir, 'page')).catch(() => undefined))?.isDirectory() === true // ignore-error: a widget with no page has no page folder
}

export async function copyPart(dir: string, part: SourcePart, target: string): Promise<void> {
  const from = await realpath(join(dir, part))
  const follow = part === 'src'
  await cp(from, join(target, part), {
    recursive: true,
    dereference: follow,
    filter: async (path) => !relative(from, path).split(/[\\/]/).includes('node_modules') && (!follow || await isThere(path)),
  })
}

export async function copySource(dir: string, target: string): Promise<void> {
  await copyPart(dir, 'src', target)
  if (await hasPage(dir)) await copyPart(dir, 'page', target)
}

export async function sourceFolder(recorded: string, bundle: string): Promise<SourceFolder> {
  if (await isWidgetSource(recorded)) return { from: 'folder', folder: recorded, recorded }
  const copy = join(bundle, SOURCE_COPY)
  return await isWidgetSource(copy) ? { from: 'copy', folder: copy, recorded } : { from: 'none', folder: recorded, recorded }
}
