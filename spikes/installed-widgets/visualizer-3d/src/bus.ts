/**
 * The widget bus client. berberine gives a widget no way to call another widget, so widgets send messages through
 * Claude Bridge on 127.0.0.1 and poll their inbox. See claude-bridge/bridge.mjs for the routes.
 *
 * The same file lives in each widget that uses the bus: a widget bundle cannot import from another widget folder.
 * A request is a message with re null. An answer names the request in re.
 */
export interface BusMsg { id: number; from: string; to: string; op: string; args: unknown; re: number | null; at: number }
export interface BusOp { name: string; description: string; args?: unknown }
export interface Peer { slug: string; title: string; ops: BusOp[]; online: boolean }

const BUS = 'http://127.0.0.1:47691/bus'
/** On its first poll a widget takes only the messages of the last 30 s, so an old request does not run again. */
const FRESH_MS = 30_000

export class BusError extends Error {}

export class Bus {
  private after = 0
  private boot = ''

  constructor(private readonly slug: string, private readonly token: string) {}

  private async call<T>(path: string, body?: unknown): Promise<T> {
    let res: Response
    try {
      res = await fetch(`${BUS}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', 'x-claude-bridge-token': this.token },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(5000),
      })
    } catch {
      throw new BusError('Claude Bridge does not answer on 127.0.0.1:47691, so the widget bus is down.')
    }
    const out = (await res.json().catch(() => ({}))) as T & { error?: string }
    if (!res.ok) throw new BusError(`The widget bus refused the request: ${out.error ?? res.status}`)
    return out
  }

  send(to: string, op: string, args: unknown = null, re: number | null = null): Promise<BusMsg> {
    return this.call<BusMsg>('/send', { from: this.slug, to, op, args, re })
  }

  announce(title: string, ops: BusOp[]): Promise<unknown> {
    return this.call('/announce', { slug: this.slug, title, ops })
  }

  async peers(): Promise<Peer[]> {
    return (await this.call<{ peers: Peer[] }>('/peers')).peers
  }

  /** The new messages to this widget, oldest first. */
  async poll(): Promise<BusMsg[]> {
    const r = await this.call<{ boot: string; last: number; messages: BusMsg[] }>(`/inbox/${this.slug}?after=${this.after}`)
    const first = this.boot === ''
    if (r.boot !== this.boot && !first) {
      // The helper started again, and its ids start again from 1: read the whole new inbox.
      this.boot = r.boot
      this.after = 0
      return this.poll()
    }
    this.boot = r.boot
    this.after = Math.max(this.after, r.last)
    return first ? r.messages.filter((m) => Date.now() - m.at < FRESH_MS) : r.messages
  }
}
