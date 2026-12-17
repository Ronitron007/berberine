import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect } from 'storybook/test'
import { Badge } from '@berberine/shell/ui/badge.tsx'
import { KeyValue } from '@berberine/shell/ui/key-value.tsx'

export default { title: 'Facts/KeyValue', component: KeyValue, args: { items: [
  { label: 'Owner', value: 'Ada Lovelace' },
  { label: 'Status', value: <Badge variant="warning">Waits for you</Badge> },
  { label: 'Open points', value: 0 },
  { label: 'Due', value: 'Friday 18 December' },
] } } satisfies Meta<typeof KeyValue>
type Story = StoryObj<typeof KeyValue>

const texts = (role: 'term' | 'definition') => [...document.querySelectorAll(role === 'term' ? 'dl dt' : 'dl dd')].map((part) => part.textContent)

/** The number 0 is a value. */
export const Default: Story = { play: async () => {
  await expect(texts('term')).toEqual(['Owner', 'Status', 'Open points', 'Due'])
  await expect(texts('definition')).toEqual(['Ada Lovelace', 'Waits for you', '0', 'Friday 18 December'])
} }
export const LongValues: Story = { args: { items: [
  { label: 'File', value: '/Users/ada/Documents/a-very-long-folder-name/and-another-one/notes-of-the-meeting-on-friday.md' },
  { label: 'A label with a lot of words in it', value: 'The value keeps the larger part of the width, and it wraps to as many lines as it needs.' },
  { label: 'Hash', value: '7f90558b00ee458a4d1381ea0ae317b61cc83669' },
] }, play: async () => {
  const list = document.querySelector('dl')!
  await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth)
  for (const value of document.querySelectorAll('dd')) await expect(value.getBoundingClientRect().width).toBeGreaterThan(list.clientWidth / 2)
} }
/** A pair with no value is left out, so a page can write `value: due && …`. */
export const LeavesOut: Story = { args: { items: [{ label: 'Owner', value: undefined }, { label: 'Due', value: null }, { label: 'Done', value: false }, { label: 'Branch', value: 'main' }] }, play: async () => {
  await expect(texts('term')).toEqual(['Branch'])
} }
