import { readFileSync } from 'node:fs'
import type { DesktopHostChannel } from './host-process.ts'

export const DOCK_HIDE_MESSAGE = 'berberine-dock-hide'

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined
}

export function readDockHide(file: string): boolean {
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return field(field(parsed, 'dock'), 'hide') === true
  } catch {
    return false
  }
}

export function dockHideChannel(apply: (hide: boolean) => void): DesktopHostChannel {
  return {
    attach: child => (message) => {
      const callId = field(message, 'callId')
      const hide = field(message, 'hide')
      if (field(message, 'type') !== DOCK_HIDE_MESSAGE || !Number.isSafeInteger(callId) || typeof hide !== 'boolean') return false
      apply(hide)
      if (child.connected) child.send({ type: DOCK_HIDE_MESSAGE, callId: callId as number, ok: true }, () => {})
      return true
    },
  }
}
