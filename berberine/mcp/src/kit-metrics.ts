/**
 * The A/B log of kit matching (spec `kit_matching`, S11). One JSON line for each passing install and reload,
 * in `$DSH_HOME/berberine/kit-matching-metrics.jsonl`. The first `noteGuide` of an agent starts the run, and a
 * later guide keeps that start until a pass. The next guide after a pass starts a new clock. Each switch
 * change starts a new epoch on {@link observe}, and in-flight requests write only to their captured epoch so
 * stale completions never reset a newer run (`late_result`).
 * @module @berberine/mcp/kit-metrics
 */
import { appendFile } from 'node:fs/promises'

/** The two switches, both explicit, as one metrics line records them. */
export interface KitSwitches { askFirst: boolean, scanAtInstall: boolean }

/** Opaque handle identifying the switch epoch active when an `/mcp` request started. */
export interface MetricsRun { readonly epoch: number, readonly switches: KitSwitches | undefined }

/** One passing install or reload. `elapsedMs` and `attempts` come from the run, not from the caller. */
export interface KitMetricsPass {
  agentId: string
  slug: string
  action: 'install' | 'reload'
  switches: KitSwitches
  kitPartsImported: string[]
  rawControls: { count: number, kinds: string[] }
}

interface Runs {
  startedAt: Map<string, number>
  pendingInstalls: Map<string, number>
  attempts: Map<string, number>
  /** Agents whose latest pass has not yet been followed by a guide. */
  passed: Set<string>
}

const fresh = (): Runs => ({ startedAt: new Map(), pendingInstalls: new Map(), attempts: new Map(), passed: new Set() })
const attemptKey = (agentId: string, slug: string): string => `${agentId}\0${slug}`

function sameSwitches(a: KitSwitches | undefined, b: KitSwitches | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.askFirst === b.askFirst && a.scanAtInstall === b.scanAtInstall
}

/** The runs of one host. Only the current epoch stays strongly referenced; older epochs stay alive only via in-flight handles. */
export class KitMetricsTracker {
  private epoch = 0
  private observed = false
  private current: MetricsRun | undefined
  private readonly runs = new WeakMap<MetricsRun, Runs>()

  constructor(private readonly logFile: string, private readonly now: () => number = Date.now) {}

  /** Observe the current switches on request entry; allocate a new run epoch whenever they change. */
  observe(switches: KitSwitches | undefined): MetricsRun {
    if (!this.observed || this.current === undefined || !sameSwitches(this.current.switches, switches)) {
      this.observed = true
      this.epoch += 1
      this.current = { epoch: this.epoch, switches }
      this.runs.set(this.current, fresh())
    }
    return this.current
  }

  /** The first call for `agentId` after a reset or a pass sets the start. A later call in that run keeps it. */
  noteGuide(agentId: string, switches: KitSwitches, run?: MetricsRun): void {
    const runs = this.runsFor(switches, run)
    if (runs.passed.has(agentId) || !runs.startedAt.has(agentId)) {
      runs.passed.delete(agentId)
      runs.startedAt.set(agentId, this.now())
    }
  }

  /** A refused `widget_install`. The next passing install counts these, then clears them. */
  noteRefusedInstall(agentId: string, switches: KitSwitches, run?: MetricsRun): void {
    const runs = this.runsFor(switches, run)
    runs.pendingInstalls.set(agentId, (runs.pendingInstalls.get(agentId) ?? 0) + 1)
  }

  /** A refused `widget_reload` of one slug. The attempts of that slug go up by one. */
  noteRefusedReload(agentId: string, slug: string, switches: KitSwitches, run?: MetricsRun): void {
    this.bump(this.runsFor(switches, run), agentId, slug)
  }

  /**
   * Append one line in the request's captured epoch (`late_result`-safe). An install counts the refused installs
   * of the agent, plus one, and stores that on the slug. A reload continues the attempts of that slug.
   */
  async recordPass(pass: KitMetricsPass, run?: MetricsRun): Promise<void> {
    const runs = this.runsFor(pass.switches, run)
    if (!runs.startedAt.has(pass.agentId)) runs.startedAt.set(pass.agentId, this.now())
    const started = runs.startedAt.get(pass.agentId) ?? this.now()
    const attempts = pass.action === 'install' ? this.takeInstall(runs, pass.agentId, pass.slug) : this.bump(runs, pass.agentId, pass.slug)
    const line = {
      ts: new Date(this.now()).toISOString(),
      agentId: pass.agentId,
      slug: pass.slug,
      action: pass.action,
      switches: pass.switches,
      elapsedMs: this.now() - started,
      attempts,
      kitPartsImported: pass.kitPartsImported,
      rawControls: pass.rawControls,
    }
    await appendFile(this.logFile, `${JSON.stringify(line)}\n`)
    runs.passed.add(pass.agentId)
  }

  private runsFor(switches: KitSwitches, captured?: MetricsRun): Runs {
    const target = captured ?? this.observe(switches)
    let runs = this.runs.get(target)
    if (runs === undefined) {
      runs = fresh()
      this.runs.set(target, runs)
    }
    return runs
  }

  private takeInstall(runs: Runs, agentId: string, slug: string): number {
    const attempts = (runs.pendingInstalls.get(agentId) ?? 0) + 1
    runs.pendingInstalls.set(agentId, 0)
    runs.attempts.set(attemptKey(agentId, slug), attempts)
    return attempts
  }

  private bump(runs: Runs, agentId: string, slug: string): number {
    const key = attemptKey(agentId, slug)
    const attempts = (runs.attempts.get(key) ?? 0) + 1
    runs.attempts.set(key, attempts)
    return attempts
  }
}
