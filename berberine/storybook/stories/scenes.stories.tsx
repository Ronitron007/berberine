import type { Meta, StoryObj } from '@storybook/react-vite'
import { Listen, Money, Settings, Talk, Today, Waiting } from './scenes.tsx'

export default { title: 'Scenes/Widgets', parameters: { docs: { story: { inline: false, iframeHeight: 480 } } } } satisfies Meta
type Story = StoryObj

export const MoneyWidget: Story = { name: 'Money', render: () => <Money /> }
export const TodayWidget: Story = { name: 'Today', render: () => <Today /> }
export const WaitingWidget: Story = { name: 'Waiting for you', render: () => <Waiting /> }
export const ListenWidget: Story = { name: 'Listen', render: () => <Listen /> }
export const SettingsWidget: Story = { name: 'Settings', render: () => <Settings /> }
export const TalkWidget: Story = { name: 'Talk', render: () => <Talk /> }
