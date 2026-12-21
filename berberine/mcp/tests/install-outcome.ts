import type { InstallOutcome } from '../src/creation.ts'

/** A successful install with every page gate enabled. */
export function makeOutcome(slug: string): InstallOutcome {
  return {
    slug,
    replaced: false,
    application: 'applied',
    programUpdated: false,
    gates: [
      { gate: 'compile', ok: true, ms: 1, diagnostics: [], warnings: [] },
      { gate: 'lint', ok: true, ms: 1, diagnostics: [], warnings: [] },
      { gate: 'test', ok: true, ms: 1, diagnostics: [], warnings: [] },
      { gate: 'page-files', ok: true, ms: 1, diagnostics: [], warnings: [] },
      { gate: 'page-types', ok: true, ms: 1, diagnostics: [], warnings: [] },
      { gate: 'page-build', ok: true, ms: 1, diagnostics: [], warnings: [] },
      { gate: 'page-render', ok: true, ms: 1, diagnostics: [], warnings: [] },
    ],
    warnings: [],
  }
}
