/** Distribution platform and CPU for deepWidgets closure inspection. */
export interface DeepwidgetsTarget {
  readonly platform: string
  readonly arch: string
}

/**
 * Find every package directory that `electron-builder` must unpack into `app.asar.unpacked`.
 * @param staging - Materialized `dsh` runtime directory (`buildPaths.dsh`).
 * @param target - Distribution platform and CPU.
 * @returns Sorted absolute package directories inside `staging`.
 */
export function deepwidgetsPackageDirectories(
  staging: string,
  target: DeepwidgetsTarget,
): Promise<string[]>

/**
 * Return the set of package names whose `.d.[cm]?ts` files must be retained in `dsh/node_modules`
 * for the widget `lint`, `page-types`, and `kit` typecheck gates.
 * @param staging - Installed production Node project (`BUILD_ROOT` or `buildPaths.dsh`).
 * @param target - Distribution platform and CPU.
 * @returns Set of package names whose `.d.ts` files must be kept.
 */
export function deepwidgetsTypePackageNames(
  staging: string,
  target: DeepwidgetsTarget,
): Promise<Set<string>>
