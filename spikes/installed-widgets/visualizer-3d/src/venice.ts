/**
 * The Venice AI client of the visualizer: the text model list with prices, and one chat answer.
 *
 * Venice speaks the OpenAI format at https://api.venice.ai/api/v1. The model list is public and changes often, so the
 * widget reads it at run time. A Venice request is paid from the Venice account of the key in src/secrets.ts.
 */
const BASE = 'https://api.venice.ai/api/v1'
const LIST_TTL_MS = 10 * 60_000

export interface VeniceModel {
  id: string
  name: string
  /** US dollars for one million tokens */
  inUsd: number | null
  outUsd: number | null
  maxOut: number | null
  traits: string[]
  /** private: Venice runs it and keeps no prompts. anonymized: a third party runs it and can keep the prompts. */
  privacy: string
}

type Fetch = typeof fetch

const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const rec = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {})

export class VeniceError extends Error {}

/** Never let the key reach a message, a log or the state. */
export const scrub = (msg: string, key: string) => (key.length >= 6 ? msg.split(key).join('[key]') : msg)

let cache: { at: number; list: VeniceModel[] } | null = null

/** The text models of Venice, kept for ten minutes. */
export async function veniceModels(signal: AbortSignal, f: Fetch = fetch): Promise<VeniceModel[]> {
  if (cache && Date.now() - cache.at < LIST_TTL_MS) return cache.list
  const res = await f(`${BASE}/models?type=text`, { signal })
  if (!res.ok) throw new VeniceError(`The Venice model list answered ${res.status}.`)
  const body = rec(await res.json())
  const list = (Array.isArray(body.data) ? body.data : []).map(rec).filter((m) => typeof m.id === 'string' && (m.type === undefined || m.type === 'text')).map((m) => {
    const spec = rec(m.model_spec)
    const price = rec(spec.pricing)
    return {
      id: m.id as string,
      name: typeof spec.name === 'string' ? spec.name : (m.id as string),
      inUsd: numOrNull(rec(price.input).usd),
      outUsd: numOrNull(rec(price.output).usd),
      maxOut: numOrNull(spec.maxCompletionTokens),
      traits: Array.isArray(spec.traits) ? spec.traits.filter((t): t is string => typeof t === 'string') : [],
      privacy: typeof spec.privacy === 'string' ? spec.privacy : '',
    }
  })
  cache = { at: Date.now(), list }
  return list
}

function httpError(status: number, detail: string, model: string): VeniceError {
  if (status === 401 || status === 403) return new VeniceError('Venice refused the API key. Check the key in src/secrets.ts.')
  if (status === 402) return new VeniceError('The Venice account has no credit left.')
  if (status === 404) return new VeniceError(`Venice does not know the model "${model}". Pick another model.`)
  if (status === 429) return new VeniceError('Venice is limiting the requests. Wait a minute, then try again.')
  if (status >= 500) return new VeniceError(`Venice had an error (${status}). Try again.`)
  return new VeniceError(`Venice answered ${status}${detail ? `: ${detail}` : ''}`)
}

/** Remove a <think> block that a model writes into the answer itself. */
const dropThink = (raw: string) => raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim()

export interface VeniceChat { key: string; model: string; system: string; user: string; signal: AbortSignal; fetchImpl?: Fetch }

/** Each `data:` line of a server-sent event stream goes to onData. `[DONE]` ends it. */
async function readSse(body: ReadableStream<Uint8Array>, onData: (json: unknown) => void): Promise<void> {
  const reader = body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (value) buf += dec.decode(value, { stream: true })
    let nl = buf.indexOf('\n')
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      nl = buf.indexOf('\n')
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (data === '[DONE]') return
      let json: unknown
      try { json = JSON.parse(data) } catch { continue }
      onData(json)
    }
    if (done) return
  }
}

/**
 * One answer, streamed: the fetch client of Node gives up when no header comes in 300 s, and a slow model can write a
 * scene for longer than that. Returns the text and the price in US dollars, or null when Venice lists no price.
 */
export async function veniceChat(o: VeniceChat): Promise<{ text: string; usd: number | null }> {
  const f = o.fetchImpl ?? fetch
  const info = (await veniceModels(o.signal, f).catch(() => [] as VeniceModel[])).find((m) => m.id === o.model)
  const res = await f(`${BASE}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${o.key}`, 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify({
      model: o.model,
      messages: [{ role: 'system', content: o.system }, { role: 'user', content: o.user }],
      max_completion_tokens: Math.min(info?.maxOut ?? 16000, 32000),
      stream: true,
      stream_options: { include_usage: true },
      venice_parameters: { include_venice_system_prompt: false, enable_web_search: 'off' },
    }),
    signal: o.signal,
  })
  if (!res.ok) {
    const detail = scrub((await res.text().catch(() => '')).slice(0, 200), o.key)
    throw httpError(res.status, detail, o.model)
  }
  if (!res.body) throw new VeniceError('Venice sent an empty answer.')
  let text = ''
  let inTok = 0
  let outTok = 0
  await readSse(res.body, (json) => {
    const j = rec(json)
    if (j.error) throw new VeniceError(`Venice stopped the answer: ${String(rec(j.error).message ?? j.error).slice(0, 200)}`)
    const u = rec(j.usage)
    inTok = numOrNull(u.prompt_tokens) ?? inTok
    outTok = numOrNull(u.completion_tokens) ?? outTok
    const delta = rec(rec(Array.isArray(j.choices) ? j.choices[0] : undefined).delta)
    if (typeof delta.content === 'string') text += delta.content
  })
  const usd = info?.inUsd != null && info.outUsd != null ? (inTok * info.inUsd + outTok * info.outUsd) / 1e6 : null
  return { text: dropThink(text), usd }
}
