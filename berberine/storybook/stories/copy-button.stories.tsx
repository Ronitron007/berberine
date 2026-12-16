import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, spyOn, userEvent, waitFor } from 'storybook/test'
import { CopyButton } from '@berberine/shell/ui/copy-button.tsx'

/** The clipboard of a test. A page with no focus can not write the real one. */
const clipboard = { write: (_text: string): Promise<void> => Promise.resolve() }

export default {
  title: 'Press/CopyButton',
  component: CopyButton,
  args: { text: 'https://berberine.app', label: 'Copy link' },
  beforeEach: () => {
    clipboard.write = () => Promise.resolve()
    const write = spyOn(navigator.clipboard, 'writeText').mockImplementation((text) => clipboard.write(text))
    return () => { write.mockRestore() }
  },
} satisfies Meta<typeof CopyButton>
type Story = StoryObj<typeof CopyButton>

const spoken = (priority = '') => document.querySelector(`[data-ui-sdk-announcer="${priority}"]`)

export const Default: Story = { play: async ({ canvas }) => {
  const button = canvas.getByRole('button', { name: 'Copy link' })
  const { width } = button.getBoundingClientRect()
  await userEvent.tab()
  await userEvent.keyboard('{Enter}')
  await expect(navigator.clipboard.writeText).toHaveBeenCalledExactlyOnceWith('https://berberine.app')
  await expect(await canvas.findByRole('button', { name: 'Copied' })).toHaveFocus()
  await expect(button.getBoundingClientRect().width).toBe(width)
  await waitFor(async () => { await expect(spoken()).toHaveTextContent('Copied') })
  await waitFor(async () => { await expect(button).toHaveAccessibleName('Copy link') }, { timeout: 4000 })
} }
export const Ghost: Story = { args: { variant: 'ghost', label: 'Copy' } }
export const IconOnly: Story = { args: { hideLabel: true }, play: async ({ canvas, canvasElement }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Copy link' }))
  await waitFor(async () => { await expect(canvasElement.querySelector('.lucide-check')).toBeVisible() })
} }
/** The text is made at the press. */
export const MakesTheText: Story = { args: { label: 'Copy', text: () => ['# Log', '- one', '- two'].join('\n') }, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Copy' }))
  await expect(navigator.clipboard.writeText).toHaveBeenCalledExactlyOnceWith('# Log\n- one\n- two')
} }
export const Fails: Story = { args: { hideLabel: true }, play: async ({ canvas }) => {
  const log = spyOn(console, 'error').mockImplementation(() => {})
  clipboard.write = () => Promise.reject(new DOMException('Document is not focused.', 'NotAllowedError'))
  await userEvent.click(canvas.getByRole('button', { name: 'Copy link' }))
  await expect(await canvas.findByText('Copy failed')).toBeVisible()
  await waitFor(async () => { await expect(spoken('assertive')).toHaveTextContent('Copy failed') })
  log.mockRestore()
  clipboard.write = () => Promise.resolve()
  await userEvent.click(canvas.getByText('Copy failed'))
  await waitFor(async () => { await expect(canvas.queryByText('Copy failed')).toBeNull() })
} }
export const Disabled: Story = { args: { disabled: true }, play: async ({ canvas }) => {
  await userEvent.click(canvas.getByRole('button', { name: 'Copy link' }), { pointerEventsCheck: 0 })
  await expect(navigator.clipboard.writeText).not.toHaveBeenCalled()
} }
