# Control-plane plugins and worker-isolated widgets

29 November 2026

This document defines the runtime execution split between **Control-Plane Plugins** (running on the Master Cordis host thread) and **Widget Workers** (running in dedicated `node:worker_threads` isolates), the runtime-registered `PluginBridge` bus that connects them, the classification and safety rules for Control-Plane code, and the two-stage build path from **Path 1** (curated repo-shipped plugins + isolated widget workers) to **Path 2** (operator-managed plugins in `main` + isolated widget workers). See [docs/canvas/control-plane-worker-bus.canvas](../../canvas/control-plane-worker-bus.canvas) for the process and message-path board, [docs/specs/product-direction.md](../../specs/product-direction.md) for the product direction, and [future-of-ui-verdict.md](future-of-ui-verdict.md) for the React 19 and Vercel UI SDK surface architecture.

---

## 1. Diagnosis: why a single-threaded host fails for dynamic widgets

Running all widget server handlers, timers, and lifecycle hooks inside the Master Cordis Node.js thread ([deepwidgets/widgets/src/index.ts](../../../deepwidgets/widgets/src/index.ts), [deepwidgets/widgets/src/isolation.ts](../../../deepwidgets/widgets/src/isolation.ts), [deepwidgets/widgets/src/watchdog.ts](../../../deepwidgets/widgets/src/watchdog.ts)) creates seven concrete failure modes:

1. **Sub-threshold brownouts (`100–1,900 ms` stalls).** `WATCHDOG_THRESHOLD_MS` in [deepwidgets/widgets/src/watchdog-worker.ts](../../../deepwidgets/widgets/src/watchdog-worker.ts) is `2,000 ms`. Any widget handler or timer doing `250–1,800 ms` of synchronous JSON parsing, sorting, or diffing never trips the watchdog yet freezes every other widget's `POST /call`, SSE frame flushes, the `main` menu-bar panel, and `/mcp` tool responses on the shared event loop.
2. **Whole-host blast radius on watchdog recovery.** When the watchdog fires, [deepwidgets/widgets/src/watchdog-worker.ts](../../../deepwidgets/widgets/src/watchdog-worker.ts) calls `process.kill(process.pid, 'SIGKILL')`. One looping widget kills every healthy widget, drops every open SSE stream, causes Electron's MCP forwarder to return `503 Retry-After: 1`, and pays `2 s` detection + `0.5 s / 2 s / 8 s` supervisor backoff + `~2 s` cold Cordis host boot.
3. **Post-`await` CPU loops in Electron stall for `10 s` with `NO_BLAME` and trigger false safe mode.** `RUNNING_SLOT` wraps only synchronous entry and clears across `await`, while `@sentry/node-native-stacktrace` has no prebuild for Electron's Node ABI (`native` resolves to `null` in [deepwidgets/widgets/src/watchdog.ts](../../../deepwidgets/widgets/src/watchdog.ts)). Any widget that loops *after* an `await fetch(...)` or `await timer` stalls the entire host for `IDLE_THRESHOLD_MS = 10_000 ms`, exits with `NO_BLAME`, and after two occurrences in `60 s` causes [apps/desktop/src/deepwidgets-supervisor.ts](../../../apps/desktop/src/deepwidgets-supervisor.ts) to boot in safe mode — turning **all** agent widgets off because one widget spun after an `await`.
4. **Synchronous syscalls and microtask floods bypass static lint gates.** `loop-check.ts` catches literal `while (true)` and raw global timers, but cannot block `child_process.execFileSync`, `fs.readFileSync` on large files or FIFOs, catastrophic regex backtracking, or recursive `Promise.resolve().then(...)` microtask starvation.
5. **Shared V8 heap OOM (`SIGABRT`).** An unbounded array or cache in one widget exhausts the single host V8 heap and aborts the entire process before clean disposal can run.
6. **Un-sandboxed `ctx.get()` and HMR resource leaks inside Master Cordis.** Empirical measurements in [docs/explore/widget-system/plugins-spike.md](../widget-system/plugins-spike.md) (`plugins_spike.inject` and `plugins_spike.hmr`) proved that `export const inject` in Cordis orders startup and types `ctx`, but `ctx.get()` reads the global service store unrestricted. Code inside the Master Cordis isolate can call `ctx.get('loader')` or `ctx.get('credentials')`, can dispose `storageDomain` (causing every widget to 404 until restart) or `webServer` (killing HTTP and MCP while the process stays alive so the supervisor never restarts it), can wedge `removeBundle` forever with a non-resolving disposer, and leaked `19–76` timer ticks/s plus `+44 MB` heap across 4 reloads.
7. **A start that never ends blocks every other widget.** A widget whose async `apply` never settles holds the serial queue of `berberine/mcp/src/creation.ts`, and by reading, the profile lock and `runExclusive` of `packages/boot/plugin-manager/src/index.ts`. In runs of 2026-12-23 on a CLI host, a reload and a Turn off of another widget gave no answer in 60 s and 20 s, and the next host start with the stuck widget left on was not ready in 60 s. A time limit on the wait is a band-aid: the start still runs in the host. The operator refused that fix on 2026-12-23.

