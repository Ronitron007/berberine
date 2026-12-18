/**
 * The A/B log of kit matching (spec `kit_matching`, S11). One JSON line for each passing install and reload,
 * in `$DSH_HOME/berberine/kit-matching-metrics.jsonl`. The first `noteGuide` of an agent starts the run, and a
 * later guide keeps that start until a pass. The next guide after a pass starts a new clock. A change of the
 * switches clears every run. The caller skips this when the
 * switches are absent, and it catches a failed `recordPass` so the install still passes.
 * @module @berberine/mcp/kit-metrics
 */
import { appendFile } from 'node:fs/promises'

/** The two switches, both explicit, as one metrics line records them. */
export interface KitSwitches { askFirst: boolean, scanAtInstall: boolean }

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

/** The runs of one host. The maps live on the instance, and a new host starts with none. */
export class KitMetricsTracker {
  private switches: KitSwitches | undefined
  private runs: Runs = fresh()

  constructor(private readonly logFile: string, private readonly now: () => number = Date.now) {}

  /** The first call for `agentId` after a reset or a pass sets the start. A later call in that run keeps it. */
  noteGuide(agentId: string, switches: KitSwitches): void {
    this.align(switches)
    if (this.runs.passed.has(agentId) || !this.runs.startedAt.has(agentId)) {
      this.runs.passed.delete(agentId)
      this.runs.startedAt.set(agentId, this.now())
    }
  }

  /** A refused `widget_install`. The next passing install counts these, then clears them. */
  noteRefusedInstall(agentId: string, switches: KitSwitches): void {
    this.align(switches)
    this.runs.pendingInstalls.set(agentId, (this.runs.pendingInstalls.get(agentId) ?? 0) + 1)
  }

  /** A refused `widget_reload` of one slug. The attempts of that slug go up by one. */
  noteRefusedReload(agentId: string, slug: string, switches: KitSwitches): void {
    this.align(switches)
    this.bump(agentId, slug)
  }

  /**
   * Append one line. An install counts the refused installs of the agent, plus one, and stores that on the slug.
   * A reload continues the attempts of that slug. A log path that cannot be written rejects, and writes nothing else.
   */
  async recordPass(pass: KitMetricsPass): Promise<void> {
    this.align(pass.switches)
    if (!this.runs.startedAt.has(pass.agentId)) this.runs.startedAt.set(pass.agentId, this.now())
    const started = this.runs.startedAt.get(pass.agentId) ?? this.now()
    const attempts = pass.action === 'install' ? this.takeInstall(pass.agentId, pass.slug) : this.bump(pass.agentId, pass.slug)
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
    this.runs.passed.add(pass.agentId)
  }

  /** A change of either switch drops every start, refusal, and attempt. The same switches do nothing. */
  private align(switches: KitSwitches): void {
    const prev = this.switches
    if (prev !== undefined && (prev.askFirst !== switches.askFirst || prev.scanAtInstall !== switches.scanAtInstall)) this.runs = fresh()
    this.switches = switches
  }

  /** The attempts of a passing install: the refused installs of the agent, plus this one. The refusals then clear. */
  private takeInstall(agentId: string, slug: string): number {
    const attempts = (this.runs.pendingInstalls.get(agentId) ?? 0) + 1
    this.runs.pendingInstalls.set(agentId, 0)
    this.runs.attempts.set(attemptKey(agentId, slug), attempts)
    return attempts
  }

  /** The attempts of a slug, plus one. */
  private bump(agentId: string, slug: string): number {
    const key = attemptKey(agentId, slug)
    const attempts = (this.runs.attempts.get(key) ?? 0) + 1
    this.runs.attempts.set(key, attempts)
    return attempts
  }
}
