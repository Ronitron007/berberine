import { readFile } from 'node:fs/promises'
import { z } from 'zod'

const releaseSchema = z.object({ version: z.string() })

export async function berberineVersion(logger: { warn: (message: string, error: unknown) => void }): Promise<string> {
  const fromDesktopApp = process.env.BERBERINE_VERSION
  if (fromDesktopApp !== undefined && fromDesktopApp !== '') return fromDesktopApp
  try {
    return releaseSchema.parse(JSON.parse(await readFile(new URL('../../release.json', import.meta.url), 'utf8'))).version
  } catch (error) {
    logger.warn('mcp: the version of berberine is unknown', error)
    return 'unknown'
  }
}
