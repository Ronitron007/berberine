import { homedir } from 'node:os'
import { join } from 'node:path'

export const cacheFolder = (): string => process.env.BERBERINE_GUIDELINES_CACHE ?? join(homedir(), '.cache', 'berberine-guidelines')