Note on `node:vm` ([packages/extensions/cordis-host-runner/README.md](../../../packages/extensions/cordis-host-runner/README.md)): `vm.Script` `timeout` bounds only initial synchronous script evaluation on the same thread; async callbacks, timers, Promises, and heap allocations still share the host event loop and V8 heap. Only `node:worker_threads` (separate V8 isolate, event loop, and `resourceLimits`) or separate OS processes isolate async CPU hangs and heap OOMs.

---

## 2. Architectural separation: Control Plane, proxy fibers, and Satellite Workers

### 2.1 Two distinct publishing tiers

| Dimension | Control-Plane Plugin | Widget |
| --- | --- | --- |
| **Role** | Shared system capability, OS handle owner, credential custodian, cross-widget broker | Product UI surface (`.tsx` window) + per-slug state and action handlers |
| **Execution realm** | Master Cordis thread (Control Plane) | Dedicated `node:worker_threads` isolate (`1` per active agent widget) |
| **Authoring & install authority** | Curated in repo (**Path 1**) -> Operator-installed via `main` (**Path 2**). Never autonomous MCP `plugin_install`. | Agent-created and iterated via MCP (`widget_spawn`, `widget_install`, `widget_reload`) |
| **Cordis graph representation** | First-class Master Cordis service provider row (`deepwidgets-plugin-<name>`) | Lightweight **proxy fiber** on Master Cordis (`inject: ['widgets', ...plugins]`) that owns and supervises the slug's `Worker` |
| **Access to Master Cordis `ctx`** | Guarded `Context` proxy (declared `inject` only; shared provider `.dispose()` blocked) | **Zero** — Worker has no reference to Master Cordis memory; talks strictly over its `MessagePort` |
| **Hang & OOM blast radius** | Governed by `<= 15 ms` sync turn rule, `5 s` disposer cap, and lag monitor | Strictly confined to that slug's `Worker` (`128 MB` old-gen cap; `worker.terminate()` in `< 50 ms`) |

### 2.2 Why widgets stay in Master Cordis as proxy fibers

Master Cordis remains the authority over composition and dependency order:

- Each widget registers a thin **proxy fiber** on Master Cordis declaring `inject: ['widgets', ...requiredPlugins]` (mounted directly via `ctx.plugin(...)` by `WidgetsService` so installs do not pay a `3 s` `pnpm add link:` cycle when no Control-Plane package graph changed).
- The proxy fiber never imports untrusted widget code on the Control Plane. Its `apply(ctx)` does not wait for the widget to register, so a stuck start holds no queue, lock, or host start. It spawns the slug's `Worker` isolate, attaches the `MessagePort` bridge for the widget's declared `inject` plugins, and registers `() => workerSupervisor.dispose()` on `ctx.effect()`.
- Because the proxy fiber uses real Cordis `inject`, Master Cordis natively governs lifecycle dependencies: if an operator disables the `git` plugin in `main` (Path 2), Cordis automatically unloads every proxy fiber whose `inject` includes `'git'` (cleanly terminating their Workers and transitioning those widgets to `waiting-plugin`), and automatically re-applies them the moment `'git'` is re-enabled.

### 2.3 Why Path 1 must build a dynamic `PluginBridge` seam from day one

DSH's existing cross-realm RPC layer ([packages/api/remotes/README.md](../../../packages/api/remotes/README.md)) binds capabilities through static compile-time value imports; the remote realm cannot discover services added at runtime. Copying that static assembly in Path 1 would force a rewrite of the Worker protocol, `widget.d.ts` generator, and `widget_guide` in Path 2.

Instead, Path 1 introduces a runtime-registered **`PluginBridge` service** on Master Cordis:

