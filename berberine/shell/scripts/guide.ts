/**
 * Write the OpenUI guide of the component set `shadcn-widgets@1` to `dist/guide.md`
 * (`widget_phase2.creation.tools`). The MCP tool `widget_guide` serves this file, so the guide
 * always matches the components that the shell renders.
 *
 * The prompt of lang-core is written for a chat reply. The guide replaces its preamble and removes
 * the steps `@ToAssistant` and `@OpenUrl`, because the shell only records them. The sections
 * "Interactive Filters" and "Forms" of lang-core teach `SelectItem`, `FormControl`, and `Form`,
 * which the component set does not have. The guide teaches the catalog Select and the value rule
 * of `ui_sdk.value` in their place (`ui_sdk.select`). The build fails when lang-core changes the
 * text that the edits find, when the guide still names a step or a component that it removed, such as TextContent
 * (`kit_in_programs.names`), or when the guide has more than
 * LIMIT characters (`kit_in_programs.guide`, `kit_in_programs.count`).
 */
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { CATALOG_ID, widgetLibrary } from '../src/library.tsx'

/** The most characters of dist/guide.md. */
const LIMIT = 23_000

const PREAMBLE = 'This guide describes OpenUI Lang, the language of the `program` text of a widget. The shell renders the program in the widget window. Write the program as one string in the widget code.'

const RULES = [
  'In a widget, Query("name", args, defaults) calls the widget action `name` of kind query, and Mutation("name", args) calls the action `name` of kind mutation. The tool name is the action name.',
  'In a widget, the steps @Run, @Set, and @Reset work. A button without an action does nothing.',
]

