import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, waitFor } from 'storybook/test'
import { Avatar } from '@berberine/shell/ui/avatar.tsx'
import { Button } from '@berberine/shell/ui/button.tsx'
import { Bot } from '@berberine/shell/ui/icons.tsx'
import { contrast } from './contrast.ts'

export default { title: 'Facts/Avatar', component: Avatar, args: { name: 'Ada Lovelace' } } satisfies Meta<typeof Avatar>
type Story = StoryObj<typeof Avatar>

const avatars = () => [...document.querySelectorAll<HTMLElement>('[data-brne=avatar]')]
const picture = (color: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="${color}"/><circle cx="48" cy="38" r="18" fill="white"/><circle cx="48" cy="96" r="34" fill="white"/></svg>`)}`
const loaded = () => document.querySelector<HTMLImageElement>('[data-brne=avatar] img')

export const Default: Story = { play: async ({ canvas }) => { await expect(canvas.getByRole('img', { name: 'Ada Lovelace' })).toHaveTextContent(/^AL$/) } }
const NAMES = { 'Ada Lovelace': 'AL', 'Rohan': 'R', 'gpt-5.6': 'G5', 'Jean-Luc Picard': 'JP', 'रोहन मलिक': 'रोम', '山田太郎': '山', '🐝': '🐝', '(bot) Opus': 'BO' }
/** Names of other scripts, and names with marks. */
export const Initials: Story = { render: () => <div className="flex flex-wrap gap-2">{Object.keys(NAMES).map((name) => <Avatar key={name} name={name} />)}</div>, play: async () => {
  await expect(avatars().map((avatar) => avatar.textContent)).toEqual(Object.values(NAMES))
} }
const COUNCIL = ['Opus', 'Fable', 'Gemini', 'Codex', 'Grace Hopper', 'Alan Turing', 'Katherine Johnson', 'Rohan']
/** The same name has the same colour each time, also with spaces or capitals. */
export const Colours: Story = { render: () => (
  <div className="flex flex-wrap gap-2">
    {COUNCIL.map((name) => <Avatar key={name} name={name} />)}
    <Avatar name=" opus " />
    <Avatar name="Opus" color="rebeccapurple" />
    <Avatar name="Opus" color="#fff" />
    <Avatar name="Opus" color="#000" />
  </div>
), play: async () => {
  const fills = avatars().map((avatar) => getComputedStyle(avatar).backgroundColor)
  await expect(fills[COUNCIL.length]).toBe(fills[0])
  await expect(fills[COUNCIL.length + 1]).not.toBe(fills[0])
  await expect(new Set(fills.slice(0, COUNCIL.length)).size).toBeGreaterThanOrEqual(4)
  for (const avatar of avatars()) await expect(contrast(avatar)).toBeGreaterThanOrEqual(4.5)
} }
export const Sizes: Story = { render: () => <div className="grid w-fit grid-cols-3 items-center gap-2">{(['sm', 'md', 'lg'] as const).flatMap((size) => [<Avatar key={size} size={size} name="Ada Lovelace" />, <Avatar key={`${size}-mark`} size={size} name="Opus" mark={<Bot />} />, <Avatar key={`${size}-picture`} size={size} name="Grace Hopper" src={picture('teal')} />])}</div> }
/** The picture takes the place of the initials, and the next one takes its place. */
export const Picture: Story = {
  render: function Render() {
    const [src, setSrc] = useState<string | undefined>(picture('teal'))
    return (
      <div className="flex items-center gap-2">
        <Avatar size="lg" name="Grace Hopper" src={src} />
        <Button size="sm" variant="outline" onClick={() => { setSrc('data:image/png;base64,broken') }}>Break</Button>
        <Button size="sm" variant="outline" onClick={() => { setSrc(undefined) }}>Remove</Button>
      </div>
    )
  },
  play: async ({ canvas }) => {
    const avatar = canvas.getByRole('img', { name: 'Grace Hopper' })
    await waitFor(async () => { await expect(loaded()).toBeVisible() })
    await expect(loaded()!.getBoundingClientRect().width).toBeGreaterThan(44)
    await expect(canvas.queryByText('GH')).toBeNull()
    await userEvent.click(canvas.getByRole('button', { name: 'Break' }))
    await waitFor(async () => { await expect(canvas.getByText('GH')).toBeVisible() })
    await expect(loaded()!.getBoundingClientRect().width).toBeLessThanOrEqual(1)
    await userEvent.click(canvas.getByRole('button', { name: 'Remove' }))
    await expect(canvas.getByText('GH')).toBeVisible()
    await expect(avatar).toHaveAccessibleName('Grace Hopper')
  },
}
export const PictureFails: Story = { args: { src: 'data:image/png;base64,broken', name: 'Grace Hopper' }, play: async ({ canvas }) => {
  await waitFor(() => expect(document.querySelector('[data-loading-status=error]')).not.toBeNull())
  await expect(canvas.getByText('GH')).toBeVisible()
} }
/** The name stands beside it, so a screen reader hears it one time. */
export const BesideTheName: Story = { args: { silent: true, name: 'Opus', mark: <Bot /> }, render: (args) => <div className="flex items-center gap-2 text-sm"><Avatar {...args} />Opus</div>, play: async ({ canvas }) => {
  await expect(canvas.queryByRole('img')).toBeNull()
  await expect(avatars()[0]).not.toHaveAttribute('title')
} }
