/**
 * Bundles threejs-lang for the seed widget `scene-slot`: `page/vendor/scene.js` (the renderer with three.js) and
 * `src/vendor/` (the parser, the catalog, and the guide). The source is a checkout of jaibhasin/openui at 02a8fbee. The
 * npm packages come from WORK/node_modules (esbuild 0.28.2, three 0.187.0, zod 4.6.6).
 *
 *     OPENUI_SRC=<checkout> WORK=<folder> node build-vendor.mjs
 *
 * OUT=widget writes the bundles of the spike in this folder.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SRC = resolve(process.env.OPENUI_SRC, 'packages')
const WORK = resolve(process.env.WORK)
const OUT = resolve(HERE, process.env.OUT ?? '../../../berberine/mcp/widget/seed/scene-slot')
export const esbuild = createRequire(join(WORK, 'x.js'))('esbuild')

/** The parser of lang-core sends usage events to PostHog when it runs in Node. This stub sends none. */
const NO_TELEMETRY = `export const prepareParserParseTelemetry = () => undefined
export const captureParserParseResult = () => undefined
export const captureParserParseException = () => undefined
export const recordSystemPromptGeneration = () => undefined`

const swap = (text, pairs) => pairs.reduce((now, [from, to]) => {
  if (now.split(from).length !== 2) throw new Error(`the source changed, this text is not there one time: ${from}`)
  return now.replace(from, () => to)
}, text)

/**
 * A name of the language stands for its whole formula, so a drawing that uses a value in many places worked it out each
 * time. In one pass over the drawing, a formula with no loop variable has one value: work it out once. The same change
 * keeps the loop variable of an inner @Each when an outer @Each has the same name.
 */
const ONE_PASS = `
const freeOf = new WeakMap<object, ReadonlySet<string>>();
const NONE: ReadonlySet<string> = new Set();
let known: WeakMap<object, unknown> | null = null;

const loopName = (node: ASTNode): string | null => {
  if (node.k !== "Comp" || node.name !== "Each" || node.args.length < 3) return null;
  const name = node.args[1]!;
  return name.k === "Ref" ? name.n : name.k === "Str" ? name.v : null;
};

function joined(parts: unknown[]): ReadonlySet<string> {
  let all = NONE;
  for (const part of parts) {
    const names = freeNames(part);
    if (names.size > 0) all = all.size === 0 ? names : new Set([...all, ...names]);
  }
  return all;
}

function freeNames(node: unknown): ReadonlySet<string> {
  if (node === null || typeof node !== "object") return NONE;
  const had = freeOf.get(node);
  if (had) return had;
  const ast = node as ASTNode;
  const loop = isASTNode(node) ? loopName(ast) : null;
  let names: ReadonlySet<string>;
  if (loop !== null && ast.k === "Comp") {
    const inner = new Set(freeNames(ast.args[2]));
    inner.delete(loop);
    names = new Set([...freeNames(ast.args[0]), ...inner]);
  } else if (isASTNode(node) && ast.k === "Ref") names = new Set([ast.n]);
  else names = joined(Array.isArray(node) ? node : Object.values(node));
  freeOf.set(node, names);
  return names;
}

const isPlain = (value: unknown): boolean =>
  Array.isArray(value) ? value.every(isPlain) : value === null || typeof value !== "object";

export function onePass<R>(run: () => R): R {
  const before = known;
  known = new WeakMap();
  try {
    return run();
  } finally {
    known = before;
  }
}

const WORKED_OUT = new Set(["BinOp", "UnaryOp", "Ternary", "Index", "Member", "Arr", "Comp"]);

export function evaluate(node: ASTNode, context: EvaluationContext, schemaCtx?: SchemaContext): unknown {
  if (known === null || context.extraScope || !WORKED_OUT.has(node.k) || freeNames(node).size > 0) return evaluateNode(node, context, schemaCtx);
  if (known.has(node)) return known.get(node);
  const value = evaluateNode(node, context, schemaCtx);
  if (isPlain(value)) known.set(node, value);
  return value;
}
`

const evaluator = (text) => swap(text, [
  ['export function evaluate(\n', 'function evaluateNode(\n'],
  ['function substituteRef(node: ASTNode, varName: string, value: unknown): ASTNode {\n', 'function substituteRef(node: ASTNode, varName: string, value: unknown): ASTNode {\n  if (!freeNames(node).has(varName)) return node;\n'],
  ['      const sub = (a: ASTNode) => substituteRef(a, varName, value);\n', '      const sub = (a: ASTNode) => substituteRef(a, varName, value);\n      if (loopName(node) === varName) return { ...node, args: [sub(node.args[0]!), ...node.args.slice(1)] };\n'],
]) + ONE_PASS

const evaluateTree = (text) => swap(text, [
  ['import { evaluate, type EvaluationContext', 'import { evaluate, onePass, type EvaluationContext'],
  ['export function evaluateRoot(', 'function rootOf('],
]) + '\nexport const evaluateRoot: typeof rootOf = (result, evalCtx) => onePass(() => rootOf(result, evalCtx));\n'

