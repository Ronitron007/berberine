/**
 * A writer that changes the config of a chat app through its own CLI (`connect.writers.cli`), for a chat app that
 * rewrites its own config. The writer reads the config only to learn the entry that is there now.
 * @module
 */
import { commandText, findOnPath, runCli } from './cli.ts'
import { adapterArgs, found } from './common.ts'
import type { ChatAppId, ChatAppWriter, ConnectEnv, ConnectOutcome } from './model.ts'

/** What one CLI writer needs. */
export interface CliWriterSpec {
  id: ChatAppId
  name: string
  afterAdd: string
  bundles: readonly string[]
  /** The CLI that changes the config. */
  cli: string
  addArgs: (adapterPath: string) => string[]
  removeArgs: readonly string[]
  /** The entry `deepwidgets` in the config now, or undefined when there is none or the config can not be read. */
  entry: () => Promise<Record<string, unknown> | undefined>
}

export function cliWriter(spec: CliWriterSpec, env: ConnectEnv): ChatAppWriter {
  const removeText = commandText(spec.cli, spec.removeArgs)
  /** True when the entry already starts this adapter for this chat app: an add then changes nothing. */
  const matches = (entry: Record<string, unknown>, adapterPath: string): boolean =>
    entry.command === adapterPath && JSON.stringify(entry.args) === JSON.stringify(adapterArgs(spec.id))
  return {
    id: spec.id,
    name: spec.name,
    afterAdd: spec.afterAdd,
    detect: () => Promise.resolve(found(env, spec.bundles, [spec.cli])),
    state: async () => (await spec.entry()) !== undefined,
    preview: (adapterPath) => commandText(spec.cli, spec.addArgs(adapterPath)),
    add: async (adapterPath): Promise<ConnectOutcome> => {
      const current = await spec.entry()
      if (current !== undefined && matches(current, adapterPath)) return { ok: true }
      const addText = commandText(spec.cli, spec.addArgs(adapterPath))
      if (findOnPath(spec.cli, env.path) === undefined) {
        const command = current === undefined ? addText : `${removeText} && ${addText}`
        return { ok: false, code: 'cli-not-found', message: `${spec.cli} is not on the PATH, so nothing was changed. Run this command: ${command}`, command }
      }
      // The CLI refuses a name that exists, so an entry for another path goes first.
      if (current !== undefined) {
        const removed = await runCli(spec.cli, spec.removeArgs, env.path, env.run)
        if (!removed.ok) return removed
      }
      const added = await runCli(spec.cli, spec.addArgs(adapterPath), env.path, env.run)
      if (!added.ok && current !== undefined) return { ...added, message: `${added.message}. The old entry was removed before this add.` }
      return added
    },
    remove: async (): Promise<ConnectOutcome> => {
      // The CLI is the authority: a config that can not be read now does not skip the removal.
      if (findOnPath(spec.cli, env.path) === undefined && (await spec.entry()) === undefined) return { ok: true }
      const removed = await runCli(spec.cli, spec.removeArgs, env.path, env.run)
      if (removed.ok) return removed
      // A CLI that refuses because the entry is not there: the result is what Disconnect asks for.
      if (removed.code === 'cli-failed' && (await spec.entry()) === undefined) return { ok: true }
      return removed
    },
  }
}
