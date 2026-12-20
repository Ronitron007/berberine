/** Declarative SVG drawings for the widget and slot libraries. */
import { defineComponent } from '@openuidev/react-lang'
import { z } from 'zod'
import { Stage as UiStage } from '../ui/stage.tsx'

// SVG paint also accepts resource URLs. Only allow colors, none and simple skin tokens.
const color = z.string().regex(/^(?:[a-z]+|#[a-f0-9]{3,8}|var\(--[a-z0-9_-]+\)|(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\([0-9.,% +\-\/]+\))$/i, 'Use a color or var(--token)').optional()
const size = z.number().nonnegative().optional()
const paint = { color, fill: color, size }
const box = { x: z.number(), y: z.number(), width: z.number().positive(), height: z.number().positive() }
const image = z.string().regex(/^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/]+=*$/i, 'Use an inline base64 raster image')
const ShapeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('rect'), ...box, ...paint }),
  z.object({ kind: z.literal('ellipse'), ...box, ...paint }),
  z.object({ kind: z.literal('line'), points: z.array(z.tuple([z.number(), z.number()])).min(2), color, size }),
  z.object({ kind: z.literal('path'), d: z.string().min(1), ...paint }),
  z.object({ kind: z.literal('text'), x: z.number(), y: z.number(), text: z.string(), color, size }),
  z.object({ kind: z.literal('image'), ...box, src: image }),
])
type Shape = z.infer<typeof ShapeSchema>

/** One shape as svg. `size` is the width of the line, or the size of a text. */
function shape(one: Shape, key: number) {
  if (one.kind === 'text') return <text key={key} x={one.x} y={one.y} fontSize={one.size ?? 12} style={{ fill: one.color ?? 'currentColor' }}>{one.text}</text>
  if (one.kind === 'image') return <image key={key} x={one.x} y={one.y} width={one.width} height={one.height} href={one.src} />
  const line = { strokeWidth: one.size ?? 1, style: { stroke: one.color ?? 'currentColor', fill: 'fill' in one ? (one.fill ?? 'none') : 'none' } }
  if (one.kind === 'rect') return <rect key={key} x={one.x} y={one.y} width={one.width} height={one.height} {...line} />
  if (one.kind === 'ellipse') return <ellipse key={key} cx={one.x + one.width / 2} cy={one.y + one.height / 2} rx={one.width / 2} ry={one.height / 2} {...line} />
  if (one.kind === 'line') return <polyline key={key} points={one.points.map((point) => point.join(',')).join(' ')} {...line} />
  return <path key={key} d={one.d} {...line} />
}

const StageProps = z.object({
  label: z.string().trim().min(1),
  shapes: z.array(ShapeSchema),
  width: z.number().positive().nullish(),
  height: z.number().positive().nullish(),
})

export const Stage = defineComponent({
  name: 'Stage',
  description: 'A drawing scaled from width by height units (default 160 by 90). Give shapes in paint order or use a Query. Each has kind: rect or ellipse (x, y, width, height), line (points: at least two [x, y] pairs), path (d), text (x, y, text), or image (x, y, width, height, src: base64 data URL for PNG, JPEG, GIF, WebP or AVIF). color sets stroke or text, fill sets the interior. Use colors or var(--primary). size sets stroke width or font size.',
  props: StageProps,
  component: ({ props }) => {
    // OpenUI skips nested fields and numeric bounds. Report invalid drawings through the renderer before mounting SVG.
    const { label, shapes, width, height } = StageProps.parse(props)
    return (
      <UiStage label={label}>
        <svg viewBox={`0 0 ${String(width ?? 160)} ${String(height ?? 90)}`}>{shapes.map(shape)}</svg>
      </UiStage>
    )
  },
})