/**
 * A tag stays inside the picture: a left or right tag moves in by its width, and a row above or below that is too wide
 * gives tags to the other row. Each tag keeps room for its height, and its place starts at the dot as it is drawn, so it
 * holds when the frames stop before the dot comes to rest. The last label of the drawing goes first, whatever the angle, so no tag jumps when the view turns. While the whole drawing turns, the dot stays on the middle of its part: the box around a
 * turning part grows and shrinks, so its faces are off the part.
 * The tag of a part with mirrored copies points at the first copy: the middle of all copies is often empty air.
 */
const label = (text) => swap(text, [
  ['function anchorOf(target: THREE.Object3D, camera: THREE.Camera)', 'function anchorOf(target: THREE.Object3D, camera: THREE.Camera, turned: boolean)'],
  ['  const box = measureParts(target, false);\n', `  const twins = target.children.filter((one) => one.visible && one.name.endsWith("-mirror"));
  for (const twin of twins) twin.visible = false;
  const box = measureParts(target, false);
  for (const twin of twins) twin.visible = true;
`],
  ['  if (spinsWithTarget(target)) return centre;', '  if (turned || spinsWithTarget(target)) return centre;'],
  ['anchorOf(target, camera);', 'anchorOf(target, camera, figure.root.rotation.y !== 0);'],
  ['    const tagX =\n', '    const widest = Math.max(0, ...list.map((p) => tagWidth(p.inst)));\n    const tagX =\n'],
  ['Math.max(EDGE_PX, minX - SIDE_MARGIN_PX)', 'Math.max(EDGE_PX + widest, minX - SIDE_MARGIN_PX)'],
  ['Math.min(w - EDGE_PX, maxX + SIDE_MARGIN_PX)', 'Math.min(w - EDGE_PX - widest, maxX + SIDE_MARGIN_PX)'],
  ['const { anchor, ax, ay } = smoothLayoutPoint(inst, rawAnchor, rawScreen.x, rawScreen.y);', `const { anchor } = smoothLayoutPoint(inst, rawAnchor, rawScreen.x, rawScreen.y);
    const { x: ax, y: ay } = toScreen(anchor, camera, w, h);`],
  ['    const overflow = list.length ? list[list.length - 1]!.y - (h - EDGE_PX) : 0;\n    if (overflow > 0) for (const p of list) p.y = Math.max(EDGE_PX, p.y - overflow);\n', `    const edge = EDGE_PX + tallest(list) / 2;
    const overflow = list.length ? list.at(-1)!.y - (h - edge) : 0;
    if (overflow > 0) for (const p of list) p.y -= overflow;
    const underflow = list.length ? edge - list[0]!.y : 0;
    if (underflow > 0) for (const p of list) p.y += underflow;
`],
  ['Math.max(EDGE_PX + FONT_PX, minY - SIDE_MARGIN_PX)', 'Math.max(EDGE_PX + tallest(list), minY - SIDE_MARGIN_PX)'],
  ['Math.min(h - EDGE_PX - FONT_PX, maxY + SIDE_MARGIN_PX)', 'Math.min(h - EDGE_PX - tallest(list), maxY + SIDE_MARGIN_PX)'],
  ['/** Draw one label:', `const tallest = (list: { inst: LabelInstance }[]) => Math.max(0, ...list.map((p) => p.inst.tag.offsetHeight || FONT_PX * 1.75));

/** Draw one label:`],
  ['  // Above and below: one row', `  const rowWidth = (list: Placed[]) => list.reduce((sum, p) => sum + tagWidth(p.inst) + TAG_GAP_PX, -TAG_GAP_PX);
  const room = w - 2 * EDGE_PX;
  for (const [from, to] of [[sides.above, sides.below], [sides.below, sides.above]] as const) {
    while (from.length > 1 && rowWidth(from) > room && rowWidth([...to, from.at(-1)!]) <= room) to.push(from.pop()!);
  }

  // Above and below: one row`],
])

export const openui = {
  name: 'openui',
  setup(build) {
    build.onLoad({ filter: /runtime\/evaluator\.ts$/ }, (a) => ({ contents: evaluator(readFileSync(a.path, 'utf8')), loader: 'ts' }))
    build.onLoad({ filter: /runtime\/evaluate-tree\.ts$/ }, (a) => ({ contents: evaluateTree(readFileSync(a.path, 'utf8')), loader: 'ts' }))
    build.onLoad({ filter: /callouts\/Label\.ts$/ }, (a) => ({ contents: label(readFileSync(a.path, 'utf8')), loader: 'ts' }))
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
  const pageOut = join(OUT, 'page/vendor'), hostOut = join(OUT, 'src/vendor'), tmp = join(WORK, 'tmp')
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
