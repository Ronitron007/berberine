export const MODES = ['system', 'light', 'dark'] as const
export type Mode = (typeof MODES)[number]

const DARK = '(prefers-color-scheme: dark)'
const LIGHT = '(prefers-color-scheme: light)'
const sources = new WeakMap<CSSMediaRule, string>()

function* mediaRules(rules: CSSRuleList): Generator<CSSMediaRule> {
  for (const rule of rules) {
    if (rule instanceof CSSMediaRule) yield rule
    if ('cssRules' in rule) yield* mediaRules(rule.cssRules as CSSRuleList)
  }
}

export function applyMode(mode: Mode): void {
  document.documentElement.style.colorScheme = mode === 'system' ? 'light dark' : mode
  for (const sheet of document.styleSheets) {
    for (const rule of mediaRules(sheet.cssRules)) {
      const source = sources.get(rule) ?? rule.media.mediaText
      if (source !== DARK && source !== LIGHT) continue
      sources.set(rule, source)
      const on = source === (mode === 'dark' ? DARK : LIGHT)
      rule.media.mediaText = mode === 'system' ? source : on ? 'all' : 'not all'
    }
  }
}
