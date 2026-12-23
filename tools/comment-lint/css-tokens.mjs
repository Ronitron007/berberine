import { createRequire } from 'node:module'

const requireOfJsdom = createRequire(createRequire(import.meta.url).resolve('jsdom'))
const { tokenize, tokenNames } = requireOfJsdom('css-tree/tokenizer')

export function cssTokens(source) {
  const tokens = []
  tokenize(source, (type, start, end) => tokens.push({ type: tokenNames[type], text: source.slice(start, end), start, end }))
  return tokens
}
