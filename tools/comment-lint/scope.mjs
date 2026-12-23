const CHECKED_FILE = /\.(?:[cm]?[jt]s|[jt]sx|css)$/u

const IN_SCOPE = [
  /^berberine\//u,
  /^tools\//u,
  /^apps\/desktop\/(?:[^/]+\/)*berberine-[^/]+$/u,
  /^apps\/desktop\/src\/preload-widget-bar\.ts$/u,
]

const EXCLUDED = [
  /^berberine\/shell\/src\/berberine-tokens\.css$/u,
  /^berberine\/mcp\/widget\/widget\.d\.ts$/u,
  /^berberine\/mcp\/widget\/template\//u,
  /^berberine\/mcp\/widget\/seed\/[^/]+\/page\/(?:index\.html|main\.tsx|styles\.css)$/u,
]

export const isChecked = (path) =>
  CHECKED_FILE.test(path) && IN_SCOPE.some((pattern) => pattern.test(path)) && !EXCLUDED.some((pattern) => pattern.test(path))
