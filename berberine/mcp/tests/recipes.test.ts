import { existsSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { partsProps } from '../src/library-guide.ts'
import { imageFiles, sentImage, type StoredImage } from '../widget/recipes/image-upload/src/images.ts'
import { apply } from '../widget/recipes/image-upload/src/index.ts'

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

const NAMES = ['one', 'two']
type Widget = Parameters<Parameters<typeof apply>[0]['widgets']['register']>[0]

function recipe() {
  let found: Widget | undefined
  const widgets = { register: (widget: Widget) => { found = widget } }
  apply({ widgets } as Parameters<typeof apply>[0])
  if (found === undefined) throw new Error('the recipe registered no widget')
  const action = found.actions.find(({ name }) => name === 'changeImages')
  let state = { images: [] as StoredImage[] }
  const w = { get state() { return state }, update: (fn: (now: typeof state) => typeof state) => Promise.resolve(state = fn(state)) }
  const change = async (added: unknown[], removed: string[] = []) => { await action?.handler({ added, removed } as never, w as never) }
  return { change, images: () => state.images, set: (images: StoredImage[]) => { state = { images } } }
}

describe('the image files that a widget keeps with ImageUpload', () => {
  it('writes each new picture to a file of the user only, and gives a state without the pictures', async () => {
    const files = imageFiles('my-widget')
    expect(await files.add([image('a', PNG), image('b', JPEG, 'jpg')])).toEqual([image('a'), image('b', undefined, 'jpg')])
    expect(files.pathOf(image('a').id)).toBe(join(home, 'berberine', 'widget-files', 'my-widget', image('a').id))
    expect(statSync(files.pathOf(image('a').id)).mode & 0o777).toBe(0o600)
    expect(await files.read(image('a').id)).toBe(PNG)
    expect(await files.read(image('b', undefined, 'jpg').id)).toBe(JPEG)
  })

  it('uses DSH_HOME when there is no BERBERINE_HOME', () => {
    vi.stubEnv('BERBERINE_HOME', '')
    vi.stubEnv('DSH_HOME', join(home, 'dsh'))
    expect(imageFiles('my-widget').pathOf(image('a').id)).toBe(join(home, 'dsh', 'berberine', 'widget-files', 'my-widget', image('a').id))
  })

  it('deletes only the images that leave, and no file of another item', async () => {
    const files = imageFiles('my-widget')
    const [first, second] = await Promise.all(NAMES.map((_name, at) => files.add([image(String(at), PNG), image(String(at + 2), PNG)])))
    await files.remove(first?.slice(0, 1) ?? [])
    expect(readdirSync(join(home, 'berberine', 'widget-files', 'my-widget')).sort()).toEqual([...second ?? [], ...first?.slice(1) ?? []].map(({ id }) => id).sort())
    await expect(files.read(image('0').id)).rejects.toThrow('The file of this image is gone.')
  })

  it('refuses a picture that is no png or jpeg, and an id that is a path', async () => {
    const files = imageFiles('my-widget')
    await expect(files.add([image('a', JPEG)])).rejects.toThrow('a.png has no PNG or JPEG picture.')
    await expect(files.add([image('a')])).rejects.toThrow('a.png has no PNG or JPEG picture.')
    for (const id of ['../../settings.json', `../${image('a').id}`, `${image('a').id}/../../x`]) {
      expect(sentImage.safeParse({ ...image('a', PNG), id }).success).toBe(false)
      expect(() => files.pathOf(id)).toThrow('Give the id of an image')
    }
  })

  it('says in plain words that the Mac could not save, with no path', async () => {
    writeFileSync(join(home, 'berberine'), 'a file in the place of the folder')
    const message = await imageFiles('my-widget').add([image('a', PNG)]).then(() => '', (error: unknown) => String(error))
    expect(message).toBe('Error: This Mac could not save the picture. Look if the disk is full, and add it again.')
  })
})

describe('the action changeImages of the recipe', () => {
  it('adds to the images that are there now, so an image of an agent stays', async () => {
    const { change, images, set } = recipe()
    await change([image('a', PNG)])
    set([...images(), image('e')])
    await change([image('b', PNG)])
    await change([], [image('a').id])
    expect(images()).toEqual([image('e'), image('b')])
    expect(readdirSync(join(home, 'berberine', 'widget-files', 'my-images'))).toEqual([image('b').id])
  })

  it('stores an image one time when it comes two times, and refuses more than fit', async () => {
    const { change, images } = recipe()
    const all = ['a', 'b', 'c', 'd'].map((letter) => image(letter, PNG))
    await change(all)
    await change(all.slice(0, 1))
    expect(images()).toHaveLength(4)
    await expect(change([image('e', PNG)])).rejects.toThrow('Only 4 images fit here.')
    expect(existsSync(imageFiles('my-images').pathOf(image('e').id))).toBe(false)
    await change([image('e', PNG)], [image('a').id])
    expect(images().map(({ id }) => id)).toEqual(['b', 'c', 'd', 'e'].map((letter) => image(letter).id))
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
