import { appendFile } from 'node:fs/promises'

export interface KitSwitches { askFirst: boolean, scanAtInstall: boolean }

export interface MetricsRun { readonly epoch: number, readonly switches: KitSwitches | undefined }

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
  passed: Set<string>
}

const fresh = (): Runs => ({ startedAt: new Map(), pendingInstalls: new Map(), attempts: new Map(), passed: new Set() })
const attemptKey = (agentId: string, slug: string): string => `${agentId}\0${slug}`

function sameSwitches(a: KitSwitches | undefined, b: KitSwitches | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return a.askFirst === b.askFirst && a.scanAtInstall === b.scanAtInstall
}

export class KitMetricsTracker {
  private epoch = 0
  private observed = false
  private current: MetricsRun | undefined
  private readonly runs = new WeakMap<MetricsRun, Runs>()

  constructor(private readonly logFile: string, private readonly now: () => number = Date.now) {}

  observe(switches: KitSwitches | undefined): MetricsRun {
    if (!this.observed || this.current === undefined || !sameSwitches(this.current.switches, switches)) {
      this.observed = true
      this.epoch += 1
      this.current = { epoch: this.epoch, switches }
      this.runs.set(this.current, fresh())
    }
    return this.current
  }

  noteGuide(agentId: string, switches: KitSwitches, run?: MetricsRun): void {
    const runs = this.runsFor(switches, run)
    if (runs.passed.has(agentId) || !runs.startedAt.has(agentId)) {
      runs.passed.delete(agentId)
      runs.startedAt.set(agentId, this.now())
    }
  }

  noteRefusedInstall(agentId: string, switches: KitSwitches, run?: MetricsRun): void {
    const runs = this.runsFor(switches, run)
    runs.pendingInstalls.set(agentId, (runs.pendingInstalls.get(agentId) ?? 0) + 1)
  }

  noteRefusedReload(agentId: string, slug: string, switches: KitSwitches, run?: MetricsRun): void {
    this.bump(this.runsFor(switches, run), agentId, slug)
  }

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
