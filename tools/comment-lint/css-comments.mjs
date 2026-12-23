const isBlockStart = (source, index) => source[index] === '/' && source[index + 1] === '*'

const skipString = (source, start) => {
  const quote = source[start]
  let index = start + 1
  while (index < source.length) {
    const char = source[index]
    if (char === '\\') index += 2
    else if (char === quote || char === '\n') return index + 1
    else index += 1
  }
  return index
}

const skipUrl = (source, start) => {
  let index = start + 4
  while (source[index] === ' ' || source[index] === '\t' || source[index] === '\n') index += 1
  if (source[index] === '"' || source[index] === "'") return start + 4
  const close = source.indexOf(')', index)
  return close === -1 ? source.length : close + 1
}

export function cssComments(source) {
  const comments = []
  let line = 1
  let index = 0
  const advance = (to) => {
    for (; index < to; index += 1) if (source[index] === '\n') line += 1
  }
  while (index < source.length) {
    const char = source[index]
    if (isBlockStart(source, index)) {
      const close = source.indexOf('*/', index + 2)
      const end = close === -1 ? source.length : close + 2
      comments.push({ line, text: source.slice(index, end), start: index, end, removeStart: index, removeEnd: end })
      advance(end)
    } else if (char === '"' || char === "'") {
      advance(skipString(source, index))
    } else if (char === '\\') {
      advance(index + 2)
    } else if ((char === 'u' || char === 'U') && /^url\(/i.test(source.slice(index, index + 4))) {
      advance(skipUrl(source, index))
    } else {
      advance(index + 1)
    }
  }
  return comments
}
