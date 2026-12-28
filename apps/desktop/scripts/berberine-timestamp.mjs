import { setTimeout as delay } from 'node:timers/promises'

const WAITS_MS = [5_000, 15_000, 30_000, 60_000]
const NO_ANSWER = /timestamp service is not available|timestamp was expected but was not found|time source for the Timestamp Authority is not available/iu

export async function signWithTimestamp(sign) {
  for (const wait of WAITS_MS) {
    try {
      return await sign()
    } catch (error) {
      if (!NO_ANSWER.test(error.message)) throw error
      process.stderr.write(`desktop macOS signing: Apple's time server gave no answer, next try in ${wait / 1000} s\n`)
      await delay(wait)
    }
  }
  return sign()
}
