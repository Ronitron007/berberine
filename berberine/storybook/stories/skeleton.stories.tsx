import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor } from 'storybook/test'
import { Skeleton, SkeletonShape } from '@berberine/shell/ui/skeleton.tsx'

export default { title: 'State/Skeleton', component: Skeleton, args: { label: 'Loading the notes' } } satisfies Meta<typeof Skeleton>
type Story = StoryObj<typeof Skeleton>

const region = () => document.querySelector('[data-ui-sdk-announcer]')

/** A screen reader hears one message, and nothing of the shapes. */
export const Default: Story = { play: async ({ canvas }) => {
  await waitFor(() => expect(region()).toHaveTextContent('Loading the notes'))
  await expect(canvas.getByText('Loading the notes')).toBeInTheDocument()
  const shapes = [...document.querySelectorAll<HTMLElement>('[data-brne=skeleton-shape]')]
  await expect(shapes).toHaveLength(3)
  for (const shape of shapes) {
    await expect(shape.closest('[aria-hidden=true]')).not.toBeNull()
    await expect(getComputedStyle(shape).backgroundColor).not.toBe('rgba(0, 0, 0, 0)')
    await expect(shape.offsetHeight).toBe(12)
  }
  const pulse = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'pulse'
  await expect(getComputedStyle(shapes[0]!.parentElement!).animationName).toBe(pulse)
} }
const post = (
  <div className="flex items-center gap-2">
    <SkeletonShape kind="circle" />
    <div className="flex flex-1 flex-col gap-2"><SkeletonShape className="w-1/3" /><SkeletonShape /></div>
  </div>
)
/** The shapes of a list of posts. */
export const Posts: Story = { args: { label: 'Loading the board', children: <>{post}{post}{post}</>, className: 'gap-4' } }
export const Cards: Story = { args: { label: 'Loading the cards', className: 'grid grid-cols-2', children: [1, 2, 3, 4].map((key) => <SkeletonShape key={key} kind="box" />) } }
