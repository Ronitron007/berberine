/**
 * The skin scan of the files of Electron main with a page or a fill (`skins.main_pages`), for `tools/brand-classes.mjs`.
 * Each string and each template text of these files is a colour context, because it can be a sheet of a page or a fill:
 * - a hex colour anywhere in it fails, except the transparent fill `#00000000`;
 * - a named colour as the value of a CSS declaration fails, such as `border:1px solid white`;
 * - a named colour as the argument of `setBackgroundColor` fails, such as `setBackgroundColor('white')`.
 * The file is apart from `brand-classes.mjs` only because that file is at the line limit of the slop hook.
 */

/** The files of Electron main with a page or a fill, from the root of the repository. */
export const MAIN_FILES = ['window-bar', 'window-tips', 'skin', 'windows', 'menu-bar', 'setup-window', 'dock'].map((name) => `apps/desktop/src/berberine-${name}.ts`)

/** A hex colour, as `HEX` of brand-classes.mjs, with its text in group 1. */
const HEX_ALL = /(?:^|[^\w&-])(#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))(?![\w-])/g
/** The transparent fill of a view paints nothing, so it is not a fixed colour. */
const TRANSPARENT = '#00000000'
/** One CSS declaration, `name:value` up to a `;` or a `}`: group 1 is the property, group 2 the value. */
const DECLARATION = /(?:^|[{;\s"'])(-{0,2}[a-zA-Z][\w-]*)\s*:\s*([^;{}"'<>]+?)\s*(?=[;}])/g

/**
 * The findings of one string or template text of a file of {@link MAIN_FILES}.
 * @param node - the string node, for the call that takes it.
 * @param text - the text of the string, with each `${}` as a space.
 * @param ts - the TypeScript module.
 * @param named - the named colours of CSS Color 4.
 */
export function mainFindings(node, text, ts, named) {
  const out = []
  for (const match of text.matchAll(HEX_ALL)) {
    if (match[1] !== TRANSPARENT) out.push(`the fixed colour ${match[1]} in a page or a fill of Electron main; read a skin value of berberine-skin.ts`)
  }
  for (const match of text.matchAll(DECLARATION)) {
    const word = (match[2].replace(/var\([^)]*\)/g, '').match(/(?<![\w-])[a-zA-Z]+(?![\w-])/g) ?? []).find((item) => named.has(item.toLowerCase()))
    if (word !== undefined) out.push(`the named colour ${word} in ${match[1]}:${match[2]}; read a skin value of berberine-skin.ts`)
  }
  const call = node.parent
  if (ts.isCallExpression(call) && call.arguments.includes(node) && /(^|\.)setBackgroundColor$/.test(call.expression.getText()) && named.has(text.trim().toLowerCase())) {
    out.push(`the named colour ${text.trim()} as a fill; use followSkinFill of berberine-skin.ts`)
  }
  return out
}
