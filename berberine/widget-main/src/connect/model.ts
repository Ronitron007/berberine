/**
 * The writers of the Connect step (`connect.writers` of `docs/specs/connect.md`): the types that each writer shares.
 * @module
 */

/**
 * The ID of each named agent (`connect.writers`, then `first_run.agents.named`), in the order of the spec tables. The
 * adapter gets it as `--app <id>`.
 */
export const CHAT_APP_IDS = ['claude-desktop', 'claude-code', 'cursor', 'vscode', 'codex', 'hermes', 'gemini-cli', 'zed', 'windsurf', 'lm-studio'] as const
export type ChatAppId = typeof CHAT_APP_IDS[number]

/** The result of one command that a CLI writer runs. */
export interface RunResult {
  /** The exit code, or null when the command did not end by itself (a signal or the time limit). */
  code: number | null
  /** The standard output and standard error, in one text. */
  output: string
  /** Set when the command did not start, or the time limit stopped it. */
  error?: string
}

/** Where a writer looks, and how it runs a CLI. A test replaces each part. */
export interface ConnectEnv {
  /** The home folder of the operator. */
  home: string
  /** The folders that can hold app bundles. */
  appRoots: readonly string[]
  /** The value of `PATH` that a CLI writer searches. */
  path: string
  /** `CODEX_HOME`: the folder of `config.toml`. Unset means `~/.codex`, as for Codex. */
  codexHome?: string | undefined
  /** `HERMES_HOME`: the folder of `config.yaml`. Unset means `~/.hermes`, as for Hermes. */
  hermesHome?: string | undefined
  /** `CLAUDE_CONFIG_DIR`: the folder of `.claude.json`. Unset means the home folder, as for Claude Code. */
  claudeConfigDir?: string | undefined
  /** The name of the entry in each config. Unset means {@link ENTRY_NAME}; the rename migration reads the old entry. */
  entryName?: string | undefined
  /** Run a command with no shell. The default gives it 30 s. */
  run: (file: string, args: readonly string[]) => Promise<RunResult>
}

/**
 * Why an add or a removal changed nothing:
 * - `config-unreadable`: the config file does not parse.
 * - `cli-not-found`: the CLI of the chat app is not on the `PATH`; `command` is the exact command to run.
 * - `cli-failed`: the CLI exited with an error.
 * - `write-failed`: the file system refused a read or a write of the config.
 */
export type ConnectErrorCode = 'config-unreadable' | 'cli-not-found' | 'cli-failed' | 'write-failed'

export type ConnectOutcome =
  | { ok: true }
  | { ok: false, code: ConnectErrorCode, message: string, command?: string }

/** One chat app: find it, read its state, and add or remove the entry `berberine`. */
export interface ChatAppWriter {
  id: ChatAppId
  name: string
  /** What the chat app needs after the add, such as a restart (`connect.writers`). */
  afterAdd: string
  /** True when the app bundle or the CLI of the chat app is on this computer. */
  detect: () => Promise<boolean>
  /** True when the config of the chat app has the entry `berberine` and the entry is not off. It changes nothing. */
  state: () => Promise<boolean>
  /** The command of the entry `berberine` now, or undefined when there is no such entry. It changes nothing. */
  command: () => Promise<string | undefined>
  /** The exact entry that `add` writes, or the exact command that it runs. */
  preview: (adapterPath: string) => string
  add: (adapterPath: string) => Promise<ConnectOutcome>
  remove: () => Promise<ConnectOutcome>
  /**
   * The program that `add` needs and that this computer does not have now, such as the CLI `codex`, else undefined. The
   * page reads it before Connect, so a chat app whose bundle is found but whose CLI is missing never looks ready
   * (first_run.connect.prereq). It changes nothing.
   */
  missing?: () => string | undefined
}

/** The name of the entry in each config (`connect.entry`). */
export const ENTRY_NAME = 'berberine'

/** The name of the entry before the rename (`rename.migration`). */
export const OLD_ENTRY_NAME = 'deepwidgets' // name-check: old-name