- In **Path 1**, repo-shipped Control-Plane plugins call `ctx.pluginBridge.register(descriptor)` inside `ctx.effect(...)`.
- In **Path 2**, operator-installed Control-Plane plugins call the exact same `ctx.pluginBridge.register(descriptor)` API. Neither the Worker bootstrap, the `MessagePort` protocol, `WidgetsService`, nor existing widgets change between Path 1 and Path 2.

### 2.4 Keeping `widget_fv` state and HTTP/SSE on the Control Plane

In [deepwidgets/widgets/src/index.ts](../../../deepwidgets/widgets/src/index.ts), `Runtime` currently couples durable coordination (`Entry`, `Run`, `storageDomain` writes, SSE fan-out) with in-process handler execution. Under the Worker split:

- **Stays on the Control Plane (`Runtime`):** HTTP/SSE routes (`/api/widgets/<slug>/*`), `storageDomain` tables (`state`, `programs`, `requests`, `windows`), the per-slug FIFO `Entry.tail` queue, `requestId` replay lookup, atomic `{ state, requestMark }` commits, window visibility IPC, and `main` widget queries (built-in `main` continues running trusted on the Control Plane).
- **Moves into the Widget `Worker`:** Loading the widget's `src/index.js`, evaluating `ctx.widgets.register(...)`, executing `action.handler(args, w)`, running `ctx.timer` intervals/timeouts, and consuming bridged plugins over `MessagePort`.

This split preserves and strengthens every formal property in [docs/specs/widget-fv.md](../../specs/widget-fv.md) and [docs/specs/safe-host.md](../../specs/safe-host.md):

1. **Non-blocking reads during worker hangs:** `GET /api/widgets/<slug>`, SSE `snapshot` delivery, and `main` panel inspection read committed state directly from Control-Plane memory/SQLite in `< 1 ms`, even while a widget's Worker is stuck at 100% CPU.
2. **Exact `widget_fv.action` atomicity and `timeout` fencing:** Each dispatched call carries a monotonic `callId`. When the Worker calls `w.update(fn)`, it sends `{ type: 'state.write', callId, writeId, nextState }` to the Control Plane, which checks `!run.aborted`, sets `run.committed = true`, and writes `{ state, requestMark }` atomically to `storageDomain`. If `timeoutMs` fires on the Control Plane before `run.committed` is set, the Control Plane fences `callId` (dropping any late `state.write` from the Worker), answers `408 timeout`, and terminates/respawns the Worker if cancellation is not acknowledged within `250 ms`.
3. **Clean blue-green `widget_fv.replace` without module-cache hacks:** On `widget_reload`, the Control Plane spawns `Worker B` on the new bundle while `Worker A` continues serving live calls. Once `Worker B` posts `registered`, the Control Plane swaps the active port on `Entry` between queued calls and calls `workerA.terminate()` — reclaiming 100% of old timers, listeners, and heap without `.a` / `.b` package-name alternation on Master Cordis.
4. **100% deterministic `widget_fv.crash` blame with zero native addons:** Every synchronous loop, post-`await` loop, `execFileSync` hang, uncaught rejection, or `ERR_WORKER_OUT_OF_MEMORY` occurs inside slug `S`'s dedicated `Worker`. Blame is total (`slug = S`), `@sentry/node-native-stacktrace` is no longer needed for widgets, healthy widgets never drop SSE, and two post-`await` hangs in one broken widget can never trigger host-wide safe mode.

---

## 3. Cross-isolate capability matrix and `PluginBridge` wire contract

### 3.1 What crosses the Worker boundary (and what V8 isolate physics forbid)

