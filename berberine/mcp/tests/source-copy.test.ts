import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { sourceFields } from '../src/answers.ts'
import { copySource, isInside, markLateCopy, SOURCE_COPY, sourceFolder } from '../src/source-copy.ts'
import { packageHash } from '../../widgets/src/records.ts'

let work: string
let widget: string
let target: string
const put = (path: string, text = path): void => {
  mkdirSync(dirname(join(work, path)), { recursive: true })
  writeFileSync(join(work, path), text)
}
beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'source-copy-'))
  widget = join(work, 'widget')
  target = join(work, 'copy')
  put('widget/src/index.ts')
})
afterEach(() => { rmSync(work, { recursive: true, force: true }) })

describe('source_copy.snapshot: what the copy holds', () => {
  it('holds src and page, and leaves out node_modules and each other file', async () => {
    for (const path of ['widget/src/deep/part.ts', 'widget/page/child.tsx', 'widget/src/node_modules/a/index.js', 'widget/page/node_modules/b/index.js', 'widget/secret.env']) put(path)
    await copySource(widget, target)
    expect(readFileSync(join(target, 'src/deep/part.ts'), 'utf8')).toBe('widget/src/deep/part.ts')
    expect(existsSync(join(target, 'page/child.tsx'))).toBe(true)
    for (const path of ['src/node_modules', 'page/node_modules', 'secret.env']) expect(existsSync(join(target, path))).toBe(false)
  })

  it('makes a file of a link in src, so the copy lives on when the target goes, and skips a broken link', async () => {
    put('shared/tool.ts', 'shared')
    symlinkSync(join(work, 'shared/tool.ts'), join(widget, 'src/tool.ts'))
    symlinkSync(join(work, 'nowhere'), join(widget, 'src/.#index.ts'))
    await copySource(widget, target)
    rmSync(join(work, 'shared'), { recursive: true })
    expect(readFileSync(join(target, 'src/tool.ts'), 'utf8')).toBe('shared')
    expect(existsSync(join(target, 'src/.#index.ts'))).toBe(false)
  })

  it('keeps a link in page a link, so the gate page-files still refuses it', async () => {
    put('widget/page/child.tsx')
    symlinkSync(join(widget, 'page/child.tsx'), join(widget, 'page/link.tsx'))
    await copySource(widget, target)
    expect(lstatSync(join(target, 'page/link.tsx')).isSymbolicLink()).toBe(true)
  })

  it('holds real files when page itself is a link', async () => {
    put('pages/child.tsx')
    symlinkSync(join(work, 'pages'), join(widget, 'page'))
    await copySource(widget, target)
    expect(lstatSync(join(target, 'page')).isDirectory()).toBe(true)
  })
})

describe('source_copy.reload: the folder that Reload uses', () => {
  const bundle = (): string => join(work, 'bundle')

  it('is the source folder while it has src/index.ts, then the copy, and else none', async () => {
    await copySource(widget, join(bundle(), SOURCE_COPY))
    expect(await sourceFolder(widget, bundle())).toEqual({ from: 'folder', folder: widget, recorded: widget })
    rmSync(join(widget, 'src/index.ts'))
    expect(await sourceFolder(widget, bundle())).toEqual({ from: 'copy', folder: join(bundle(), SOURCE_COPY), recorded: widget })
    await markLateCopy(join(bundle(), SOURCE_COPY))
    expect((await sourceFolder(widget, bundle())).from).toBe('late-copy')
    rmSync(bundle(), { recursive: true })
    expect(await sourceFolder(widget, bundle())).toEqual({ from: 'none', folder: widget, recorded: widget })
  })

  it('does not change the hash that the quarantine of the bundle compares', async () => {
    put('bundle/index.js')
    const before = packageHash(bundle())
    await copySource(widget, join(bundle(), SOURCE_COPY))
    await markLateCopy(join(bundle(), SOURCE_COPY))
    expect(packageHash(bundle())).toBe(before)
  })

  it('tells the agent what is gone and what to do, and nothing while the source folder exists', () => {
    expect(sourceFields({ from: 'folder', folder: '/a', recorded: '/a' })).toEqual({ source: '/a' })
    expect(sourceFields({ from: 'copy', folder: '/b/.source', recorded: '/a' })).toMatchObject({ source: '/b/.source', sourceNote: expect.stringMatching(/\/a is gone.*Do not edit it.*new folder.*widget_install/) })
    expect(sourceFields({ from: 'none', folder: '/a', recorded: '/a' }).sourceNote).toContain('no copy')
  })

  it('knows a folder of the app, also through a link, and no folder beside it', async () => {
    put('root/clock/.source/src/index.ts')
    put('root-2/src/index.ts')
    symlinkSync(join(work, 'root/clock'), join(work, 'link'))
    const root = join(work, 'root')
    expect(await isInside(root, join(root, 'clock', SOURCE_COPY))).toBe(true)
    expect(await isInside(root, join(work, 'link', SOURCE_COPY))).toBe(true)
    for (const outside of ['root-2', 'widget', 'gone']) expect(await isInside(root, join(work, outside))).toBe(false)
  })
})
