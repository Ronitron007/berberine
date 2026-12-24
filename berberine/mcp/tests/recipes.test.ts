import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { partsProps } from '../src/library-guide.ts'
import { imageFiles, sentImage } from '../widget/recipes/image-upload/src/images.ts'

const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]).toString('base64')}`
const JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('base64')}`
const image = (letter: string, src?: string, end = 'png') => ({ id: `${letter.repeat(32)}.${end}`, name: `${letter}.png`, width: 40, height: 20, ...(src === undefined ? {} : { src }) })

let home = ''
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'image-files-'))
  vi.stubEnv('BERBERINE_HOME', home)
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(home, { recursive: true, force: true })
})

describe('the image files that a widget keeps with ImageUpload', () => {
  it('writes each new picture to a file of the user only, and gives a state without the pictures', async () => {
    const files = imageFiles('my-widget')
    const kept = await files.keep([image('a', PNG), image('b', JPEG, 'jpg')], [])
    expect(kept).toEqual([image('a'), image('b', undefined, 'jpg')])
    expect(files.pathOf(image('a').id)).toBe(join(home, 'berberine', 'widget-files', 'my-widget', image('a').id))
    expect(statSync(files.pathOf(image('a').id)).mode & 0o777).toBe(0o600)
    expect(await files.read(image('a').id)).toBe(PNG)
    expect(await files.read(image('b', undefined, 'jpg').id)).toBe(JPEG)
  })

  it('keeps the file of a removed image until the next change, so that a call that fails loses nothing', async () => {
    const files = imageFiles('my-widget')
    const both = await files.keep([image('a', PNG), image('b', PNG)], [])
    const one = await files.keep([image('b')], both)
    expect(existsSync(files.pathOf(image('a').id))).toBe(true)
    await files.keep([image('b'), image('c', PNG)], one)
    expect(readdirSync(join(home, 'berberine', 'widget-files', 'my-widget')).sort()).toEqual([image('b').id, image('c').id])
    await expect(files.read(image('a').id)).rejects.toThrow('The file of this image is gone.')
  })

  it('refuses a picture that is no png or jpeg, an image that it does not know, and an id that is a path', async () => {
    const files = imageFiles('my-widget')
    await expect(files.keep([image('a', JPEG)], [])).rejects.toThrow('a.png has no PNG or JPEG picture.')
    await expect(files.keep([image('a')], [])).rejects.toThrow('a.png has no PNG or JPEG picture.')
    expect(sentImage.safeParse({ ...image('a', PNG), id: '../../settings.json' }).success).toBe(false)
  })
})

describe('the answer of widget_guide for a part', () => {
  it('has the files of the recipe with image-upload, and no recipe with another part', async () => {
    const { recipes } = await partsProps(['image-upload', 'stat']) as { recipes?: { part: string, files: { path: string, text: string }[] }[] }
    expect(recipes?.map(({ part, files }) => [part, files.map(({ path }) => path)])).toEqual([['image-upload', ['page/library.tsx', 'src/images.ts', 'src/index.ts', 'src/node.d.ts']]])
    expect(recipes?.[0]?.files.every(({ text }) => text.length > 0)).toBe(true)
    expect(await partsProps(['stat'])).not.toHaveProperty('recipes')
  })
})
