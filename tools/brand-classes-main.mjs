export const MAIN_FILES = ['window-bar', 'window-tips', 'skin', 'windows', 'menu-bar', 'setup-window', 'dock'].map((name) => `apps/desktop/src/berberine-${name}.ts`)

const HEX_ALL = /(?:^|[^\w&-])(#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))(?![\w-])/g
const TRANSPARENT = '#00000000'
const DECLARATION = /(?:^|[{;\s"'])(-{0,2}[a-zA-Z][\w-]*)\s*:\s*([^;{}"'<>]+?)\s*(?=[;}])/g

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
