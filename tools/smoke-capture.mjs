/**
 * The capture helper of tools/smoke-desktop.mjs. The smoke sends the source text of {@link capturePageRetry} into
 * Electron main over the inspector, so the function uses no import and no name from outside its own body.
 */

/**
 * Give the image of `source.capturePage()`. A view that just showed can give UnknownVizError before its first
 * compositor frame, so a rejected capture tries again after `waitMs`, up to `attempts` tries in all. The error of the
 * last try goes to the caller.
 */
export async function capturePageRetry(source, attempts = 10, waitMs = 200) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await source.capturePage()
    } catch (error) {
      if (attempt >= attempts) throw error
      await new Promise((resolve) => { setTimeout(resolve, waitMs) })
    }
  }
}
