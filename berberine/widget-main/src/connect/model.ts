export const CHAT_APP_IDS = ['claude-desktop', 'claude-code', 'cursor', 'vscode', 'codex', 'hermes', 'gemini-cli', 'zed', 'windsurf', 'lm-studio'] as const
export type ChatAppId = typeof CHAT_APP_IDS[number]

export interface RunResult {
  code: number | null
  output: string
  error?: string
}

export interface ConnectEnv {
  home: string
  appRoots: readonly string[]
  path: string
  codexHome?: string | undefined
  hermesHome?: string | undefined
  claudeConfigDir?: string | undefined
  entryName?: string | undefined
  run: (file: string, args: readonly string[]) => Promise<RunResult>
}

export type ConnectErrorCode = 'config-unreadable' | 'cli-not-found' | 'cli-failed' | 'write-failed'

export type ConnectOutcome =
  | { ok: true }
  | { ok: false, code: ConnectErrorCode, message: string, command?: string }

export interface AppPrograms {
  bundles: readonly string[]
  clis: readonly string[]
}

export interface AfterAdd {
  afterAdd: string
  noRestart?: true
  noCall?: string
}

export interface ChatAppWriter extends AfterAdd {
  id: ChatAppId
  name: string
  configFile: string
  programs: AppPrograms
  savePlace: () => string
  detect: () => Promise<boolean>
  state: () => Promise<boolean>
  command: () => Promise<string | undefined>
  preview: (adapterPath: string) => string
  add: (adapterPath: string) => Promise<ConnectOutcome>
  remove: () => Promise<ConnectOutcome>
  missing?: () => string | undefined
}

export const ANY_SAVE_PLACE = 'Save them in the place that each new chat of yours reads.'

export const ENTRY_NAME = 'berberine'

export const OLD_ENTRY_NAME = 'deepwidgets' // name-check: old-name
