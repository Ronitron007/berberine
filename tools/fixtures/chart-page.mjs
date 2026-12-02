/**
 * A chart page for the checks of the unit react19.move (spec `react19`, `kit.folder`): tools/kit-charts.mjs and
 * tools/react-copies.mjs. The page renders a `recharts` bar chart whose children are React 19 fragments. A fragment
 * holds the two series, and a fragment in the first series holds its Cell children. `recharts` finds the Cells with
 * `isFragment` of the package react-is, so the fill of each bar shows if `recharts` got a react-is of React 19. With an
 * older react-is, `recharts` 3 gives the Cells no fill, and `recharts` 2 draws no bar.
 *
 * - `writeChartPage(dir, extras)` writes `page/index.html` and `page/main.tsx` in `dir`. The page also imports each name
 *   of `extras`, such as `prop-types`.
 * - `stageWith(staging, dir, folders)` copies `dir/page` to `<staging>/page`, next to a `node_modules` folder with links to
 *   the core and to the extras of `folders`, as the gate page-build stages a page (`kit.gates`). It links no react-is.
 * - `buildStaged(root, staging, outDir, plugins)` builds the staging copy with `buildPage` of page-build-child.js, the
 *   Vite config of the gate page-build, and the extra Vite `plugins`.
 * - `renderedFills(outDir)` runs the built script in jsdom and gives the fill of each bar, in the order of the page.
 */
import { cpSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
/** The URL path of the built page. */
const BASE = '/widget/chart-check/'

/** The fill of each bar when `recharts` finds the Cells in the fragment: the two Cells, then the second series. */
export const CHART_FILLS = ['#111111', '#222222', '#999999', '#999999']

/** Write the chart page in `dir/page`. Each name of `extras` is imported, so the page uses that extra too. */
export function writeChartPage(dir, extras = []) {
  const page = join(dir, 'page')
  mkdirSync(page, { recursive: true })
  writeFileSync(join(page, 'index.html'), '<!doctype html>\n<html>\n  <head><meta charset="utf-8" /><title>chart</title></head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/main.tsx"></script>\n  </body>\n</html>\n')
  const imports = extras.map((name, index) => `import * as extra${String(index)} from '${name}'`).join('\n')
  writeFileSync(join(page, 'main.tsx'), `import { createRoot } from 'react-dom/client'
import { Bar, BarChart, Cell, XAxis } from 'recharts'
${imports}

// The extras stay in the page, so the build holds them too.
;(window as unknown as { chartExtras: unknown[] }).chartExtras = [${extras.map((_, index) => `extra${String(index)}`).join(', ')}]

const DATA = [{ name: 'a', value: 3, other: 1 }, { name: 'b', value: 5, other: 2 }]
const CELL_FILLS = ['#111111', '#222222']

function Chart() {
  return (
    <BarChart width={400} height={300} data={DATA}>
      <XAxis dataKey="name" />
      <>
        <Bar dataKey="value" isAnimationActive={false}>
          <>{CELL_FILLS.map((fill) => <Cell key={fill} fill={fill} />)}</>
        </Bar>
        <Bar dataKey="other" fill="#999999" isAnimationActive={false} />
      </>
    </BarChart>
  )
}

createRoot(document.getElementById('root') as HTMLElement).render(<Chart />)
`)
  return page
}

/** Copy `dir/page` to `<staging>/page`, with links to the core and the extras of `folders` in `<staging>/node_modules`. */
export function stageWith(staging, dir, folders) {
  cpSync(join(dir, 'page'), join(staging, 'page'), { recursive: true })
  for (const [name, folder] of Object.entries({ ...folders.extras, ...folders.core })) {
    const link = join(staging, 'node_modules', name)
    mkdirSync(dirname(link), { recursive: true })
    symlinkSync(realpathSync(folder), link, 'dir')
  }
  mkdirSync(join(staging, 'env'), { recursive: true })
}

/**
 * Build `<staging>/page` into `outDir` with `buildPage` of the built page-build-child.js of `root`, the config of the
 * gate page-build, and the extra Vite `plugins`. The fences only give warnings, so empty lists of allowed imports do not
 * change the build.
 */
export async function buildStaged(root, staging, outDir, plugins = []) {
  const { buildPage, newFindings } = await import(pathToFileURL(join(root, 'deepwidgets/mcp/lib/page-build-child.js')).href)
  await buildPage({
    root: join(staging, 'page'),
    modules: join(staging, 'node_modules'),
    outDir,
    base: BASE,
    emptyDir: join(staging, 'env'),
    cacheDir: join(staging, 'vite-cache'),
    allowed: [],
    allowedPrefixes: [],
  }, newFindings(), new Set(), plugins)
}

/** The globals of a window that React DOM and recharts read. */
const WINDOW_GLOBALS = ['window', 'document', 'navigator', 'location', 'HTMLElement', 'SVGElement', 'Element', 'Node', 'Text',
  'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver']

/** Run the built page of `outDir` in jsdom, and give the fill of each bar after the page settles. */
export async function renderedFills(outDir) {
  const html = readFileSync(join(outDir, 'index.html'), 'utf8')
  const src = /<script type="module"[^>]*src="([^"]+)"/.exec(html)?.[1]
  if (src === undefined || !src.startsWith(BASE)) throw new Error(`the built page has no module script under ${BASE}: ${html}`)
  const { JSDOM } = createRequire(join(ROOT, 'package.json'))('jsdom')
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' })
  for (const key of WINDOW_GLOBALS) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value: dom.window[key] })
  await import(`${pathToFileURL(join(outDir, src.slice(BASE.length))).href}?render=${String(Date.now())}`)
  const read = () => [...dom.window.document.querySelectorAll('.recharts-bar-rectangle .recharts-rectangle')].map((node) => node.getAttribute('fill'))
  // React renders and runs the effects of recharts in tasks of its scheduler. Wait until the bars stay the same.
  let last = JSON.stringify(read())
  for (let stable = 0, waited = 0; stable < 4 && waited < 5000; waited += 100) {
    await new Promise((resolve) => setTimeout(resolve, 100))
    const now = JSON.stringify(read())
    stable = now === last ? stable + 1 : 0
    last = now
  }
  return JSON.parse(last)
}
