export const BERBERINE_PRODUCT_NAME = 'berberine'

const UPSTREAM_PRODUCT_NAME = /DeepSeek Harness|\bDSH\b/gu

export function brandDesktopDictionaries(dictionaries: Readonly<Record<string, Readonly<Record<string, string>>>>): void {
  for (const messages of Object.values(dictionaries)) {
    const writable = messages as Record<string, string>
    for (const [key, message] of Object.entries(writable)) writable[key] = message.replaceAll(UPSTREAM_PRODUCT_NAME, BERBERINE_PRODUCT_NAME)
  }
}
