/** The product name that the shell shows (spec `rename.places.display`). */

/** Name of the product in each text that a person sees. The operator chose the lowercase form (`rename.decisions`). */
export const BERBERINE_PRODUCT_NAME = 'berberine'

/**
 * Product names of DeepSeek Harness in the upstream dictionaries: the full name, and the short name `DSH` as a word.
 * The `dsh` CLI keeps its name (`rename.keep`).
 */
const UPSTREAM_PRODUCT_NAME = /DeepSeek Harness|\bDSH\b/gu

/**
 * Put the berberine name in each message of each dictionary, at module load (`rename.boundary`). The upstream
 * dictionaries in `locale.ts` keep their lines, so a sync does not conflict on them, and each importer of a
 * dictionary, also a direct import of `en`, gets the berberine text.
 * @param dictionaries - The exported dictionaries of `locale.ts`. Each one changes in place.
 */
export function brandDesktopDictionaries(dictionaries: Readonly<Record<string, Readonly<Record<string, string>>>>): void {
  for (const messages of Object.values(dictionaries)) {
    const writable = messages as Record<string, string>
    for (const [key, message] of Object.entries(writable)) writable[key] = message.replaceAll(UPSTREAM_PRODUCT_NAME, BERBERINE_PRODUCT_NAME)
  }
}
