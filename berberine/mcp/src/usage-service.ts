import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { Service } from '@deepseek-ai/cordis'
import type { Context } from '@deepseek-ai/cordis'
import type { UsageSender } from './usage-sender.ts'

export class UsageService extends Service {
  constructor(ctx: Context, private readonly sender: UsageSender) {
    super(ctx, 'usage')
    ctx.effect(() => () => sender.stop(), 'mcp: the sender of the usage data')
  }

  view(): ReturnType<UsageSender['view']> { return this.sender.view() }

  lastSent(): ReturnType<UsageSender['lastSent']> { return this.sender.lastSent() }

  noticeShown(): ReturnType<UsageSender['noticeShown']> { return this.sender.noticeShown() }

  noticeRead(): ReturnType<UsageSender['noticeRead']> { return this.sender.noticeRead() }

  setOn(on: boolean): ReturnType<UsageSender['setOn']> { return this.sender.setOn(on) }
}

export async function macosVersion(logger: Pick<Context['logger'], 'warn'>): Promise<number> {
  if (process.platform !== 'darwin') return 0
  try {
    const { stdout } = await promisify(execFile)('/usr/bin/sw_vers', ['-productVersion'])
    return Number.parseInt(stdout, 10) || 0
  } catch (error) {
    logger.warn('mcp: the version of macOS is unknown', error)
    return 0
  }
}

export function takeLastCrash(env: NodeJS.ProcessEnv): 'widget' | 'other' | undefined {
  const { BERBERINE_LAST_CRASH: crash } = env
  Reflect.deleteProperty(env, 'BERBERINE_LAST_CRASH')
  return crash === 'widget' || crash === 'other' ? crash : undefined
}