| Capability pattern | Supported across `PluginBridge`? | Mechanism |
| --- | --- | --- |
| **Async RPC methods** (`await ctx.git.status(repo)`) | **Yes — 100%** | `Proxy` service on Worker mini-Cordis posts `plugin.call` over `MessagePort` (`structuredClone`) and settles from `plugin.reply`, forwarding `AbortSignal`. |
| **Streaming / chunked reads** (`for await (const line of ctx.pty.logs(id))`) | **Yes — 100%** | `PluginBridge` maps `AsyncIterable` on the Control Plane to `stream.open` / `stream.chunk` / `stream.end` / `stream.cancel` frames with credit-based backpressure. |
| **Events & topic subscriptions** (`ctx.git.subscribe('head', params, cb)`) | **Yes — 100%** | Control Plane multiplexes 1 native watcher/socket across N subscribed Workers and pushes structured deltas; auto-unsubscribed on Worker exit or fiber dispose. |
| **Synchronous reads of shared state** (`ctx.media.snapshot`) | **Yes — via declared state mirror** | Plugin declares a mirrored state slot; Control Plane sends opening snapshot at Worker init + patches on change so Worker reads local mirror in `0 ms`. |
| **Large binary buffers** (images, audio, blobs > `256 KB`) | **Yes** | `ArrayBuffer` transferables (`postMessage(msg, [buf])`), `SharedArrayBuffer` read views, or content-addressed `AttachmentId`s via `@deepseek-ai/dsh-attachment-local`. |
| **Uncached synchronous RPC** (`const rows = ctx.db.querySync(sql)`) | **No** | Blocking a Worker synchronously on the Control Plane risks `Atomics.wait` deadlocks. Uncached cross-thread calls must return a `Promise`. |
| **Raw live JS/C++ handles** (`net.Socket`, `ChildProcess`, `DatabaseSync`) | **No** | Cannot cross V8 heaps. Plugins return **opaque branded handle IDs** (`TerminalId`, `WatcherId`) owned by the plugin and expose async methods on those IDs. |
| **Arbitrary JS closures inside arguments** (`ctx.plugin.find(x => x.ok)`) | **No** | Closures are not `structuredClone`-able (top-level subscription callbacks are bridged by `subId`). Pass declarative filter schemas or filter inside the Worker. |

### 3.2 `PluginBridge` and `MessagePort` protocol types

```ts
export interface BridgedMethodContext {
  readonly callerSlug: string
  readonly signal: AbortSignal
}

export interface BridgedMethodSpec {
  readonly timeoutMs?: number
  invoke(ctx: BridgedMethodContext, args: readonly unknown[]): Promise<unknown>
}

export interface BridgedStreamSpec {
  open(ctx: BridgedMethodContext, args: readonly unknown[]): AsyncIterable<unknown>
}

export interface BridgedTopicSpec {
  /** Must emit an opening baseline or pair with an idempotent snapshot method for Worker reconnect recovery. */
  subscribe(callerSlug: string, params: unknown, push: (payload: unknown) => void): () => void
}

export interface BridgedPluginDescriptor {
  /** Service property exposed on Worker `ctx.<service>` (for example, 'git' or 'systemStats'). */
  readonly service: string
  /** Owning Master Cordis plugin row id (for example, 'deepwidgets-plugin-git'). */
  readonly ownerRow: string
  readonly version: string
  /** Absolute path to a client-safe `.d.ts` file (types only, zero Node/host runtime imports). */
  readonly typesPath: string
  /** Concise model-facing capability summary included in `widget_guide`. */
  readonly summary: string
  readonly methods: Readonly<Record<string, BridgedMethodSpec>>
  readonly streams?: Readonly<Record<string, BridgedStreamSpec>>
  readonly topics?: Readonly<Record<string, BridgedTopicSpec>>
  readonly mirror?: {
    snapshot(callerSlug: string): unknown
    subscribe(callerSlug: string, push: (nextSnapshot: unknown) => void): () => void
  }
}

export interface SerializedPluginManifest {
  readonly service: string
  readonly methods: readonly string[]
  readonly streams: readonly string[]
  readonly topics: readonly string[]
  readonly initialMirror?: { readonly present: true; readonly value: unknown }
}

export interface SerializedActionMeta {
  readonly name: string
  readonly kind: 'query' | 'mutation'
  readonly description?: string
  readonly jsonSchema?: Record<string, unknown>
}

export type HostToWorkerMessage =
  | {
      readonly type: 'init'
      readonly slug: string
      readonly bundleEntryUrl: string
      readonly state: unknown
      readonly rev: number
      readonly plugins: readonly SerializedPluginManifest[]
    }
  | {
      readonly type: 'action.invoke'
      readonly callId: string
      readonly action: string
      readonly kind: 'query' | 'mutation'
      readonly args: unknown
      readonly state: unknown
      readonly rev: number
    }
  | { readonly type: 'action.cancel'; readonly callId: string }
  | { readonly type: 'plugin.reply'; readonly reqId: string; readonly ok: true; readonly value: unknown }
  | { readonly type: 'plugin.reply'; readonly reqId: string; readonly ok: false; readonly code: string; readonly message: string }
  | { readonly type: 'plugin.chunk'; readonly streamId: string; readonly value: unknown }
  | { readonly type: 'plugin.end'; readonly streamId: string; readonly error?: string }
  | { readonly type: 'plugin.topic'; readonly subId: string; readonly payload: unknown }
  | { readonly type: 'plugin.mirror'; readonly service: string; readonly value: unknown }
  | { readonly type: 'dispose'; readonly deadlineMs: number }
  | { readonly type: 'ping'; readonly seq: number }

export type WorkerToHostMessage =
  | {
      readonly type: 'registered'
      readonly title: string
      readonly initialState: unknown
      readonly timeoutMs?: number
      readonly actions: readonly SerializedActionMeta[]
    }
  | { readonly type: 'register.error'; readonly message: string; readonly stack?: string }
  | { readonly type: 'state.write'; readonly callId: string | undefined; readonly writeId: string; readonly nextState: unknown }
  | { readonly type: 'state.write.ack'; readonly writeId: string }
  | { readonly type: 'action.result'; readonly callId: string; readonly ok: true; readonly value: unknown }
  | { readonly type: 'action.result'; readonly callId: string; readonly ok: false; readonly code?: string; readonly message: string }
  | { readonly type: 'plugin.call'; readonly reqId: string; readonly service: string; readonly method: string; readonly args: readonly unknown[] }
  | { readonly type: 'plugin.stream.open'; readonly streamId: string; readonly service: string; readonly stream: string; readonly args: readonly unknown[] }
  | { readonly type: 'plugin.stream.cancel'; readonly streamId: string }
  | { readonly type: 'plugin.sub'; readonly subId: string; readonly service: string; readonly topic: string; readonly params: unknown }
  | { readonly type: 'plugin.unsub'; readonly subId: string }
  | { readonly type: 'fatal'; readonly kind: 'uncaughtException' | 'unhandledRejection'; readonly message: string; readonly stack?: string }
  | { readonly type: 'disposed' }
  | { readonly type: 'pong'; readonly seq: number }
```

