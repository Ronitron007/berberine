# Adversarial review of the control-plane plugins and worker widgets brief `worker_review`

1 December 2026

This review attacks [control-plane-plugins-and-worker-widgets.md](control-plane-plugins-and-worker-widgets.md) at commit `c6eb49e471`. The review calls that file the brief.

Three reviewers did the work. Two fresh Opus reviewers read the code with no view of each other. The lead ran spikes on the runtime that starts the host: Electron 44.7.0 as Node 24.21.0.

Each finding has a label. "Ran" means that a script proved it. "Read" means that a file states it. "Inferred" means that no run proved it.

The scripts and their raw output were in a session scratchpad. The system cleared that folder before this file went into git. The numbers below are the recorded results. A new run must make them again.

## Verdict `worker_review.verdict`

The brief has one sound core. The parts around that core do not hold.

| Part of the brief | Verdict |
|---|---|
| One Worker for each agent widget, with state on the host | Sound as a reliability tool for cooperative code. The write path needs a new design. |
| Confinement of a Worker (fence, memory cap, blast radius, secrets) | Does not hold. A Worker is not a sandbox. |
| Control-Plane plugin tier (guard, inject tiers, sync budget) | Does not hold. Code in the same realm has full host power. |
| `PluginBridge` contract from day one | Builds again what `dsh-api-gateway` has. No real plugin exists to shape it. |
| The brief as a settled direction | Reverses three recorded decisions with no recorded decision of the operator. |

## What holds `worker_review.holds`

| Claim of the brief | Result | Label |
|---|---|---|
| A sync loop, a loop after `await`, `Atomics.wait`, and regex backtracking stop fast | `terminate()` takes 1 to 3 ms | Ran |
| A JS heap over the cap stops only the Worker | `ERR_WORKER_OUT_OF_MEMORY`, host alive | Ran |
| 8 to 14 MB and 25 to 60 ms for each Worker | 8.7 MB and 41 ms with Cordis and zod | Ran |
| The diagnosis of the watchdog, the blame slot, and safe mode | True in the code. A sync timer loop is worse than stated, because a timer callback never holds the slot. | Read `watchdog.ts:74-87`, `deepwidgets-crash-policy.ts:12-14` |
| A disabled plugin unloads each dependent fiber, and an enabled plugin applies it again | True | Ran on Cordis |

## The brief as a record `worker_review.record`

