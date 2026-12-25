import { AsyncResource } from 'node:async_hooks'

const AGENT_ROW = /^berberine-agent-/
const SAFE_MODE_ENV = 'BERBERINE_SAFE_MODE'
const GATE: unique symbol = Symbol.for('berberine.agent.gate')

export interface GateEntry {
  readonly id: string
  readonly options: { readonly id?: unknown, readonly name?: unknown }
  readonly fiber?: { readonly uid: number | null }
  readonly disabled?: boolean
  readonly parent?: { readonly tree?: GateTree }
  init: (this: GateEntry) => Promise<void>
}

interface GateTree {
  readonly store?: Record<string, unknown>
  import: (this: GateTree, name: string, getOuterStack?: () => string[]) => unknown
}

export interface GateOpener {
  held(entry: GateEntry): Promise<string | undefined>
  run(entry: GateEntry, load: () => Promise<void>): Promise<void>
  refused(entries: GateEntry[]): void
}

type StubModule = { default: { name: string, apply: () => void } }

interface GateState {
  opener: GateOpener | undefined
  held: Array<() => void>
  refusing: GateEntry[]
  waiting: Set<string>
  stubs: Map<string, StubModule>
  stubFns: WeakSet<object>
  trees: WeakSet<object>
}

function state(): GateState {
  const registry = globalThis as { [GATE]?: GateState }
  const found = registry[GATE]
  if (found !== undefined) return found
  const created: GateState = { opener: undefined, held: [], refusing: [], waiting: new Set(), stubs: new Map(), stubFns: new WeakSet(), trees: new WeakSet() }
  registry[GATE] = created
  return created
}

export function isGateStub(fn: unknown): boolean {
  return typeof fn === 'function' && state().stubFns.has(fn)
}

const agentId = (id: unknown): boolean => typeof id === 'string' && AGENT_ROW.test(id)

const nameOf = (entry: GateEntry): string | undefined => typeof entry.options.name === 'string' ? entry.options.name : undefined

function loadable(entry: GateEntry): boolean {
  const id = entry.options.id
  const store = entry.parent?.tree?.store
  return !entry.fiber?.uid && entry.disabled !== true && (store === undefined || typeof id !== 'string' || store[id] === entry)
}

async function loadStub(gate: GateState, name: string, init: () => Promise<void>): Promise<void> {
  const apply = (): void => {}
  gate.stubFns.add(apply)
  gate.stubs.set(name, { default: { name: `berberine-stub:${name}`, apply } })
  try {
    await init()
  } finally {
    gate.stubs.delete(name)
  }
}

function refuse(gate: GateState, opener: GateOpener, entry: GateEntry): void {
  gate.refusing.push(entry)
  if (gate.refusing.length > 1) return
  queueMicrotask(() => {
    opener.refused(gate.refusing.splice(0))
  })
}

async function load(gate: GateState, opener: GateOpener, entry: GateEntry, init: () => Promise<void>): Promise<void> {
  const name = nameOf(entry)
  if (name !== undefined) gate.waiting.delete(name)
  if (!loadable(entry)) return
  if (name !== undefined && process.env[SAFE_MODE_ENV] === '1') {
    refuse(gate, opener, entry)
    return loadStub(gate, name, init)
  }
  const reason = await opener.held(entry)
  if (!loadable(entry)) return
  if (name !== undefined && reason !== undefined) return loadStub(gate, name, init)
  return opener.run(entry, init)
}

function wrapTree(gate: GateState, tree: GateTree | undefined): void {
  if (tree === undefined || gate.trees.has(tree)) return
  gate.trees.add(tree)
  const original = tree.import
  tree.import = function (this: GateTree, name: string, getOuterStack?: () => string[]) {
    const stub = gate.stubs.get(name)
    if (stub !== undefined) return Promise.resolve(stub)
    if (gate.waiting.has(name)) return Promise.reject(new Error(`the agent row ${name} waits for the widget runtime (the agent-row gate)`))
    return original.call(this, name, getOuterStack)
  }
}

function wrapEntry(entry: GateEntry): void {
  const init = entry.init
  entry.init = function (this: GateEntry) {
    if (!agentId(this.options.id)) return init.call(this)
    const gate = state()
    wrapTree(gate, this.parent?.tree)
    const opener = gate.opener
    if (opener !== undefined) return load(gate, opener, this, () => init.call(this))
    const name = nameOf(this)
    if (name !== undefined) gate.waiting.add(name)
    gate.held.push(AsyncResource.bind(() => {
      const current = gate.opener
      if (current === undefined) return
      load(gate, current, this, () => init.call(this)).catch((error: unknown) => {
        process.stderr.write(`berberine: the agent row ${this.id} did not load: ${String(error)}\n`)
      })
    }))
    return Promise.resolve()
  }
}

interface GateContext {
  on(name: 'loader/entry-init', listener: (entry: GateEntry) => void): unknown
}

export function installAgentGate(ctx: GateContext): void {
  ctx.on('loader/entry-init', wrapEntry)
}

export function openAgentGate(opener: GateOpener): () => void {
  const gate = state()
  gate.opener = opener
  for (const release of gate.held.splice(0)) release()
  return () => {
    if (gate.opener === opener) gate.opener = undefined
  }
}
