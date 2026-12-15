/**
 * The type of the skin source of the shell, `berberine/shell/src/skins.json`, for `berberine-skin.ts`. tsc does not
 * read the JSON file: it lies outside the `rootDir` of this project. The build of Electron main resolves the import to
 * the file and puts its values in the bundle (`tsdown.config.ts`).
 */
declare module '*/berberine/shell/src/skins.json' {
  /** The value of each skin token for each skin. */
  const source: Readonly<Record<'light' | 'dark', Readonly<Record<string, string>>>>
  export default source
}
