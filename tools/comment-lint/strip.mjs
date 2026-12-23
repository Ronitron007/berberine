const isBlank = (text) => text.trim() === ''
const opensGroup = (char) => /[({[]/u.test(char)
const startsTight = (char) => /[()\]},;]/u.test(char)
const opensBlock = (line) => /[{([]$/.test(line.trimEnd())
const closesBlock = (line) => /^[})\]]/.test(line.trimStart())

const lineStartAt = (source, index) => source.lastIndexOf('\n', index - 1) + 1

const lineEndAt = (source, index) => {
  const newline = source.indexOf('\n', index)
  return newline === -1 ? source.length : newline
}

const removeLine = (source, start) =>
  source.slice(0, start) + source.slice(Math.min(lineEndAt(source, start) + 1, source.length))

const tidyAround = (source, lineStart) => {
  if (lineStart === 0) {
    let result = source
    while (result.includes('\n') && isBlank(result.slice(0, lineEndAt(result, 0)))) result = removeLine(result, 0)
    return result
  }
  const previousStart = lineStartAt(source, lineStart - 1)
  const previous = source.slice(previousStart, lineStart - 1)
  const atEnd = lineStart >= source.length
  const current = source.slice(lineStart, lineEndAt(source, lineStart))
  if (isBlank(previous) && (atEnd || isBlank(current) || closesBlock(current))) return removeLine(source, previousStart)
  if (previous.trimEnd().endsWith('{') && current.trimStart().startsWith('}')) {
    return source.slice(0, previousStart + previous.trimEnd().length) + source.slice(lineStart + current.length - current.trimStart().length)
  }
  if (opensBlock(previous) && !atEnd && isBlank(current)) return removeLine(source, lineStart)
  return source
}

const gapBetween = (language, before, comment, after) => {
  const spaces = before.slice(before.trimEnd().length) + after.slice(0, after.length - after.trimStart().length)
  if (language === 'jsx') return spaces
  if (language === 'css') return spaces === '' ? '' : ' '
  if (opensGroup(before.trimEnd().at(-1))) return ''
  if (comment.includes('\n')) return '\n'
  return startsTight(after.trimStart()[0]) ? '' : ' '
}

const removeRange = (source, { removeStart: start, removeEnd: end, language }) => {
  if (language === 'jsx-text') return source.slice(0, start) + source.slice(end)

  const lineStart = lineStartAt(source, start)
  const lineEnd = lineEndAt(source, end)
  const before = source.slice(lineStart, start)
  const after = source.slice(end, lineEnd)
  const spaceAfter = after.length - after.trimStart().length

  if (isBlank(before) && isBlank(after)) {
    return tidyAround(source.slice(0, lineStart) + source.slice(Math.min(lineEnd + 1, source.length)), lineStart)
  }
  if (isBlank(after)) return source.slice(0, lineStart + before.trimEnd().length) + source.slice(lineEnd)
  if (isBlank(before)) return source.slice(0, start) + source.slice(end + spaceAfter)
  if (before.trimEnd().endsWith('{') && after.trimStart().startsWith('}')) {
    return source.slice(0, lineStart + before.trimEnd().length) + source.slice(end + spaceAfter)
  }

  const gap = gapBetween(language, before, source.slice(start, end), after)
  return source.slice(0, lineStart + before.trimEnd().length) + gap + source.slice(end + spaceAfter)
}

export function stripComments(source, comments) {
  const ranges = new Map()
  for (const comment of comments) ranges.set(`${comment.removeStart}:${comment.removeEnd}`, comment)
  return [...ranges.values()]
    .sort((a, b) => b.removeStart - a.removeStart)
    .reduce((result, comment) => removeRange(result, comment), source)
}
