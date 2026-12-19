/** Optional peer: live adapter loads `@composio/core` dynamically when present. */
declare module '@composio/core' {
  export class Composio {
    constructor(config: { apiKey: string, allowTracking?: boolean })
    create(userId: string, options?: { toolkits?: string[] }): Promise<{
      authorize(toolkit: string): Promise<{
        redirectUrl?: string | null
        waitForConnection(timeoutMs?: number): Promise<{ id: string, status?: string }>
      }>
      execute(tool: string, args: Record<string, unknown>): Promise<{
        resultType?: string
        successful?: boolean
        data?: unknown
        error?: string
      }>
    }>
  }
}