---

## 4. Strict guidelines: Plugin vs. Widget classification and dormant DSH audit

### 4.1 The 4-gate qualification test for Control-Plane Plugins

Code belongs in a **Control-Plane Plugin** if and only if it passes **at least one** of Gates 1–4 and satisfies **all six** safety rules in §4.2:

1. **Multiplexed OS or network resource:** Owns a stateful native handle (FSEvents directory watcher, SQLite pool, persistent WebSocket/IMAP/SSH socket, PTY session table, local webhook listener) shared across widgets or impossible to serialize into widget JSON state.
2. **Secret and credential confinement:** Reads keychain secrets or OAuth tokens (`@deepseek-ai/dsh-credentials-local`) and executes authenticated operations on the Control Plane so untrusted widget Workers never receive raw credentials.
3. **Cross-widget domain state broker:** Maintains a single canonical cache or pub/sub topic (git repository index, calendar sync state, system media/telemetry feed) consumed by multiple widgets.
4. **Widget-independent lifecycle:** Runs background syncs or scheduled wakes that must persist when individual widgets are hidden, reloaded, or replaced.

**Everything else MUST be a Widget (in a Worker isolate) or an outer-agent MCP tool call:**

- Any code that owns a floating `.tsx` window and per-slug `state` / `actions`.
- Any AI-generated or rapidly iterated code (`widget_spawn`, `widget_install`, `widget_reload`).
- Heavy JSON/CSV/diff/markdown parsing, chart data crunching, or single-purpose public REST polling for one view.
- Any module with zero other plugins or widgets consuming it as a service.

### 4.2 Six mandatory engineering rules for Control-Plane Plugins

1. **`<= 15 ms` synchronous turn budget:** Zero `fs.*Sync`, zero `child_process.*Sync`, and zero unbounded synchronous CPU work on the Control-Plane thread. Heavy indexing or CLI execution inside a plugin must run asynchronously via `@deepseek-ai/dsh-subprocess` or an internal helper worker.
2. **Structured-clone wire boundary & opaque handle IDs:** Every `PluginBridge` input, output, stream chunk, and topic payload must pass `structuredClone` validation. Never return raw sockets, streams, or class instances; return branded opaque IDs (`WatcherId`, `TerminalId`) tracked per `callerSlug` and auto-disposed when that caller Worker exits.
3. **Reconnectable state recovery:** One-way notifications do not replay across a Worker restart ([packages/api/remotes/README.md](../../../packages/api/remotes/README.md)). Every stateful topic must emit an opening baseline on `subscribe()` or pair an invalidation signal with an idempotent snapshot query.
4. **Mandatory `AbortSignal` and call timeout:** Every `BridgedMethodSpec` honors `ctx.signal` and enforces a bounded `timeoutMs` (default `10_000 ms`). Terminating a hung widget Worker immediately aborts its in-flight plugin calls.
5. **Guarded `Context` (no shared-provider sabotage):** Control-Plane plugins receive a `Context` proxy restricting `ctx.get()` to declared `inject` names and throwing if plugin code invokes `.dispose()` on shared host providers (`storageDomain`, `webServer`, `hmr`, `pluginManager`), closing the hazard demonstrated in `plugins_spike.hmr`.
6. **`5 s` `ctx.effect()` teardown SLA:** Every watcher, socket, timer, and child process registers cleanup on `ctx.effect()` and settles within `5,000 ms` on plugin disable or reload.

