/**
 * The update lock over the real Web server and the real `/api` carrier: an open event stream, as each widget page holds,
 * does not hold the lock, and an admitted write does.
 */
import { Context } from '@deepseek-ai/cordis'
import * as Connection from '@deepseek-ai/dsh-client-connection'
import { WebServer } from '@deepseek-ai/dsh-host-webserver'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { installDesktopUpdateTaskControl } from '../src/update-tasks.ts'

const encoder = new TextEncoder()
const decoder = new TextDecoder()

let ctx: Context
let control: ReturnType<typeof installDesktopUpdateTaskControl>
let origin: string
let client: AbortController
/** Send one frame to each open event stream. */
let sendFrame: (text: string) => void
/** The write in flight: `entered` when the Host runs it, `finish` to let it end. */
let write: { entered: PromiseWithResolvers<void>; finish: PromiseWithResolvers<void> }

beforeEach(async () => {
  ctx = new Context()
  client = new AbortController()
  write = { entered: Promise.withResolvers<void>(), finish: Promise.withResolvers<void>() }
  await ctx.plugin(WebServer, { host: '127.0.0.1', port: 0 })
  await ctx.plugin({ name: Connection.name, inject: Connection.inject, apply: Connection.apply })
  const peer = ctx.connection.createPeer({ principal: { kind: 'owner' } })
  ctx.connection.authentication.register({ authenticate: () => peer })
  const streams = new Set<ReadableStreamDefaultController<Uint8Array>>()
  sendFrame = (text) => { for (const stream of streams) stream.enqueue(encoder.encode(`data: ${text}\n\n`)) }
  ctx.connection.fetch.register({ path: '/api/stream', methods: ['GET'], requestBody: 'buffered',
    fetch: async request => new Response(new ReadableStream<Uint8Array>({
      start(stream) {
        streams.add(stream)
        stream.enqueue(encoder.encode('data: hello\n\n'))
        request.signal.addEventListener('abort', () => { streams.delete(stream); stream.close() }, { once: true })
      },
    }), { headers: { 'content-type': 'text/event-stream' } }) })
  ctx.connection.fetch.register({ path: '/api/call', methods: ['POST'], requestBody: 'buffered',
    fetch: async () => {
      write.entered.resolve()
      await write.finish.promise
      return new Response('written')
    } })
  control = installDesktopUpdateTaskControl(ctx)
  origin = ctx.webServer.getOrigin()
})

afterEach(async () => {
  write.finish.resolve()
  client.abort()
  await ctx.fiber.dispose()
})

function call(): Promise<Response> { return fetch(`${origin}/api/call`, { method: 'POST' }) }

/** Open the event stream as a widget page does, and read its first frame. */
async function openPage(): Promise<() => Promise<string>> {
  const response = await fetch(`${origin}/api/stream`, { signal: client.signal })
  const reader = (response.body as ReadableStream<Uint8Array>).getReader()
  const read = async (): Promise<string> => decoder.decode((await reader.read()).value)
  expect(await read()).toBe('data: hello\n\n')
  return read
}

/** The state of `promise` after the Host had time to settle it. */
function settled(promise: Promise<unknown>): Promise<string> {
  return Promise.race([promise.then(() => 'settled'), new Promise<string>((resolve) => { setTimeout(() => { resolve('waiting') }, 100) })])
}

describe('update lock with an open event stream', () => {
  it('locks while a widget page holds its event stream, and refuses each new request', async () => {
    await openPage()
    expect(await control('lock')).toBe(false)
    expect((await fetch(`${origin}/api/stream`)).status).toBe(503)
    expect((await call()).status).toBe(503)
  })

  it('waits for a write in flight, also with an open event stream', async () => {
    await openPage()
    const writing = call()
    await write.entered.promise
    const locking = control('lock')
    expect(await settled(locking)).toBe('waiting')
    expect((await call()).status).toBe(503)
    write.finish.resolve()
    expect(await locking).toBe(false)
    expect(await (await writing).text()).toBe('written')
  })

  it('keeps the page working after an install that failed', async () => {
    const read = await openPage()
    await control('lock')
    await control('unlock')
    sendFrame('changed')
    expect(await read()).toBe('data: changed\n\n')
    write.finish.resolve()
    expect((await call()).status).toBe(200)
    const reopened = await fetch(`${origin}/api/stream`, { signal: client.signal })
    expect(reopened.status).toBe(200)
  })
})
