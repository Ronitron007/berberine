import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { widgetLibrary } from '@berberine/shell/library'
import { ImageUpload } from '@berberine/shell/ui/image-upload.tsx'
import { Skeleton } from '@berberine/shell/ui/skeleton.tsx'
import { useCall } from '@berberine/widget-kit'

const image = z.object({ id: z.string(), name: z.string(), width: z.number(), height: z.number() })

const Images = defineComponent({
  name: 'Images',
  description: 'The images of the user, with a button to add some.',
  props: z.object({ images: z.array(image).nullable() }),
  component: function Images({ props }) {
    const call = useCall()
    if (props.images === null) return <Skeleton label="Loading the images" />
    return (
      <ImageUpload
        label="Images"
        max={4}
        value={props.images}
        save={({ added, removed }) => call('changeImages', { added, removed })}
        load={({ id }) => call('image', { id })}
      />
    )
  },
})

export const library = widgetLibrary.extend({
  components: { add: [{ component: Images, slots: ['Card.children', 'List.children'] }] },
})
