import { connectState } from '../main-widget/connect.tsx'
import { customConnected } from '../main-widget/custom-agents.tsx'
import type { ConnectApp, CustomAgent, CustomAgentsPart } from '../main-widget/schema.ts'

export type PickedAgent = { kind: 'named', id: string } | { kind: 'custom', id: string | undefined }

export interface ConnectData { apps: readonly ConnectApp[] | undefined, custom: CustomAgentsPart | undefined, base: { apps: unknown, custom: unknown } }

export const FEATURED: Readonly<Record<string, string>> = { 'claude-desktop': 'Claude', 'codex': 'ChatGPT' }

export const friendlyName = (app: ConnectApp): string => FEATURED[app.id] ?? app.name

export const pickedApp = (picked: PickedAgent, { apps }: ConnectData): ConnectApp | undefined =>
  picked.kind === 'named' ? apps?.find((app) => app.id === picked.id) : undefined

export const pickedAgent = (picked: PickedAgent, { custom }: ConnectData): CustomAgent | undefined =>
  picked.kind === 'custom' ? custom?.agents.find((agent) => agent.id === picked.id) : undefined

export function pickedName(picked: PickedAgent, data: ConnectData): string {
  const app = pickedApp(picked, data)
  if (app !== undefined) return friendlyName(app)
  return pickedAgent(picked, data)?.name ?? picked.id ?? 'your agent'
}

export function pickedConnected(picked: PickedAgent, data: ConnectData): boolean {
  const app = pickedApp(picked, data)
  if (app !== undefined) return connectState(app) === 'connected'
  const agent = pickedAgent(picked, data)
  return agent !== undefined && customConnected(agent)
}

export function otherConnected(picked: PickedAgent, { apps, custom }: ConnectData): boolean {
  return (apps ?? []).some((app) => app.id !== picked.id && connectState(app) === 'connected')
    || (custom?.agents ?? []).some((agent) => agent.id !== picked.id && customConnected(agent))
}
