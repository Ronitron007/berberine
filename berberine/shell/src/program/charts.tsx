/**
 * The charts of a program. The schema is here, because the parser and the prompt need it. The renderer is in a lazy chunk.
 * @module @berberine/shell/program/charts
 */
import { defineComponent } from '@openuidev/react-lang'
import { Suspense, lazy } from 'react'
import { z } from 'zod'
import type { ChartProps } from '../charts-impl.tsx'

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
