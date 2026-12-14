import { describe, expect, it } from 'vitest'
import { BERBERINE_PRODUCT_NAME } from '../src/berberine-brand.ts'
import { resolveDesktopLocale } from '../src/locale.ts'

const LOCALES = ['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt', 'it'] as const

describe('berberine product name in the shell text (rename.places.display)', () => {
  it.each(LOCALES)('%s has no message with the DSH product name', (locale) => {
    const { messages } = resolveDesktopLocale(locale)
    expect(Object.entries(messages).filter(([, message]) => /DeepSeek Harness|\bDSH\b/u.test(message))).toEqual([])
  })

  it.each(LOCALES)('%s names berberine in the quit box, the About item, and the menu items', (locale) => {
    const { messages } = resolveDesktopLocale(locale)
    for (const key of ['quitTitle', 'aboutProduct', 'quitApplication', 'openApplication', 'hideApplication'] as const) {
      expect(messages[key], key).toContain(BERBERINE_PRODUCT_NAME)
    }
  })
})