### 4.3 Readiness audit of dormant DSH packages (`packages/*`)

The repository retains 403 workspace packages from DSH (`head.why`). Before authoring new Control-Plane plugins, use this verified dependency audit:

| DSH package | Capability | Coupling status | How to use in deepWidgets |
| --- | --- | --- | --- |
| `@deepseek-ai/dsh-storage-sqlite` | SQLite transactional KV backend | **Ready as-is** (`dsh-storage` + `cordis` + `schemastery` only) | Already backs host `storageDomain`; safe for plugin persistence domains. |
| `@deepseek-ai/dsh-credentials` + `dsh-credentials-local` | OS keychain / local secret storage | **Ready as-is** (no `Agent` / `Session` deps) | Use on Control Plane to hold API keys/OAuth tokens behind bridged plugins. |
| `@deepseek-ai/dsh-attachment-local` | Content-addressed binary blob store | **Ready as-is** (storage/FS only) | Store > `256 KB` images/files on Control Plane and pass `AttachmentId` across `MessagePort`. |
| `@deepseek-ai/dsh-subprocess` | Managed child processes & tree kill | **Ready as-is** (standalone lifecycle) | Use inside Control-Plane plugins that shell out to `git`, `gh`, or local CLIs. |
| `@deepseek-ai/dsh-open-in-app` & `dsh-directory-picker-native` | OS app handoff & native folder picker | **Ready as-is** (desktop/host seam) | Safe for `main` operator flows (e.g., picking a plugin bundle folder in Path 2). |
| `@deepseek-ai/dsh-terminal` | Persistent PTY sessions | **Needs thin adapter** (`peerDependencies` require `dsh-agent` & `dsh-session`) | Do not enable row directly in `cordis.patch.yml`; wrap PTY backend in a session-free plugin keyed by `callerSlug`. |
| `@deepseek-ai/dsh-mcp-client` | Outbound MCP client connections | **Needs thin adapter** (`peerDependencies` require `dsh-llm`, `dsh-tools`, `dsh-system-prompt`) | Wrap `@modelcontextprotocol/client` directly in a dedicated plugin rather than enabling DSH's `ctx.tools` graph. |
| `@deepseek-ai/dsh-lsp`, `dsh-schedule`, `dsh-jobs` | LSP lifecycle, cron, background jobs | **Needs thin adapter** (coupled to DSH workspace/session follow-ups) | Build lightweight `timer` + `storageDomain` schedulers or thin wrappers when needed. |
| `packages/core/*`, `compaction`, `subagent`, `preset` | DSH conversational agent loop | **Keep disabled** | External MCP clients (Cursor, Claude Code, Codex) already supply the outer reasoning loop. |

---

## 5. Evolution from Path 1 to Path 2 (operator-managed plugins)

### 5.1 Why Path 1 ships first

Path 1 delivers 100% of the host-stability, latency-isolation, and capability-confinement wins immediately without blocking on plugin marketplace UI or third-party bundle packaging:

- Agent widgets move out of the Master Cordis thread into per-slug `Worker` isolates (`~8–14 MB` idle RSS, `~25–60 ms` cold boot, `128 MB` heap ceiling).
- `@deepwidgets/plugin-bridge` ships on Master Cordis, and initial Control-Plane plugins are curated workspace packages enabled in `cordis.patch.yml`.
- `widget_install` and `widget_guide` already read active plugin `.d.ts` paths and summaries dynamically from `ctx.pluginBridge.descriptors()`.

### 5.2 How Path 2 unlocks operator-managed Control-Plane plugins