| Finding | Evidence | Label |
|---|---|---|
| `record.reverses_decisions` | `widget.one_kind` says "no tiers of widgets, for isolation or for any other purpose". `widget.isolation` says each widget "runs in the host with full Cordis". `widget.dev_gates` says "No dev host and no dev worker". `plugins_spike.direction` says "Agents can write their own Cordis plugins". The brief reverses all four. | Read `where-we-stand.md:65-68`, `plugins-spike.md:7` |
| `record.no_decision` | [Ronitron007/deepWidgets#191](https://github.com/Ronitron007/deepWidgets/pull/191) merged the brief with 0 reviews and 0 comments. `decision-history.md:89` says advanced authoring needs its own design. | Ran `gh pr view 191`. Read. |
| `record.head_states_unbuilt` | `head.what` on `main` describes Worker isolates and `PluginBridge` in the present tense. No code file has `pluginBridge`. Section 5.1 says that `widget_install` "already" reads `ctx.pluginBridge.descriptors()`. | Ran `git grep`. Read. |
| `record.wrong_names` | The brief names things that do not exist: the tool `widget_spawn`, the file `types-template.ts`, the table `programs`, the answer `408 timeout` (the code gives 504), the field `run.aborted`. | Read `index.ts:172,469,955` |
| `record.no_incident` | The six failure modes come from code reading. The docs record one dated incident: on 2026-11-02 the watchdog stopped a healthy host that stalled 2061 ms with no widget call. Workers do not address a host stall. | Read `widget-fv.md:85`. Ran `grep`. |
| `record.unsourced_numbers` | No source for: the 100 to 1,900 ms stalls, the 15 ms budget, the 50 ms terminate, the 250 ms cancel, the 1 ms reads, the 15 ms p99, the 10,000 ms default, the 256 KB limit, each "100%". | Read |
| `record.evidence_misuse` | The leak numbers (19 to 76 ticks, 44 MB) come from a test plugin that leaks on purpose. They apply equally to an in-thread Control-Plane plugin. A 5 s disposer limit already closes the `removeBundle` wedge (`isolation.ts:424-444`). Unit P2.1 lists that limit as new work. | Read |
| `record.audit_table_errors` | Section 4.3 says "verified". `storageDomain` runs on `storage-json`, not SQLite. `dsh-credentials-local` is a plain YAML file, not a keychain. `dsh-attachment-local` needs native `sharp`. `dsh-schedule` has 13 peers. Two package names do not exist. | Read `rows.host.txt:23`, `credentials-local/src/index.ts:2`, each `package.json` |

## Worker confinement `worker_review.worker`

| Finding | Evidence | Label |
|---|---|---|
| `worker.terminate_syscall` | `terminate()` did not stop a Worker in `execFileSync('sleep')` or in `readFileSync` of a FIFO after 6000 ms. The thread stays. Unit P1.2 lists this case as a gate. | Ran |
| `worker.fence_bypass` | The resolve hook blocks `import('node:child_process')`. `process.getBuiltinModule('node:child_process')` runs a subprocess. `process.binding('fs')` works. The same holds for `module.registerHooks`. | Ran |
| `worker.host_kill` | A Worker calls `process.kill(process.pid, 'SIGKILL')` and the host ends. | Ran |
| `worker.external_memory` | A Worker under the 128 MB cap allocated 10 Buffers of 100 MB. Host RSS went from 58 MB to 691 MB. | Ran |
| `worker.threadpool` | A Worker queued 24 `crypto.pbkdf2` calls. A host `fs.promises.readFile` went from 1 ms to 2973 ms. All threads of the process share one libuv pool of 4. | Ran |
| `worker.secrets_readable` | `$DSH_HOME/.credentials.yaml` is a plain file with mode 0600. A Worker reads files through the fence bypass. Thus the gate "secret and credential confinement" is false. | Read the file header. Inferred from `worker.fence_bypass`. |
| `worker.capability_dilemma` | The brief allows "Node safe built-ins (or configured subset)" and does not define them. With a tight list, each useful widget waits for a plugin. With a loose list, the Worker confines nothing. | Inferred |
| `worker.no_process_comparison` | The brief compares a Worker only with `node:vm`. A child process costs 56 MB and 336 ms, and SIGKILL always stops it. The test gate already runs widget code in a child process. | Ran. Read `creation.ts:43`. |

## The message protocol `worker_review.protocol`

| Finding | Evidence | Label |
|---|---|---|
| `protocol.lost_updates` | Today the reducer runs at the commit slot on the newest state. In the brief, the Worker sends a full `nextState` that it built from an old snapshot. The host sends no state change back. A replay of the sample timer with host writes kept 48 of 11,900 adds. | Read `index.ts:1340-1347`. Ran a replay. |
| `protocol.ack_direction` | `state.write.ack` is in `WorkerToHostMessage`. The host has no message for a commit, a refusal, or a timeout. `w.update` cannot answer with the new state. | Read section 3.2 |
| `protocol.two_writers_on_replace` | During a replace, Worker B starts its timers from its `init` snapshot while Worker A is live. Both write. | Read |
| `protocol.registered_gaps` | `registered` has no `timeoutMs` for each action, no `program`, no `catalog`, and no `window`. The host parses zod args before the queue, and the idempotency hash uses the parsed args. JSON Schema cannot give the same result. | Read `index.ts:1269,1473-1486,1862` |
| `protocol.timeout_respawn` | Today a handler that times out continues, and the host refuses only its writes. In the brief, a timeout with no ack stops the Worker. That ends the timers and the open queries of the widget. | Read `index.ts:1414-1418` |
| `protocol.queries_block` | "Non-blocking reads" is true only for the state GET. A query action runs in the Worker and waits behind a busy handler. | Read |
| `protocol.state_copy` | The protocol copies the full state on each call and on each write. A state of 1.2 MB costs 4.8 ms for each copy on the host thread. One `nextState` of 12 MB stalled the host loop 138 ms. | Ran |
| `protocol.models_assume_one_thread` | The `ActionContract` model assumes that the commit and the run timer share a thread. The brief says that it "preserves and strengthens every formal property" before a model of the split exists. | Read `index.ts:1345` |
| `protocol.author_losses` | A widget loses a live `w.state`, the answer of `w.update`, a write to another slug (`index.ts:1368`), and `ctx.logger`. | Read |

## Loader rows `worker_review.rows`

The brief mounts each widget with `ctx.plugin` and skips the Loader row. These mechanisms depend on the row (read):

- Install persistence through `installBundle` and the patch file (`creation.ts:563-602,1110`).

- Turn off and Turn on through `setPluginEnabled` (`widget-main/src/index.ts:446-456`).

- Replace through `committed.json`, the standby, and the second package name (`index.ts:1743-1842`).

- Quarantine by row id and file hash (`isolation.ts:330-371`).

- The agent-row gate and safe mode (`gate.ts`).

- The blame store of the `asHost` guard (`index.ts:804-808`).

These checks exercise them: `widgets-row-toggle`, `widgets-blame`, `widgets-crash-replay`, `widgets-hmr-guards`, `widgets-install-replay`, `widgets-main`, `widgets-seed-refresh`, and two `DSH_SMOKE_HOST_RESTART` modes. The brief names no replacement for persistence or for Turn off.

## Control-Plane plugins `worker_review.control_plane`

| Finding | Evidence | Label |
|---|---|---|
| `control_plane.guard_escapes` | A guard built as the brief describes blocks `ctx.get('credentials')`. Plugin code still reads the secret through `ctx.reflect.get`, `ctx.root.get`, and `ctx.fiber.parent.get`. It forged the `storageDomain` read of another plugin. It ended the provider with the same call that the spike used. | Ran on Cordis |
| `control_plane.tiers_are_labels` | `main` sorts a plugin by the `inject` field that the plugin writes. A plugin that omits the field keeps full access. `storageDomain` is in the Standard tier, and its dispose breaks each widget. | Inferred from the guard run. Read `plugins-spike.md:59,107`. |
| `control_plane.no_watchdog` | Unit P1.4 retires the SIGKILL watchdog for a `monitorEventLoopDelay` sensor. That sensor runs on the loop that it measures. A sync loop in a plugin or in `main` then hangs the host with no restart. | Inferred |
| `control_plane.risk_inverted` | The four gates put watchers, sockets, PTY tables, secrets, and background sync on the unguarded thread. A Worker then guards reducers and JSON work. The code most likely to hang or leak gets the least protection. | Inferred |
| `control_plane.honor_rules` | The clone check and the bridge timeout have a mechanism. The 15 ms budget, the abort rule, the baseline rule, and the handle cleanup depend on the author. Agents write these plugins. The operator approves a badge, not the code. | Read |
| `control_plane.reload_blast` | A plugin reload stops and starts each dependent Worker. A provider that throws after it provides leaves dependents pending with no error. A disposer gets no reason, so `waiting-plugin` looks the same as a removal. | Ran on Cordis |
| `control_plane.bridge_gap` | A plugin that only calls `pluginBridge.register` provides no Cordis service `git`. A fiber with `inject: ['git']` then stays pending. The brief does not say that the bridge provides each service. | Ran on Cordis |
| `control_plane.rebuilds_gateway` | `dsh-api-gateway` already resolves services at runtime. It has streams, abort, journal streams with gap repair, and reconnect. Only the Client assembly of `remotes` is static. The real gap is a `MessagePort` carrier. | Read `gateway/README.md:27-66`, `remotes/README.md:86-88` |
| `control_plane.speculative_contract` | The brief fixes streams, topics, mirrors, and credit backpressure before one real plugin exists. Its own protocol already has a direction error. | Inferred |
| `control_plane.mcp_not_weighed` | An MCP server is the existing out-of-process package for an OS capability. The brief lists `dsh-mcp-client` as one adapter row and does not compare it with a new plugin tier. | Read |

## What the Worker half needs to be sound `worker_review.conditions`

- The host starts each write as a turn at the head of the queue. The current state goes in, the next state comes back, and the host checks the rev.

- Each widget stays a Loader row.

- The host watchdog stays.

- The docs call a Worker a reliability tool. For code that the operator does not trust, a Worker is the wrong tool. `decision-history.md:32` already asks for limits that the OS enforces.

The place of this work in time is in the [performance roadmap](../perf/roadmap.md).
