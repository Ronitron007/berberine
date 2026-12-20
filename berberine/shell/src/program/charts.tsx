/**
 * The charts of a program. The schema is here, because the parser and the prompt need it. The renderer is in a lazy chunk.
 * @module @berberine/shell/program/charts
 */
import { defineComponent } from '@openuidev/react-lang'
import { Suspense, lazy } from 'react'
import { z } from 'zod'
import type { ChartProps } from '../charts-impl.tsx'
import { Heatmap as UiHeatmap } from '../ui/heatmap.tsx'
import { Stage as UiStage } from '../ui/stage.tsx'

const SeriesSchema = z.object({ category: z.string(), values: z.array(z.number()) })
export const Series = defineComponent({ name: 'Series', description: 'One named data series with values matching labels.', props: SeriesSchema, component: () => null })
const LazyBar = lazy(() => import('../charts-impl.tsx').then((module) => ({ default: module.BarChartImpl })))
const LazyLine = lazy(() => import('../charts-impl.tsx').then((module) => ({ default: module.LineChartImpl })))
const chartFallback = <div className="brne-skeleton" style={{ height: 160 }} />
// Each chart needs its own props schema object. A shared object prints both names as one in the prompt.
const chartProps = () => z.object({ labels: z.array(z.string()), series: z.array(SeriesSchema) })
export const BarChart = defineComponent({
  name: 'BarChart', description: 'Vertical bar chart for comparing values across categories.', props: chartProps(),
  component: ({ props }) => <Suspense fallback={chartFallback}><LazyBar props={props satisfies ChartProps} /></Suspense>,
})
export const LineChart = defineComponent({
  name: 'LineChart', description: 'Line chart for trends over categories.', props: chartProps(),
  component: ({ props }) => <Suspense fallback={chartFallback}><LazyLine props={props satisfies ChartProps} /></Suspense>,
})

export const Heatmap = defineComponent({
  name: 'Heatmap',
  description: 'A grid of numbers as shades of one colour, such as activity by day and hour. values: one list for each row, with one number for each column, or null for no value. unit: a short unit after each number.',
  props: z.object({
    label: z.string(),
    rows: z.array(z.string()),
    columns: z.array(z.string()),
    values: z.array(z.array(z.number().nullable())),
    unit: z.string().optional(),
  }),
  component: ({ props }) => <UiHeatmap label={props.label} rows={props.rows} columns={props.columns} values={props.values} {...(props.unit == null ? {} : { unit: props.unit })} />,
})

// A shape of a Stage. Each kind has its own fields, so a shape with a missing field is a program error, not a blank.
// color: the line, and the text of a text. fill: the inside. Both take a CSS colour, also var(--primary).
const paint = { color: z.string().optional(), fill: z.string().optional() }
const box = { x: z.number(), y: z.number(), width: z.number(), height: z.number() }
const ShapeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('rect'), ...box, ...paint, size: z.number().optional() }),
  z.object({ kind: z.literal('ellipse'), ...box, ...paint, size: z.number().optional() }),
  z.object({ kind: z.literal('line'), points: z.array(z.tuple([z.number(), z.number()])), color: z.string().optional(), size: z.number().optional() }),
  z.object({ kind: z.literal('path'), d: z.string(), ...paint, size: z.number().optional() }),
  z.object({ kind: z.literal('text'), x: z.number(), y: z.number(), text: z.string(), color: z.string().optional(), size: z.number().optional() }),
  z.object({ kind: z.literal('image'), ...box, src: z.string() }),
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

export const Stage = defineComponent({
  name: 'Stage',
  description: 'A drawing made of shapes, in a box of width by height units (160 by 90 if not given) that scales to its place. A later shape lies over an earlier one. The shapes can come from a Query, so the drawing changes with the data. Shapes: rect and ellipse (x, y, width, height), line (points, as [[x, y], ...]), path (d of an svg path), text (x, y of its baseline start), image (a data: url in src). color: the line, and a text. fill: the inside. size: the width of the line, or the size of the text.',
  props: z.object({ label: z.string(), shapes: z.array(ShapeSchema), width: z.number().positive().optional(), height: z.number().positive().optional() }),
  // OpenUI does not check the fields of an object in a list, so the Stage checks its shapes, and a wrong one is an error.
  component: ({ props }) => (
    <UiStage label={props.label}>
      <svg viewBox={`0 0 ${String(props.width ?? 160)} ${String(props.height ?? 90)}`}>{z.array(ShapeSchema).parse(props.shapes).map(shape)}</svg>
    </UiStage>
  ),
})
