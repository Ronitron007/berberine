import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { physicalPath } from './creation.ts'

export interface Recipe {
  part: string
  use: string
  files: { path: string, text: string }[]
}

const USE: Readonly<Record<string, string>> = {
  'image-upload': 'How a widget keeps the images of an ImageUpload. The picture is a file on this Mac, and the state has only its id, name, and size: a picture in the state makes each read of the state slow. Copy src/images.ts and src/node.d.ts as they are, and take over the three actions of src/index.ts and the ImageUpload of page/library.tsx. Give imageFiles the slug of your widget. The page sends only the images that came and the ids that go, so send no whole list: it would undo a change that came in between. When each item of your widget has images, change the list of that item, and give files.remove only the images that leave it. For images that the widget only passes on, such as in a draft, you need none of this: keep them in React state.',
}

const recipesFolder = (): string => join(physicalPath(dirname(createRequire(import.meta.url).resolve('@berberine/mcp/package.json'))), 'widget', 'recipes')

export async function recipesFor(parts: readonly string[]): Promise<Recipe[]> {
  return Promise.all(Object.entries(USE).filter(([part]) => parts.includes(part)).map(async ([part, use]) => {
    const folder = join(recipesFolder(), part)
    const names = (await readdir(folder, { recursive: true })).filter((name) => /\.tsx?$/u.test(name)).map((name) => name.replaceAll('\\', '/')).sort()
    return { part, use, files: await Promise.all(names.map(async (path) => ({ path, text: await readFile(join(folder, path), 'utf8') }))) }
  }))
}