/** The edits: each `find` must occur in the lang-core text. */
const EDITS: { find: string | RegExp, replace: string }[] = [
  { find: ', @ToAssistant, @OpenUrl', replace: '' },
  {
    find: /Pass one @-prefixed step bare, e\.g\. Button\("Ask", @ToAssistant\("Tell me more"\)\)\. Put several steps in Action\(\[\.\.\.\]\), e\.g\. Button\("Read", Action\(\[@OpenUrl\("https:\/\/example\.com"\), @ToAssistant\("Summarize this page"\)\]\)\)\. Steps execute in order\.\nButtons without an action automatically send their label to the assistant \(equivalent to @ToAssistant\(label\)\)\./,
    replace: 'Pass one @-prefixed step bare, e.g. Button("Add", @Run(add)). Put several steps in Action([...]), e.g. Button("Add", Action([@Run(add), @Run(s)])). Steps execute in order.',
  },
  { find: /^- @ToAssistant\(.*\n/m, replace: '' },
  { find: /^- @OpenUrl\(.*\n/m, replace: '' },
  { find: /\n\nExample — simple nav:\n```\n.*@OpenUrl.*\n```/, replace: '' },
  {
    find: /^2\. Create a Select with name, items, and binding: .*\n3\. Wrap in FormControl for a label: .*\n4\. Pass \$dateRange in Query args: .*\n5\. When the user changes the Select, .*$/m,
    replace: [
      '2. Create a Select with a label, the options, and the $variable as its value: `Select("Date range", [{value: "7", label: "Last 7 days"}, {value: "14", label: "Last 14 days"}], $dateRange)`',
      '3. Pass $dateRange in Query args: `Query("tool", {dateRange: $dateRange}, {defaults})`',
      '4. When the user changes the Select, $dateRange updates and the Query automatically re-fetches',
    ].join('\n'),
  },
  // TextContent still works, and the guide teaches Text (`kit_in_programs.names`). OpenUI lists an entry of no group under Other.
  { find: /\n\n### Other\nTextContent\(.*$/m, replace: '' },
  { find: 'TextContent("Saving...")', replace: 'Text("Saving...")' },
  {
    find: '- $variables must be bound to a Select/Input component via the value argument (last positional arg) to be interactive',
    replace: '- $variables must be bound to a Select/Input component via its value argument, the third argument of Select and of Input, to be interactive',
  },
  {
    find: /^## Forms\n\nSimple form — no \$bindings needed\.[\s\S]*?blocks submit when validation fails\.$/m,
    replace: [
      '## Forms',
      '',
      'The component set has no Form component and no field rules. Bind each field to a $variable, and give a Button an action that runs a Mutation with the $variables:',
      '```',
      'root = Card([nameField, roleField, saveBtn])',
      '$name = ""',
      '$role = "engineer"',
      'nameField = Input("name", "Your name", $name)',
      'roleField = Select("Role", ["engineer", "designer", "pm"], $role)',
      'saveBtn = Button("Save", Action([@Run(save), @Reset($name)]))',
      'save = Mutation("save", {name: $name, role: $role})',
      '```',
      '',
      'A Select of host state takes a Query field as its value and a $variable as its choice. A write on the host, such as a widget_call, does not change a $variable, so the value comes from the Query. A Mutation gets the new value only through a $variable, so the Select writes it into choice before its action runs:',
      '```',
      'root = Card([Select("Tone", tones, s.tone, Action([@Run(setTone), @Run(s)]), $tone)])',
      '$tone = null',
      's = Query("get", {}, {tone: "neutral"})',
      'setTone = Mutation("setTone", {tone: $tone})',
      'tones = [{value: "neutral", label: "Neutral"}, {value: "warm", label: "Warm"}]',
      '```',
      'The Select shows the choice until the Query field changes, or for 1.5 s after the action ends.',
      '',
      'For form + mutation patterns (create, refresh, reset), see the Action section example above.',
    ].join('\n'),
  },
]

let text = widgetLibrary.prompt({ toolCalls: true, bindings: true, preamble: PREAMBLE, additionalRules: RULES })
for (const { find, replace } of EDITS) {
  const found = typeof find === 'string' ? text.includes(find) : find.test(text)
  if (!found) throw new Error(`guide: the lang-core prompt has no ${String(find)}; update scripts/guide.ts`)
  // A function gives the replacement as it is: a `$` in the text is not a replacement pattern.
  text = text.replace(find, () => replace)
}
const left = /@ToAssistant|@OpenUrl|ENTIRE response|SelectItem|FormControl|Form\(|TextContent|### Other/.exec(text)
if (left !== null) throw new Error(`guide: the text still has ${left[0]}; update scripts/guide.ts`)

const guide = `<!-- component set ${CATALOG_ID}; generated by berberine/shell/scripts/guide.ts -->\n${text}\n`
if (guide.length > LIMIT) {
  throw new Error(`guide: dist/guide.md would have ${String(guide.length)} characters, more than the limit of ${String(LIMIT)}. The section kit_in_programs.count of docs/specs/kit-in-programs.md tells what to do`)
}
const out = join(import.meta.dirname, '..', 'dist', 'guide.md')
mkdirSync(join(out, '..'), { recursive: true })
writeFileSync(out, guide)
console.log(`guide: wrote ${out} (${String(guide.length)} characters, the limit is ${String(LIMIT)})`)

// Copy the DSH CSS token sheets into dist/tokens/ so packaged page builds resolve them from @berberine/shell
// without requiring @deepseek-ai/dsh-client-ui-theme/src in the production runtime or page staging node_modules.
// The sheets come from the devDependency `@deepseek-ai/dsh-client-ui-theme`, which exports `./src/*`.
const themeStyles = dirname(createRequire(import.meta.url).resolve('@deepseek-ai/dsh-client-ui-theme/src/styles/base.css'))
const tokensOut = join(import.meta.dirname, '..', 'dist', 'tokens')
mkdirSync(tokensOut, { recursive: true })
for (const file of ['base.css', 'design-platform.css']) {
  copyFileSync(join(themeStyles, file), join(tokensOut, file))
}
// The berberine token sheet and the shared Tailwind definitions (design.tokens), which page.css imports.
for (const file of ['berberine-tokens.css', 'glass.css']) {
  copyFileSync(join(import.meta.dirname, '..', 'src', file), join(tokensOut, file))
}
console.log(`guide: copied token sheets and berberine tokens into ${tokensOut}`)