Path 2 keeps autonomous MCP `plugin_install` **off the agent surface** and puts Control-Plane plugin lifecycle strictly under **explicit operator control in `main`**:

1. **Operator-only control surface:** `installPlugin`, `setPluginEnabled`, `removePlugin`, and `listPlugins` run exclusively via `WidgetRecordsService.asHost(...)` actions inside `@deepwidgets/widget-main` (`dsh-app://w-main.widget`, where `/api/widgets/main/*` rejects every other widget origin with `403`).
2. **Plugin bundle manifest (`package.json`):**
   ```json
   {
     "name": "@scope/deepwidgets-plugin-git",
     "version": "0.1.0",
     "type": "module",
     "main": "./dist/index.js",
     "deepwidgets": {
       "kind": "plugin",
       "service": "git",
       "types": "./dist/bridge.d.ts",
       "summary": "Repository status, branch, and working-tree diff watcher",
       "inject": ["pluginBridge", "storageDomain", "subprocess"]
     }
   }
   ```
3. **Capability review before activation:** `main` classifies `deepwidgets.inject` before calling `ctx.pluginManager.installBundle(...)`:
   - *Standard:* `pluginBridge`, `storageDomain`, `timer`.
   - *Elevated (explicit warning badge in `main`):* `credentials`, `subprocess`, `webServer`.
   - *Refused unconditionally:* `loader`, `hmr`, `pluginManager`, `configEditor`, `settings` (services capable of disabling host management, per `plugins_spike.inject`).
4. **Hardened Control-Plane HMR (`plugins_spike.hmr` fixes):** Plugin unload enforces a `5,000 ms` disposer deadline, `updateBundle` rolls back to the prior version if the new `apply()` throws, and a Control-Plane event-loop lag monitor attributes sustained loop stalls during plugin initialization.
5. **Graceful `waiting-plugin` transitions via Cordis `inject`:** When an operator turns a plugin off in `main`, Master Cordis unloads the proxy fibers of widgets injecting that service. Those widgets transition cleanly to `waiting-plugin` (retaining stored state and window placement without counting as a crash or quarantine) and resume `live` automatically when the plugin is turned back on.

---

## 6. Build requirements, packaging constraints, and phased PR plan

### 6.1 Toolchain, Electron ASAR, and formal verification requirements

1. **Artifact compilation (`build:artifacts`):** `@deepwidgets/plugin-bridge` and `@deepwidgets/widgets`'s `worker-entry.ts` compile to plain ESM `.js` + `.d.ts` under `lib/` via `tsc`. Worker threads launch compiled `lib/worker-entry.js` directly with zero runtime `tsx` hook.
2. **Electron `asarUnpack` (`scripts/deepwidgets-packages.mjs`):** Building on `packaged_app` ([docs/specs/packaged-app.md](../../specs/packaged-app.md)), which already unpacks the gate toolchain and `@deepwidgets/kit` Core `.d.ts` files into `app.asar.unpacked`, extend [scripts/deepwidgets-packages.mjs](../../../scripts/deepwidgets-packages.mjs) to unpack `@deepwidgets/widgets/lib/worker-entry.js`, `@deepwidgets/plugin-bridge`, and bridged plugin `.d.ts` files so `new Worker(fileUrl)` and `widget_install`'s `tsc` gate resolve real filesystem paths inside `deepWidgets.app`.
3. **Worker ESM import allowlist (`node:module` `register()`):** Inside `worker-entry.js`, install a small Node ESM resolve hook restricting widget server imports to `@deepwidgets/widgets`, `zod`, Node safe built-ins (or configured subset), and files inside the widget's own bundle root — blocking arbitrary `@deepseek-ai/*` or `electron` imports at runtime, not just via static regex lint.
4. **Retire `@sentry/node-native-stacktrace` for widgets:** Removing widget reliance on native thread stack inspection eliminates the Electron ABI gap in [deepwidgets/widgets/src/watchdog.ts](../../../deepwidgets/widgets/src/watchdog.ts). Per-worker ping/pong (`2,000 ms` interval, `6,000 ms` unresponsive deadline -> `worker.terminate()`) plus per-call `timeoutMs` works identically on macOS, Linux, and Windows under both CLI Node and Electron.
5. **TLA+ state models (`.claude/skills/widget-state-models`):** Any PR modifying `deepwidgets/widgets/src/index.ts`, `isolation.ts`, `watchdog.ts`, or `deepwidgets/mcp/src/creation.ts` must update the TLA+ specs and replay harnesses (`tools/widgets-action-replay.mjs`, `tools/widgets-install-replay.mjs`, `tools/widgets-crash-replay.mjs`):
   - `ActionContract`: prove late `state.write` messages from an expired `callId` cannot mutate committed state after `408 timeout`.
   - `ReplaceContract`: model `Worker B` standby registration, atomic port swap between queued calls, and `Worker A` termination.
   - `CrashContract`: model per-worker deterministic blame across sync and post-`await` hangs plus the non-quarantine `waiting-plugin` state.

