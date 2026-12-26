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
 * gives tags to the other row. The last label of the drawing goes first, whatever the angle, so no tag jumps when the view turns. While the whole drawing turns, the dot stays on the middle of its part: the box around a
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
  ['const { anchor, ax, ay } = smoothLayoutPoint(inst, rawAnchor, rawScreen.x, rawScreen.y);', `const from = inst.smoothAnchor?.clone();
    const { anchor } = smoothLayoutPoint(inst, rawAnchor, rawScreen.x, rawScreen.y);
    const { x: ax, y: ay } = toScreen(anchor, camera, w, h);
    const arrived = Math.hypot(ax - rawScreen.x, ay - rawScreen.y) <= ARRIVED_PX;
    if (!arrived && !from?.equals(anchor)) inst.ctx.loop.invalidate();`],
  ['    const overflow = list.length ? list[list.length - 1]!.y - (h - EDGE_PX) : 0;\n    if (overflow > 0) for (const p of list) p.y = Math.max(EDGE_PX, p.y - overflow);\n', `    const height = tallest(list);
    keepInside(list, list.map(() => height), gap - height, h);
`],
  [`    if (list.length) {
      const right = list.at(-1)!.y + widths.at(-1)! / 2 - (w - EDGE_PX);
      if (right > 0) for (const p of list) p.y -= right;
      const left = EDGE_PX - (list[0]!.y - widths[0]! / 2);
      if (left > 0) for (const p of list) p.y += left;
    }
`, '    keepInside(list, widths, TAG_GAP_PX, w);\n'],
  ['Math.max(EDGE_PX + FONT_PX, minY - SIDE_MARGIN_PX)', 'Math.max(EDGE_PX + tallest(list), minY - SIDE_MARGIN_PX)'],
  ['Math.min(h - EDGE_PX - FONT_PX, maxY + SIDE_MARGIN_PX)', 'Math.min(h - EDGE_PX - tallest(list), maxY + SIDE_MARGIN_PX)'],
  ['/** Draw one label:', `const ARRIVED_PX = 0.5;

const tallest = (list: { inst: LabelInstance }[]) => Math.max(0, ...list.map((p) => p.inst.tag.offsetHeight || FONT_PX * 1.75));

function keepInside(list: { y: number }[], sizes: number[], space: number, end: number): void {
  const apart = (i: number) => (sizes[i - 1]! + sizes[i]!) / 2 + space;
  const last = list.length - 1;
  for (let i = last; i >= 0; i--) list[i]!.y = Math.min(list[i]!.y, i === last ? end - EDGE_PX - sizes[i]! / 2 : list[i + 1]!.y - apart(i + 1));
  for (let i = 0; i <= last; i++) list[i]!.y = Math.max(list[i]!.y, i === 0 ? EDGE_PX + sizes[i]! / 2 : list[i - 1]!.y + apart(i));
}

/** Draw one label:`],
  ['  inst.el.hidden = !show;\n', '  if (!show) inst.el.hidden = true;\n'],
  ['  if (inst.ctx.figure) layoutLabels(inst.ctx.figure);\n', ''],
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

const ACTIONS = `## Action — what a click does

A click runs one step, or the steps of Action([...]) in order. onClick of a part takes the same steps as a Button. An action can have a name: \`go = Action([...])\`, then \`Button("Go", go)\`.
- @Set($variable, value) — Set a $variable to a value
- @Reset($variable, ...) — Set each $variable back to its declared default

\`\`\`
root = Stack([fig, controls])
$open = false
$turn = 0
fig = Figure("<What it is>", [base, lid], {spin: $turn})
base = Box([2, 1, 2], [0, 0, 0], "steel")
lid = Box([2, 0.1, 2], [0, $open ? 1.4 : 0.55, 0], "copper", {}, @Set($open, !$open))
controls = Stack([Button("Open and turn", Action([@Set($open, true), @Set($turn, 1)])), Button("Start again", @Reset($open, $turn))], "row")
\`\`\`

`

const same = (text) => text

