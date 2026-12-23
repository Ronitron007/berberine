import { cssTokens } from './css-tokens.mjs'

export function cssComments(source) {
  let line = 1
  let counted = 0
  return cssTokens(source)
    .filter(({ type }) => type === 'comment-token')
    .map(({ text, start, end }) => {
      line += source.slice(counted, start).split('\n').length - 1
      counted = start
      return { line, text, start, end, removeStart: start, removeEnd: end, language: 'css' }
    })
}