### 6.2 Eight-unit PR breakdown

| Unit | Scope | Deliverable | Primary verification gates |
| --- | --- | --- | --- |
| **P1.1** | `deepwidgets/plugin-bridge` (new), `cordis.patch.yml` | `PluginBridgeService` registry, `structuredClone` boundary check, `callerSlug` abort/subscription tracking, dynamic `.d.ts` & summary manifest | Unit tests: register/dispose via `ctx.effect()`, clone validation, abort propagation on caller exit |
| **P1.2** | `deepwidgets/widgets` (`worker-supervisor.ts`, `worker-entry.ts`) | Per-slug `Worker` supervisor (`128 MB` cap, `2 s / 6 s` heartbeat, ESM resolve fence), Worker mini-Cordis (`timer` + `PluginBridge` proxies), Control-Plane `callId` write fencing | Fault-injection suite: sync `while(true)`, post-`await` `while(true)`, `execFileSync` hang, `200 MB` OOM -> only offending slug quarantined; sibling widget `< 15 ms` p99. A start that never settles -> the sibling installs, reloads, turns off, and removes as usual, and the next host start is ready |
| **P1.3** | `deepwidgets/widgets`, `deepwidgets/mcp` (`creation.ts`, `types-template.ts`, `testrun-child.ts`) | Mount agent widgets as Master Cordis proxy fibers (`ctx.plugin(...)`) backed by `WorkerSupervisor`; stitch `widget.d.ts` and `widget_guide` dynamically from `PluginBridge` | `widgets-runtime.mjs`, `widgets-mcp.mjs`, `widgets-create.mjs`, `widgets-row-toggle.mjs`, `DSH_SMOKE_WIDGET=sample` |
| **P1.4** | `deepwidgets/widgets/src/watchdog.ts`, `isolation.ts`, TLA+ models, first built-in bridged plugin | Retire host `SIGKILL` widget watchdog; add non-lethal Control-Plane `monitorEventLoopDelay` sensor; update TLA+ specs & replay scripts; ship 1 curated reference plugin on `PluginBridge` | `widgets-action-replay.mjs`, `widgets-install-replay.mjs`, `widgets-crash-replay.mjs`, `DSH_SMOKE_HOST_RESTART=watchdog`, `DSH_SMOKE_HOST_RESTART=blame` |
| **P2.1** | `packages/boot/hmr` (or wrapper), `deepwidgets/plugin-bridge` | Control-Plane plugin safety guards: `5 s` disposer timeout on unload, `updateBundle` rollback on failed `apply()`, guarded `Context` blocking shared-provider `.dispose()` | Fault-injection tests reproducing every `plugins_spike.hmr` hazard (hanging disposer, `webServer`/`storageDomain` dispose attempt, throwing reload) |
| **P2.2** | `deepwidgets/plugins` (new) | `deepwidgets.plugin` manifest validator, `inject` tier classifier (standard / elevated / refused), operator-only `install` / `enable` / `disable` / `remove` / `list` service | Host integration tests: install bridged plugin, verify `PluginBridge` registration, refuse forbidden `inject` (`loader`, `hmr`, `pluginManager`) |
| **P2.3** | `deepwidgets/widgets`, `deepwidgets/mcp` | Widget `export const plugins = [...]` declaration mapped to proxy fiber `inject`; `waiting-plugin` status when required plugin is off; live `tsc` / `widget_guide` refresh | Runtime & TLA+ tests: toggle plugin off -> dependent widget enters `waiting-plugin` without crash record; toggle on -> auto-resumes `live` |
| **P2.4** | `deepwidgets/widget-main`, `deepwidgets/shell` | `Plugins` tab in `main` menu-bar panel: folder/tarball picker, `inject` capability badge review, dependent-widget list, on/off switch, remove; confirm zero MCP `plugin_*` install tools | `tools/widgets-main.mjs` + `DSH_SMOKE_MAIN=1` end-to-end operator plugin lifecycle check |
