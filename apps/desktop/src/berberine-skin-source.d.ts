declare module '*/berberine/shell/src/skin/default.json' {
  type Tokens = Readonly<Record<string, string>>
  const source: {
    readonly name: string
    readonly marks: readonly string[]
    readonly sheet: string
    readonly oldPage: { readonly lacks: string; readonly mark: string; readonly sheet: string }
    readonly light: Tokens
    readonly dark: Tokens
  }
  export default source
}
