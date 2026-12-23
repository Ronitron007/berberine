import { tokenize, tokenNames } from 'css-tree/tokenizer'

export function cssTokens(source) {
  const tokens = []
  tokenize(source, (type, start, end) => tokens.push({ type: tokenNames[type], text: source.slice(start, end), start, end }))
  return tokens
}
