import { execFile } from 'node:child_process'
import { z } from 'zod'

const CHAT = /^(?:claude:\/\/claude\.ai\/epitaxy\/local_[\w-]{1,80}|codex:\/\/threads\/[0-9a-f-]{36})$/i
const OPEN_MS = 4_000

function isSafe(link: string): boolean {
  if (CHAT.test(link)) return true
  if (!URL.canParse(link)) return false
  const { protocol, username, password, hostname } = new URL(link)
  return protocol === 'https:' && username === '' && password === '' && hostname.includes('.')
}

export const address = z.string().max(2000).refine(isSafe, 'Only an https page, or the link of a chat in the Claude or Codex app, can be opened.')

export function siteOf(link: string): string {
  if (!CHAT.test(link)) return new URL(link).hostname.replace(/^www\./, '')
  return link.toLowerCase().startsWith('codex') ? 'Codex' : 'the Claude app'
}

export function openOnMac(link: string): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('/usr/bin/open', [link], { timeout: OPEN_MS }, (error) => {
      if (error === null) resolve()
      else reject(new Error(`Could not open ${siteOf(link)}.`))
    })
  })
}
