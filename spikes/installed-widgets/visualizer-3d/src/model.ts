/**
 * The model client. A model id is a Claude alias (opus, sonnet, fable, haiku) or venice:<Venice model id>.
 *
 * Claude: the request goes to Claude Bridge on 127.0.0.1, which runs `claude -p` on the user's own Claude Code sign-in.
 * The use counts against the Claude plan, with no per-token bill. The bridge answers POST /complete { system, user,
 * model } with { text, usd, secs }, and runs Claude with no tools.
 *
 * Venice: the request goes to the Venice API with the key in src/secrets.ts, and the Venice account pays for it.
 *
 * Every model gets the JSON Schema of the answer as text, and `read` checks and repairs the answer.
 */
import { extractJson, normalize, REFINE_PROMPT, SCENE_SCHEMA, SYSTEM_PROMPT, type Scene } from './scene'
import { BRIDGE_TOKEN } from './bridgetoken'
import { VENICE_API_KEY } from './secrets'
import { scrub, veniceChat, VeniceError } from './venice'

export const BRIDGE = 'http://127.0.0.1:47691'

export interface ModelInfo { id: string; name: string }

export const VENICE = 'venice:'
const VENICE_KEY = VENICE_API_KEY.trim()
export const HAS_VENICE = VENICE_KEY !== ''

/** The models of the Claude Code CLI, by alias, best first. */
export const MODELS: ModelInfo[] = [
  { id: 'opus', name: 'Claude Opus (latest)' },
  { id: 'sonnet', name: 'Claude Sonnet (latest), faster' },
  { id: 'fable', name: 'Claude Fable (latest)' },
  { id: 'haiku', name: 'Claude Haiku (latest), fastest' },
]
export const DEFAULT_MODEL = 'opus'

export const isVenice = (id: string) => id.startsWith(VENICE) && id.length > VENICE.length

export const pickModel = (id: string): string => (MODELS.some((m) => m.id === id) || (isVenice(id) && HAS_VENICE) ? id : DEFAULT_MODEL)

/** The short name of a model id, for notes and errors. */
export const modelName = (id: string) => (isVenice(id) ? id.slice(VENICE.length) : (MODELS.find((m) => m.id === id)?.name ?? id))

export class ModelError extends Error {}

/** The US dollars that the requests of one job spent, by the abort signal of the job. Claude requests cost nothing. */
const ledger = new WeakMap<AbortSignal, number>()
export const spent = (signal: AbortSignal): number | null => ledger.get(signal) ?? null

type Fetch = typeof fetch

export interface CompleteOpts { model: string; system: string; user: string; signal: AbortSignal; fetchImpl?: Fetch }