const SECTIONS = {
  '': (text) => swap(text, [['Your ENTIRE response must be valid openui-lang code — no markdown fences, no commentary outside the code.', 'The text that you send in draw and edit is only openui-lang code — no markdown fences, no commentary.']]),
  'Syntax Rules': (text) => swap(text, [
    ['`SomeComp([children], "row", "l")` NOT `SomeComp([children], direction: "row", gap: "l")`', '`Stack([a, b], "row")` NOT `Stack([a, b], direction: "row")`'],
    ['Undeclared $variables are auto-created with null default.', 'draw refuses a $variable that is not declared and is no port.'],
    ['`query.field`', '`row.field`'],
  ]),
  'Component Signatures': (text) => swap(sharedOptions(text), [['### Forms and controls', '### Controls'], ['See the Action section for available steps (@ToAssistant, @OpenUrl, @Set, @Reset).', 'The steps are @Set and @Reset.']]),
  'Built-in Functions': (text) => swap(text, [
    ['`@Count(@Filter(data.rows, "field", "==", "val"))` for KPIs/chart values, `@Round(@Avg(data.rows.score), 1)`, `@Each(data.rows, "item", Comp(item.field))` for per-item rendering.', '`@Count(@Filter(rows, "h", ">", 1))`, `@Round(@Avg(rows.h), 1)`, `@Each(rows, "row", Box(row.size, row.at))` for one part per row.'],
    ['`data.rows.field` extracts a field from every row → use with @Sum, @Avg, charts, tables.', '`rows.h` extracts the field h from every row → use with @Sum, @Avg.'],
    ['`list = @Each(rows, "t", Comp(t.name))`', '`list = @Each(rows, "t", Sphere(t.r))`'],
    ['`item = Comp(t.name)`', '`item = Sphere(t.r)`'],
  ]),
  'Action — Button Behavior': () => ACTIONS,
  'Hoisting & Streaming (CRITICAL)': same,
  'Examples': (text) => text.replaceAll(/height: \d+, /g, '').replaceAll('$explode', '$apart').replace('Slider("explode"', 'Slider("apart"'),
  'Important Rules': () => '',
  'Final Verification': (text) => swap(text, [
    [' (options: {height: 520} to {height: 580})', ''],
    ['optional follow-up Buttons (@ToAssistant)', 'optional Buttons (@Set, @Reset)'],
  ]),
}

const SHAPES = ['Box', 'Cyl', 'Sphere', 'Torus', 'Plane', 'Tube', 'Lathe', 'Extrude', 'Gear', 'Helix']
const BEVELLED = ['Box', 'Cyl', 'Extrude', 'Gear']
const SHAPE_ONLY = ['mirror', 'cut', 'cutAt', 'opacity', 'pulse']
const SHARED = ['rotate', 'scale', 'hidden', ...SHAPE_ONLY]
const mask = (names) => Object.fromEntries(names.map((name) => [name, true]))

function workingOptions(name, options) {
  const dead = ['name', ...(BEVELLED.includes(name) ? [] : ['bevel']), ...(SHAPES.includes(name) ? [] : SHAPE_ONLY), ...(SHAPES.includes(name) && name !== 'Plane' ? [] : ['outline'])]
  const working = options.omit(mask(dead))
  const shared = SHARED.filter((key) => key in working.shape)
  return working.pick(mask(shared)).extend(working.omit(mask(shared)).shape)
}

