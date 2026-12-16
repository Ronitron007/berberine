/**
 * The skin of a widget follows macOS through `prefers-color-scheme`, with no class to set. The skin switch of Storybook
 * thus changes the media rules of the loaded sheets: a rule for dark applies always, or never.
 */
export type Skin = 'system' | 'light' | 'dark'

const DARK = '(prefers-color-scheme: dark)'
const LIGHT = '(prefers-color-scheme: light)'
const sources = new WeakMap<CSSMediaRule, string>()

function* mediaRules(rules: CSSRuleList): Generator<CSSMediaRule> {
  for (const rule of rules) {
    if (rule instanceof CSSMediaRule) yield rule
    if ('cssRules' in rule) yield* mediaRules(rule.cssRules as CSSRuleList)
  }
}

export function applySkin(skin: Skin): void {
  document.documentElement.style.colorScheme = skin === 'system' ? 'light dark' : skin
  for (const sheet of document.styleSheets) {
    for (const rule of mediaRules(sheet.cssRules)) {
      const source = sources.get(rule) ?? rule.media.mediaText
      if (source !== DARK && source !== LIGHT) continue
      sources.set(rule, source)
      const on = source === (skin === 'dark' ? DARK : LIGHT)
      rule.media.mediaText = skin === 'system' ? source : on ? 'all' : 'not all'
    }
  }
}
