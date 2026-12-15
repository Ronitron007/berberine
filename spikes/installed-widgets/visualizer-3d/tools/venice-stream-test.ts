import assert from 'node:assert/strict'
import { veniceChat } from '../src/venice'

const sse = [
  'data: {"choices":[{"delta":{"content":"<think>plan</think>{\\"a\\":"}}]}',
  'data: {"choices":[{"delta":{"content":"1}"}}]}',
  'data: {"choices":[],"usage":{"prompt_tokens":1000000,"completion_tokens":2000000}}',
  'data: [DONE]',
].join('\n') + '\n'

const fake = (async (url: string | URL) => {
  if (String(url).includes('/models')) return new Response(JSON.stringify({ data: [{ id: 'm', type: 'text', model_spec: { pricing: { input: { usd: 1 }, output: { usd: 2 } } } }] }))
  const bytes = new TextEncoder().encode(sse)
  // Two pieces, cut inside a line, as a real stream can arrive.
  return new Response(new ReadableStream({ start(c) { c.enqueue(bytes.slice(0, 40)); c.enqueue(bytes.slice(40)); c.close() } }))
}) as typeof fetch

const r = await veniceChat({ key: 'k', model: 'm', system: 's', user: 'u', signal: AbortSignal.timeout(5000), fetchImpl: fake })
assert.equal(r.text, '{"a":1}', 'the stream joins the pieces and drops the think block')
assert.equal(r.usd, 5, 'the price reads the usage of the last event')
console.log('venice stream ok')
