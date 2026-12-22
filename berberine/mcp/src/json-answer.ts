/**
 * The answer of a query in the report of the test run gate.
 * @module @berberine/mcp/json-answer
 */

/** The largest query answer, as JSON text, that the report keeps for the render check. */
const RESULT_LIMIT = 64 * 1024

/** The answer as JSON data, or undefined when it is not JSON or is larger than {@link RESULT_LIMIT}. */
export function jsonAnswer(value: unknown): unknown {
  try {
    const text = JSON.stringify(value ?? null)
    if (text.length > RESULT_LIMIT) return undefined
    const answer: unknown = JSON.parse(text)
    return answer
  } catch {
    return undefined
  }
}
