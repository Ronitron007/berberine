const RESULT_LIMIT = 64 * 1024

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