function sharedOptions(text) {
  const shared = /^Plane\(.*?options\?: \{(.*?)\}, onClick/m.exec(text)?.[1]
  if (shared === undefined || text.split(shared).length !== SHAPES.length + 1) throw new Error('the source changed: the shapes do not share their options')
  return swap(text.replaceAll(shared, '...PartOptions'), [['\n### 3D figure', `\`...PartOptions\` stands for these keys of each shape. Write the keys themselves: ${shared}.
- rotate is in degrees.
- cut removes the half that it names: "z" removes the front, "-z" the back. cutAt moves the plane. It is a coordinate of the whole Figure, not of the part.
- A Group and a Repeat ignore ${SHAPE_ONLY.join(', ')}, and outline: set them on the shapes inside. A shape in a Repeat never pulses.
- On the axis "y", arcStart 0 is the front (+z), and the arc goes from there toward +x. With no arcStart, the opening is at the front. The arc of a Torus starts at +x and goes toward the front.

### 3D figure`]])
}

function guideOf({ scenePromptLibrary, promptOptions, defineComponent, vec3Schema }) {
  const { Button, Figure, Repeat, Note, Badge } = scenePromptLibrary.components
  const change = (one, props, description = one.description) => defineComponent({ ...one, props, description })
  const words = (one, pairs) => swap(one.description, pairs)
  const withOptions = (one, description) => change(one, one.props.extend({ options: workingOptions(one.name, one.props.shape.options.unwrap()).optional() }), description)
  const library = scenePromptLibrary.extend({ components: { override: [
    ...[...SHAPES, 'Group'].map((name) => withOptions(scenePromptLibrary.components[name])),
    withOptions(Repeat, words(Repeat, [['or a line (layout.line: { step })', 'or a line (layout.line: { step }), which starts at the place of the part and is not centred on it']])),
    change(Button, Button.props.omit({ share: true }).extend({ action: Button.props.shape.action.unwrap() }), words(Button, [[' (default: sends its label to the assistant); share adds a small copy/open-link button', '']])),
    change(Figure, Figure.props.extend({ options: Figure.props.shape.options.unwrap().omit({ height: true }).optional() })),
    change(Note, Note.props.extend({ at: vec3Schema }), words(Note, [[' In a Figure `at` is a 3D point; in a Paper, [x, y] in Paper units.', ' `at` is a 3D point.']])),
    change(Badge, Badge.props.extend({ at: vec3Schema }), words(Badge, [[' In a Figure `at` is a 3D point; in a Paper, [x, y] in Paper units (the circle is centred there).', ' `at` is a 3D point.']])),
  ] } })
  const parts = library.prompt({ ...promptOptions, actions: {} }).split(/^(?=## )/m).map((text) => [/^## (.*)/.exec(text)?.[1] ?? '', text])
  const names = parts.map(([name]) => name)
  if (names.join('\n') !== Object.keys(SECTIONS).join('\n')) throw new Error(`the source changed, the guide has these sections: ${names.join(', ')}`)
  return parts.map(([name, text]) => SECTIONS[name](text)).join('')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const banner = (what) => ({ js: `/* ${what}, bundled from jaibhasin/openui 02a8fbee by build-vendor.mjs. MIT. */` })
  const entry = (contents) => ({ stdin: { contents, resolveDir: HERE } })
  const pageOut = join(OUT, 'page/vendor'), hostOut = join(OUT, 'src/vendor'), tmp = join(WORK, 'tmp')
  for (const dir of [pageOut, hostOut, tmp]) mkdirSync(dir, { recursive: true })
  await Promise.all([
    esbuild.build({ ...base, ...entry(`export { createRenderer, threeLibrary } from 'threejs-lang'`), platform: 'browser', minify: true, banner: banner('threejs-lang with three.js r187'), outfile: join(pageOut, 'scene.js') }),
    esbuild.build({ ...base, ...entry(`export { createParser, mergeStatements } from '@openuidev/lang-core'`), platform: 'neutral', mainFields: ['module', 'main'], minify: true, banner: banner('The parser of @openuidev/lang-core 1.3'), outfile: join(hostOut, 'lang.js') }),
    esbuild.build({ ...base, ...entry(`export { threeLibrary, scenePromptLibrary, promptOptions, defineComponent, vec3Schema } from 'threejs-lang'`), platform: 'node', outfile: join(tmp, 'catalog.mjs') }),
  ])
  const catalog = await import(pathToFileURL(join(tmp, 'catalog.mjs')).href)
  const { threeLibrary } = catalog
  writeFileSync(join(hostOut, 'catalog.js'), `/* Written by build-vendor.mjs. */\nexport const ROOT = ${JSON.stringify(threeLibrary.root)}\nexport const SCHEMA = JSON.parse(${JSON.stringify(JSON.stringify(threeLibrary.toJSONSchema()))})\nexport const GUIDE = ${JSON.stringify(guideOf(catalog))}\n`)
  console.log(readFileSync(join(pageOut, 'scene.js')).length, 'bytes page;', readFileSync(join(hostOut, 'lang.js')).length, 'bytes parser;', readFileSync(join(hostOut, 'catalog.js')).length, 'bytes catalog; root', threeLibrary.root)
}
