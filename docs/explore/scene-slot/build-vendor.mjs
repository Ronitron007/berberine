/**
 * Bundles threejs-lang for the widget: `page/vendor/scene.js` (the renderer with three.js) and `src/vendor/` (the parser,
 * the catalog, and the guide). The source is a checkout of jaibhasin/openui at 02a8fbee. The npm packages come from
 * WORK/node_modules (esbuild, three 0.187.0, zod 4.6.6).
 *
 *     OPENUI_SRC=<checkout> WORK=<folder> node build-vendor.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = resolve(process.env.OPENUI_SRC, 'packages')
const WORK = resolve(process.env.WORK)
export const esbuild = createRequire(join(WORK, 'x.js'))('esbuild')

/** The parser of lang-core sends usage events to PostHog when it runs in Node. This stub sends none. */
const NO_TELEMETRY = `export const prepareParserParseTelemetry = () => undefined
export const captureParserParseResult = () => undefined
export const captureParserParseException = () => undefined
export const recordSystemPromptGeneration = () => undefined`

export const openui = {
  name: 'openui',
  setup(build) {
    build.onResolve({ filter: /telemetry\/runtime$/ }, () => ({ path: 'telemetry', namespace: 'stub' }))
    build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: NO_TELEMETRY }))
    build.onResolve({ filter: /\?raw$/ }, (a) => ({ path: join(a.resolveDir, a.path.slice(0, -4)), namespace: 'raw' }))
    build.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }))
    // The page gate refuses a promise with no await and no catch. The query manager starts its fetches this way.
    build.onLoad({ filter: /runtime\/queryManager\.ts$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8').replace(/^(\s+executeFetch\(.*\));$/gm, '$1.catch(() => {});'), loader: 'ts' }))
    // threejs-lang adds its canvas to the body. In a widget the body is behind an opaque layer, so the page names a place.
    build.onLoad({ filter: /gpu\/sharedRenderer\.ts$/ }, (a) => ({ contents: readFileSync(a.path, 'utf8').replace('document.body.appendChild(gpu.canvas)', "(document.querySelector('[data-scene-canvas]') ?? document.body).appendChild(gpu.canvas)"), loader: 'ts' }))
    build.onResolve({ filter: /^@openuidev\/lang-core$/ }, () => ({ path: join(SRC, 'lang-core/src/index.ts') }))
    build.onResolve({ filter: /^@openuidev\/lang-core\/runtime$/ }, () => ({ path: join(SRC, 'lang-core/src/runtime/runtime.ts') }))
    build.onResolve({ filter: /^threejs-lang$/ }, () => ({ path: join(SRC, 'threejs-lang/src/index.ts') }))
  },
}

export const base = { bundle: true, format: 'esm', target: 'es2022', nodePaths: [join(WORK, 'node_modules')], plugins: [openui], logLevel: 'warning', legalComments: 'inline' }

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const banner = (what) => ({ js: `/* ${what}, bundled from jaibhasin/openui 02a8fbee by build-vendor.mjs. MIT. */` })
  const entry = (contents) => ({ stdin: { contents, resolveDir: HERE } })
  const pageOut = join(HERE, 'widget/page/vendor'), hostOut = join(HERE, 'widget/src/vendor'), tmp = join(WORK, 'tmp')
  for (const dir of [pageOut, hostOut, tmp]) mkdirSync(dir, { recursive: true })
  await Promise.all([
    esbuild.build({ ...base, ...entry(`export { createRenderer, threeLibrary } from 'threejs-lang'`), platform: 'browser', minify: true, banner: banner('threejs-lang with three.js r187'), outfile: join(pageOut, 'scene.js') }),
    esbuild.build({ ...base, ...entry(`export { createParser, mergeStatements } from '@openuidev/lang-core'`), platform: 'neutral', mainFields: ['module', 'main'], minify: true, banner: banner('The parser of @openuidev/lang-core 1.3'), outfile: join(hostOut, 'lang.js') }),
    esbuild.build({ ...base, ...entry(`export { threeLibrary, scenePromptLibrary, promptOptions } from 'threejs-lang'`), platform: 'node', outfile: join(tmp, 'catalog.mjs') }),
  ])
  const { threeLibrary, scenePromptLibrary, promptOptions } = await import(pathToFileURL(join(tmp, 'catalog.mjs')).href)
  writeFileSync(join(hostOut, 'catalog.js'), `/* Written by build-vendor.mjs. */\nexport const ROOT = ${JSON.stringify(threeLibrary.root)}\nexport const SCHEMA = JSON.parse(${JSON.stringify(JSON.stringify(threeLibrary.toJSONSchema()))})\nexport const GUIDE = ${JSON.stringify(scenePromptLibrary.prompt(promptOptions))}\n`)
  console.log(readFileSync(join(pageOut, 'scene.js')).length, 'bytes page;', readFileSync(join(hostOut, 'lang.js')).length, 'bytes parser;', readFileSync(join(hostOut, 'catalog.js')).length, 'bytes catalog; root', threeLibrary.root)
}