/** One answer from the model of o.model. */
export async function complete(o: CompleteOpts): Promise<string> {
  const model = pickModel(o.model)
  if (isVenice(model)) {
    try {
      const r = await veniceChat({ key: VENICE_KEY, model: model.slice(VENICE.length), system: o.system, user: o.user, signal: o.signal, ...(o.fetchImpl ? { fetchImpl: o.fetchImpl } : {}) })
      if (r.usd !== null) ledger.set(o.signal, (ledger.get(o.signal) ?? 0) + r.usd)
      return r.text
    } catch (e) {
      if (o.signal.aborted) throw e
      if (e instanceof VeniceError) throw new ModelError(e.message)
      const cause = e instanceof Error && e.cause instanceof Error ? ` (${e.cause.message})` : ''
      throw new ModelError(scrub(`The Venice request failed: ${e instanceof Error ? e.message : String(e)}${cause}`, VENICE_KEY))
    }
  }
  let res: Response
  try {
    res = await (o.fetchImpl ?? fetch)(`${BRIDGE}/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-claude-bridge-token': BRIDGE_TOKEN },
      body: JSON.stringify({ system: o.system, user: o.user, model }),
      signal: o.signal,
    })
  } catch (e) {
    if (o.signal.aborted) throw e
    throw new ModelError('Claude Bridge does not answer on 127.0.0.1:47691. Start it with: launchctl kickstart -k gui/$(id -u)/com.abhay.claude-bridge')
  }
  const body = (await res.json().catch(() => ({}))) as { text?: unknown; error?: unknown }
  if (res.status === 401) throw new ModelError('Claude Bridge refused the token. Run claude-bridge/install.sh again, then reload the widget.')
  if (!res.ok) throw new ModelError(`Claude Code failed: ${typeof body.error === 'string' ? body.error : res.status}`)
  return typeof body.text === 'string' ? body.text : ''
}

export type Read<T> = (v: unknown) => { ok: true; value: T } | { ok: false; error: string }

export interface JsonOpts<T> extends Omit<CompleteOpts, 'user'> {
  user: string
  /** the JSON Schema of the answer, sent as text */
  schema: object
  /** check and repair the parsed answer */
  read: Read<T>
}

/** One JSON answer. An answer that `read` refuses gets one second try, with the answer and the reason. */
export async function askJson<T>(o: JsonOpts<T>): Promise<{ value: T; tries: number }> {
  const system = `${o.system}\n\nTHE JSON SHAPE (JSON Schema, give every field):\n${JSON.stringify(o.schema)}`
  let user = o.user
  let last = ''
  for (let tries = 1; tries <= 2; tries++) {
    const text = await complete({ ...o, system, user })
    try {
      const r = o.read(extractJson(text))
      if (r.ok) return { value: r.value, tries }
      last = r.error
    } catch (e) {
      last = e instanceof Error ? e.message : String(e)
    }
    user = `${o.user}\n\nYOUR LAST ANSWER:\n${text.slice(0, 20000)}\n\nThat answer cannot be used: ${last} Answer again with only the JSON object, and use fewer parts if it was too long.`
  }
  throw new ModelError(`${modelName(pickModel(o.model))} gave no usable answer after 2 tries. ${last}`)
}

export interface GenerateOpts extends Omit<CompleteOpts, 'system' | 'user'> {
  prompt: string
  /** the scene to change, for a refine; null for a new scene */
  current: Scene | null
}

/** One scene for one prompt, in one request. */
export async function generateScene(o: GenerateOpts): Promise<{ scene: Scene; tries: number }> {
  const user = o.current ? `${REFINE_PROMPT}\n\nCURRENT SCENE:\n${JSON.stringify(o.current)}\n\nCHANGE:\n${o.prompt}` : o.prompt
  const r = await askJson({ ...o, system: SYSTEM_PROMPT, user, schema: SCENE_SCHEMA, read: (v) => { const n = normalize(v); return n.ok ? { ok: true, value: n.scene } : n } })
  return { scene: r.value, tries: r.tries }
}

export interface AskOpts extends Omit<CompleteOpts, 'system' | 'user'> { scene: Scene; part: number; question: string }

/** A short answer about one part of the scene on screen, as plain text. */
export async function askPart(o: AskOpts): Promise<string> {
  const part = o.scene.objects[o.part]
  if (!part) throw new ModelError('That part is not in the scene on screen.')
  const name = part.label ?? part.id ?? part.shape
  const others = o.scene.objects.map((p) => p.label ?? p.id).filter((n): n is string => n !== null).slice(0, 60).join(', ')
  const system = 'You explain a 3D model to a curious person who clicked one of its parts. Answer in 2 to 5 short sentences of plain text, with no lists and no markdown. Say what the part is in the real object, what it does, and how it works with the parts next to it. If the model shows the part in a simplified way, describe the real part.'
  const user = `Model: ${o.scene.title}. ${o.scene.notes}\nOther parts: ${others}\nClicked part: "${name}", drawn as a ${part.shape}${part.material ? ` of ${part.material}` : ''}.\nQuestion: ${o.question}`
  const text = (await complete({ ...o, system, user })).trim()
  if (!text) throw new ModelError(`${modelName(pickModel(o.model))} gave an empty answer.`)
  return text.slice(0, 2000)
}
