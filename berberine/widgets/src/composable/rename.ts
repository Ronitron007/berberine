const NAME_PART = /[\w$@]/
const CALL = /^\s*\(/
const OLD = 'Toggle'
const NEW = 'OnOff'

function stringEnd(text: string, start: number): number {
  const quote = text[start]
  for (let index = start + 1; index < text.length; index++) {
    if (text[index] === '\\') index++
    else if (text[index] === quote) return index + 1
  }
  return text.length
}

export function renameToggle(text: string): { text: string, count: number } {
  let out = ''
  let count = 0
  let index = 0
  while (index < text.length) {
    const char = text[index] ?? ''
    if (char === '"' || char === "'") {
      const end = stringEnd(text, index)
      out += text.slice(index, end)
      index = end
    } else if (text.startsWith(OLD, index) && !NAME_PART.test(text[index - 1] ?? '') && CALL.test(text.slice(index + OLD.length))) {
      out += NEW
      count++
      index += OLD.length
    } else {
      out += char
      index++
    }
  }
  return { text: out, count }
}
