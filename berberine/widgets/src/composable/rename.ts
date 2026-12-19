/**
 * The rename of the slot control `Toggle` to `OnOff` in the stored drawings of the prototype (composable slot, unit
 * `slot.host`, plan delta D1). `tokenize` of lang-core gives no offsets, so this is a lexical pass over the text, with the
 * string rules of that tokenizer: `"…"` and `'…'`, each with backslash escapes. It rewrites `Toggle` only as a whole
 * identifier before optional white space and `(`, outside a string. It is not a grammar: its output always goes through
 * the check of `validate.ts`.
 * @module @berberine/widgets/composable/rename
 */

/** A character that can be a part of an identifier, or the `$` of a variable and the `@` of a function before one. */
const NAME_PART = /[\w$@]/
/** White space and an open bracket: the rest of a call. */
const CALL = /^\s*\(/
const OLD = 'Toggle'
const NEW = 'OnOff'

/** The index after the string that starts at `start` with its quote. An open string runs to the end of the text. */
function stringEnd(text: string, start: number): number {
  const quote = text[start]
  for (let index = start + 1; index < text.length; index++) {
    if (text[index] === '\\') index++
    else if (text[index] === quote) return index + 1
  }
  return text.length
}

/**
 * Rewrite each call of `Toggle` to `OnOff`.
 * @returns the text, and the count of calls that it rewrote.
 */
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
