import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'
import { imageFiles, imageId, sentImage, type StoredImage } from './images'

const SLUG = 'my-images'
const MOST = 4

interface State {
  images: StoredImage[]
}

const PROGRAM = `root = Card([Images(s.images)])
s = Query("get", {}, {images: null})
`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const files = imageFiles(SLUG)
  ctx.widgets.register({
    slug: SLUG,
    title: 'My images',
    about: 'Images of the user. Open the file at the path of an image to look at it.',
    catalog: 'my-images@1',
    program: PROGRAM,
    initialState: { images: [] } satisfies State as State,
    actions: [
      {
        name: 'get',
        kind: 'query',
        description: 'Give the images, each with the path of its file. Open that file to see the image.',
        handler: (_args, w) => ({ images: w.state.images.map((image) => ({ ...image, path: files.pathOf(image.id) })) }),
      },
      {
        name: 'image',
        kind: 'query',
        description: 'Only for the window: the picture of one image as text. An agent opens the file at the path that get gives.',
        args: z.object({ id: imageId }),
        handler: ({ id }) => files.read(id),
      },
      {
        name: 'setImages',
        kind: 'mutation',
        description: 'Only for the window: store the images that the user added or left. A new one has its picture in src.',
        args: z.object({ images: z.array(sentImage).max(MOST) }),
        handler: async ({ images }, w) => {
          const kept = await files.keep(images, w.state.images)
          return w.update((state) => ({ ...state, images: kept }))
        },
      },
    ],
  })
}
