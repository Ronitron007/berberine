import { execFile } from 'node:child_process'

const HOSTS = ['developer.apple.com', 'm3.material.io']

export function openInBrowser(url: string): Promise<void> {
  const address = new URL(url)
  if (address.protocol !== 'https:' || !HOSTS.includes(address.host)) throw new Error(`${address.host} is not one of the two guides`)
  return new Promise((done, fail) => {
    execFile('/usr/bin/open', [address.href], { timeout: 10_000 }, (error) => { if (error === null) done(); else fail(error) })
  })
}
