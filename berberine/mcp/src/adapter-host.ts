import { createHmac, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const PROOF = /^[0-9a-f]{64}$/

export type Json = Record<string, unknown>

export const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

export function portFilePath(home: string): string {
  return join(home, 'berberine', 'mcp.json')
}

export function proofMatches(nonce: string, challenge: string, proof: string): boolean {
  if (!PROOF.test(proof)) return false
  const expected = Buffer.from(createHmac('sha256', nonce).update(challenge).digest('hex'), 'utf8')
  const given = Buffer.from(proof, 'utf8')
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export interface PortInfo { port: number; nonce: string; text: string }

export async function readPortFile(file: string): Promise<PortInfo | undefined> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch {
    return undefined
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isObject(parsed)) return undefined
  const { port, nonce } = parsed
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) return undefined
  if (typeof nonce !== 'string' || nonce === '') return undefined
  return { port, nonce, text }
}

export function parseTokenAnswer(body: string): { token: string; proof: string | undefined } | { problem: string } {
  let parsed: unknown
  try {
    parsed = JSON.parse(body)
  } catch {
    return { problem: 'the token step answered a body that is not JSON' }
  }
  const { token, proof }: Json = isObject(parsed) ? parsed : {}
  if (typeof token !== 'string' || token === '' || /\s/.test(token)) return { problem: 'the token step answered no usable token' }
  return { token, proof: typeof proof === 'string' ? proof : undefined }
}
