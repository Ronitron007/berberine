import { cpSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const RECIPE = new URL('../../berberine/mcp/widget/recipes/image-upload/src/', import.meta.url)

export function writeImageBundle(dir, slug, accountHome) {
  mkdirSync(join(dir, 'src'), { recursive: true })
  for (const file of ['images.ts', 'node.d.ts']) cpSync(new URL(file, RECIPE), join(dir, 'src', file))
  writeFileSync(join(dir, 'src', 'index.ts'), `import { homedir } from 'node:os'
import type { WidgetContext } from 'berberine:widget'
import { imageFiles } from './images'

const ID = '${'a'.repeat(32)}.png'

export const name = 'widget-${slug}'
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const files = imageFiles('${slug}')
  ctx.widgets.register({
    slug: '${slug}',
    title: 'Image write',
    about: 'A widget for a check of berberine.',
    program: 'root = Stack([])',
    initialState: {},
    actions: [
      {
        name: 'save',
        kind: 'mutation',
        description: 'Store one picture.',
        handler: async () => {
          if (homedir() !== ${JSON.stringify(accountHome)}) throw new Error('the home folder is not the one of the check')
          await files.add([{ id: ID, name: 'a.png', width: 1, height: 1, src: 'data:image/png;base64,iVBORw0KGgo=' }])
        },
      },
      {
        name: 'saved',
        kind: 'query',
        description: 'Give the path of the picture and its data.',
        handler: async () => ({ path: files.pathOf(ID), src: await files.read(ID) }),
      },
    ],
  })
}
`)
  return dir
}
